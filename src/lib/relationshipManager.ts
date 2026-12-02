import { dedupeCards } from './callSheets';

// Narrow capability: this module cannot invoke functions, RPCs or mutations.
export interface ReadResult { data: unknown; error: { message: string } | null }
export interface ReadQuery extends PromiseLike<ReadResult> {
  select(columns: string): ReadQuery;
  eq(column: string, value: string | number): ReadQuery;
  order(column: string, options?: { ascending: boolean }): ReadQuery;
  range(from: number, to: number): ReadQuery;
}
export interface RelationshipReader { from(table: string): ReadQuery }
export type Row = Record<string, unknown>;
export interface Member extends Row {
  id: string; user_id: string; full_name: string; level: string;
  phone_number: string; phone_normalized: string | null; city: string; province: string;
  lead_type: string; go_status: string; communication_status: string;
  auto_send_opt_out: boolean; additional_notes: string; next_action: string;
  last_call_at: string | null; last_call_outcome: string | null;
  last_inbound_at: string | null; last_outbound_at: string | null;
}
export interface HistoryPage { rows: Row[]; hasNext: boolean }
export interface MemberDetails { contact: Row | null; issues: Row[]; followups: Row[] }
const MEMBER_COLUMNS = 'id,user_id,full_name,level,phone_number,phone_normalized,city,province,lead_type,go_status,communication_status,auto_send_opt_out,additional_notes,next_action,last_call_at,last_call_outcome,last_inbound_at,last_outbound_at';
export const HISTORY_PAGE_SIZE = 20;
export const text = (value: unknown): string => typeof value === 'string' ? value : '';

async function rows(query: ReadQuery): Promise<Row[]> {
  const result = await query;
  if (result.error) throw new Error('The requested records could not be loaded. Please try again.');
  return Array.isArray(result.data) ? result.data.filter((r): r is Row => !!r && typeof r === 'object') : [];
}

export function ownedRows(records: Row[], owner: string, memberId?: string): Row[] {
  return records.filter(r => r.user_id === owner && (!memberId || r.contact_id === memberId));
}

export function authorizedMembers(records: Row[], owner: string): Member[] {
  if (!owner) return [];
  const valid = ownedRows(records, owner).filter(r => text(r.level).trim() === '1' && text(r.id));
  return dedupeCards(valid.map(r => ({ ...r, id: text(r.id), aplgo_id: '', user_id: text(r.user_id),
    full_name: text(r.full_name), level: text(r.level).trim(), phone_number: text(r.phone_number),
    phone_normalized: text(r.phone_normalized), city: text(r.city), province: text(r.province),
    lead_type: text(r.lead_type), go_status: text(r.go_status), communication_status: text(r.communication_status),
    auto_send_opt_out: r.auto_send_opt_out === true, additional_notes: text(r.additional_notes), next_action: text(r.next_action),
    last_call_at: text(r.last_call_at) || null, last_call_outcome: text(r.last_call_outcome) || null,
    last_inbound_at: text(r.last_inbound_at) || null, last_outbound_at: text(r.last_outbound_at) || null,
  })));
}

async function allRows(makeQuery: () => ReadQuery): Promise<Row[]> {
  const output: Row[] = [];
  for (let offset = 0; ; offset += 100) {
    const page = await rows(makeQuery().range(offset, offset + 99));
    output.push(...page);
    if (page.length < 100) return output;
  }
}

export async function readMembers(client: RelationshipReader, owner: string): Promise<Member[]> {
  if (!owner) return [];
  const data = await allRows(() => client.from('call_sheet_cards').select(MEMBER_COLUMNS)
    .eq('user_id', owner).eq('level', '1').order('full_name').order('id'));
  return authorizedMembers(data, owner);
}

export async function readAdminAccess(client: RelationshipReader, owner: string): Promise<boolean> {
  if (!owner) return false;
  const data = await rows(client.from('user_roles').select('user_id,role').eq('user_id', owner).eq('role', 'admin').range(0, 0));
  return data.some(r => r.user_id === owner && r.role === 'admin');
}

function assertOwner(member: Member, owner: string) {
  if (!owner || member.user_id !== owner || member.level.trim() !== '1') throw new Error('This member is not available to this account.');
}

export async function readDetails(client: RelationshipReader, owner: string, member: Member): Promise<MemberDetails> {
  assertOwner(member, owner);
  const [contact, issues, followups] = await Promise.all([
    rows(client.from('contacts').select('id,user_id,email_address,registration_status,enrolled_on,activated_on,meeting_time')
      .eq('user_id', owner).eq('id', member.id).range(0, 0)),
    allRows(() => client.from('contact_waiting_room').select('id,user_id,contact_id,issue_type,issue_note,status,priority,created_at')
      .eq('user_id', owner).eq('contact_id', member.id).order('created_at', { ascending: false }).order('id')),
    allRows(() => client.from('follow_up_states').select('id,user_id,contact_id,channel,reply_status,recommended_action,last_inbound_at,last_outbound_at,follow_up_attempts')
      .eq('user_id', owner).eq('contact_id', member.id).order('id')),
  ]);
  return { contact: contact.find(r => r.user_id === owner && r.id === member.id) ?? null,
    issues: ownedRows(issues, owner, member.id), followups: ownedRows(followups, owner, member.id) };
}

export async function readHistory(client: RelationshipReader, owner: string, member: Member, kind: 'activity' | 'whatsapp', page: number, isAdmin: boolean): Promise<HistoryPage> {
  assertOwner(member, owner);
  if (!Number.isInteger(page) || page < 0) throw new Error('Invalid history page.');
  if (kind === 'whatsapp' && !isAdmin) throw new Error('Communication history is restricted to authorized administrators.');
  const table = kind === 'activity' ? 'contact_activities' : 'maytapi_messages';
  const columns = kind === 'activity'
    ? 'id,user_id,contact_id,activity_type,summary,notes,outcome,next_action,follow_up_on,created_at'
    : 'id,user_id,contact_id,direction,body,body_preview,media_type,status,received_at';
  const offset = page * HISTORY_PAGE_SIZE;
  const data = await rows(client.from(table).select(columns).eq('user_id', owner).eq('contact_id', member.id)
    .order(kind === 'activity' ? 'created_at' : 'received_at', { ascending: false }).order('id')
    .range(offset, offset + HISTORY_PAGE_SIZE));
  return { rows: ownedRows(data.slice(0, HISTORY_PAGE_SIZE), owner, member.id), hasNext: data.length > HISTORY_PAGE_SIZE };
}

export function needsManualReview(member: Pick<Member, 'communication_status'>): boolean {
  return member.communication_status.trim().toLowerCase() === 'unsubscribed';
}

export function recordedPreference(notes: string): string {
  if (/(?:no|not|do not|does not|doesn.t|don.t)\s+(?:want\s+)?(?:any\s+)?whats\s?app/i.test(notes)) return 'No WhatsApp (recorded in notes)';
  if (/prefer(?:s|red)?\s+(?:phone\s+)?calls?/i.test(notes)) return 'Prefers calls (recorded in notes)';
  if (/prefer(?:s|red)?\s+email/i.test(notes)) return 'Prefers email (recorded in notes)';
  return 'Not recorded here';
}

// Conservative display-only masking; never changes stored source text.
export function privatePreview(value: unknown): string {
  const source = text(value);
  return source.split('\n').map(line => {
    if (/\b(?:bank|account\s*(?:no|number|#)|iban|swift|identity\s*(?:no|number)|id\s*(?:no|number)|passport|street\s*address|residential\s*address|address\s*:|\d+\s+[\w .'-]+\s+(?:street|road|avenue|lane|drive|close|crescent)\b)/i.test(line)) return '[Sensitive details hidden]';
    return line.replace(/\b\d(?:[ -]?\d){12,18}\b/g, '[Sensitive identifier hidden]');
  }).join('\n');
}

export function displayDate(value: unknown): string {
  const raw = text(value);
  if (!raw) return 'Not recorded';
  const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(raw) ? `${raw}T12:00:00+02:00` : raw);
  return Number.isNaN(date.getTime()) ? 'Not recorded' : date.toLocaleDateString('en-ZA', { timeZone: 'Africa/Johannesburg', day: 'numeric', month: 'short', year: 'numeric' });
}

export function followupDateStatus(value: unknown, now = new Date()): string {
  const date = text(value);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return 'Not recorded';
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Johannesburg', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  return date < today ? 'Past recorded date' : date === today ? 'Recorded for today' : 'Upcoming recorded date';
}

export function latestInteraction(member: Member, activities: Row[]): string | null {
  const dates = [member.last_call_at, member.last_inbound_at, member.last_outbound_at, ...activities.map(r => text(r.created_at))]
    .filter((v): v is string => !!v && !Number.isNaN(Date.parse(v)));
  return dates.sort((a, b) => Date.parse(b) - Date.parse(a))[0] ?? null;
}