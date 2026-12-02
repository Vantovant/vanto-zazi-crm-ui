import { describe, expect, it } from 'vitest';
import { authorizedMembers, displayDate, followupDateStatus, latestInteraction, needsManualReview, ownedRows, privatePreview, readAdminAccess, readDetails, readHistory, readMembers, recordedPreference, type Member, type ReadResult, type RelationshipReader, type Row } from './relationshipManager';

const member: Member = {
  id: 'member-a', user_id: 'owner-a', full_name: 'Synthetic Member', level: '1',
  phone_number: '0000000000', phone_normalized: '27000000000', city: 'Synthetic Town', province: '',
  lead_type: 'Expired', go_status: '', communication_status: 'Unsubscribed', auto_send_opt_out: true,
  additional_notes: 'Prefers calls', next_action: 'Check recorded support request', last_call_at: null,
  last_call_outcome: null, last_inbound_at: null, last_outbound_at: null,
};

type Call = { table: string; columns: string; filters: [string, string | number][]; range: [number, number]; orders: string[] };
function fakeClient(data: Record<string, Row[]>, failingTable = '') {
  const calls: Call[] = [];
  const client = new Proxy({ from(table: string) {
    const call: Call = { table, columns: '', filters: [], range: [0, 99], orders: [] }; calls.push(call);
    const query = new Proxy({
      select(columns: string) { call.columns = columns; return query; },
      eq(column: string, value: string | number) { call.filters.push([column, value]); return query; },
      order(column: string) { call.orders.push(column); return query; },
      range(from: number, to: number) { call.range = [from, to]; return query; },
      then(resolve: (result: ReadResult) => unknown, reject?: (reason: unknown) => unknown) {
        const result: ReadResult = { data: (data[table] ?? []).slice(call.range[0], call.range[1] + 1), error: table === failingTable ? { message: 'Synthetic failure' } : null };
        return Promise.resolve(result).then(resolve, reject);
      },
    }, { get(target, property, receiver) {
      if (!(property in target)) throw new Error(`Forbidden query operation: ${String(property)}`);
      return Reflect.get(target, property, receiver);
    } });
    return query;
  } }, { get(target, property, receiver) {
    if (!(property in target)) throw new Error(`Forbidden client operation: ${String(property)}`);
    return Reflect.get(target, property, receiver);
  } });
  return { client: client as unknown as RelationshipReader, calls };
}

describe('Relationship Manager ownership and read-only retrieval', () => {
  it('uses existing Level One cards, never another level or owner', () => {
    expect(authorizedMembers([member, { ...member, id: 'other-level', level: '2' }, { ...member, id: 'other-owner', user_id: 'owner-b' }], 'owner-a').map(r => r.id)).toEqual(['member-a']);
  });
  it('does not display duplicate phone records', () => {
    expect(authorizedMembers([member, { ...member, id: 'duplicate' }], 'owner-a')).toHaveLength(1);
  });
  it('retains expiry, unsubscribe and opt-out independently without changing the source', () => {
    const before = JSON.stringify(member);
    const result = authorizedMembers([member], 'owner-a')[0];
    expect(result.lead_type).toBe('Expired'); expect(result.communication_status).toBe('Unsubscribed'); expect(result.auto_send_opt_out).toBe(true);
    expect(JSON.stringify(member)).toBe(before);
  });
  it('does not expose any member for an empty authenticated owner', async () => {
    const fake = fakeClient({ call_sheet_cards: [member] });
    expect(await readMembers(fake.client, '')).toEqual([]); expect(fake.calls).toHaveLength(0);
  });
  it('selects only owner Level One cards and never initializes settings', async () => {
    const fake = fakeClient({ call_sheet_cards: [member] });
    expect(await readMembers(fake.client, 'owner-a')).toHaveLength(1);
    expect(fake.calls.map(c => c.table)).toEqual(['call_sheet_cards']);
    expect(fake.calls[0].filters).toEqual([['user_id', 'owner-a'], ['level', '1']]);
  });
  it('paginates member reads beyond the first 100 records', async () => {
    const records = Array.from({ length: 101 }, (_, i) => ({ ...member, id: `m-${i}`, phone_normalized: `synthetic-${i}` }));
    const fake = fakeClient({ call_sheet_cards: records });
    expect(await readMembers(fake.client, 'owner-a')).toHaveLength(101);
    expect(fake.calls.map(c => c.range)).toEqual([[0, 99], [100, 199]]);
  });
  it('propagates a failed member read instead of returning empty/default settings', async () => {
    const fake = fakeClient({}, 'call_sheet_cards');
    await expect(readMembers(fake.client, 'owner-a')).rejects.toThrow('could not be loaded');
  });
  it('scopes detail SELECTs to both owner and member and excludes malformed links', async () => {
    const fake = fakeClient({ contacts: [{ id: member.id, user_id: 'owner-b' }], contact_waiting_room: [
      { user_id: 'owner-a', contact_id: member.id, id: 'issue-good' }, { user_id: 'owner-b', contact_id: member.id, id: 'issue-bad' },
    ], follow_up_states: [] });
    const details = await readDetails(fake.client, 'owner-a', member);
    expect(details.contact).toBeNull(); expect(details.issues.map(r => r.id)).toEqual(['issue-good']);
    for (const call of fake.calls) {
      expect(call.filters).toContainEqual(['user_id', 'owner-a']);
      expect(call.filters).toContainEqual([call.table === 'contacts' ? 'id' : 'contact_id', member.id]);
    }
  });
  it('rejects a member owned by someone else before issuing any read', async () => {
    const fake = fakeClient({});
    await expect(readDetails(fake.client, 'owner-b', member)).rejects.toThrow('not available');
    expect(fake.calls).toHaveLength(0);
  });
  it('never requests WhatsApp without verified administrator access', async () => {
    const fake = fakeClient({});
    await expect(readHistory(fake.client, 'owner-a', member, 'whatsapp', 0, false)).rejects.toThrow('restricted');
    expect(fake.calls).toHaveLength(0);
  });
  it('does not accept another owner’s admin role', async () => {
    const fake = fakeClient({ user_roles: [{ user_id: 'owner-b', role: 'admin' }] });
    expect(await readAdminAccess(fake.client, 'owner-a')).toBe(false);
    expect(fake.calls[0].filters).toEqual([['user_id', 'owner-a'], ['role', 'admin']]);
  });
  it('propagates access lookup failures, never treating them as an empty inbox', async () => {
    const fake = fakeClient({}, 'user_roles');
    await expect(readAdminAccess(fake.client, 'owner-a')).rejects.toThrow();
  });
  it('paginates activities in groups of 20 and detects the next page', async () => {
    const fake = fakeClient({ contact_activities: Array.from({ length: 41 }, (_, i) => ({ id: `a-${i}`, user_id: 'owner-a', contact_id: member.id })) });
    const page = await readHistory(fake.client, 'owner-a', member, 'activity', 1, false);
    expect(page.rows).toHaveLength(20); expect(page.rows[0].id).toBe('a-20'); expect(page.hasNext).toBe(true);
    expect(fake.calls[0].range).toEqual([20, 40]);
  });
  it('only SELECTs stored messages and never marks read or fetches media URLs', async () => {
    const fake = fakeClient({ maytapi_messages: [{ id: 'msg', user_id: 'owner-a', contact_id: member.id, media_type: 'image' }] });
    const result = await readHistory(fake.client, 'owner-a', member, 'whatsapp', 0, true);
    expect(result.rows[0].media_type).toBe('image'); expect(fake.calls[0].columns).not.toContain('media_url');
    expect(fake.calls[0].filters).toEqual([['user_id', 'owner-a'], ['contact_id', member.id]]);
  });
  it('rejects cross-owner or cross-contact activity records', () => {
    expect(ownedRows([{ user_id: 'owner-a', contact_id: 'member-b' }, { user_id: 'owner-b', contact_id: member.id }, { user_id: 'owner-a', contact_id: member.id }], 'owner-a', member.id)).toHaveLength(1);
  });
  it('keeps an empty history distinct from a failed history', async () => {
    expect(await readHistory(fakeClient({}).client, 'owner-a', member, 'activity', 0, false)).toEqual({ rows: [], hasNext: false });
    await expect(readHistory(fakeClient({}, 'contact_activities').client, 'owner-a', member, 'activity', 0, false)).rejects.toThrow();
  });
  it('rejects negative history offsets', async () => {
    await expect(readHistory(fakeClient({}).client, 'owner-a', member, 'activity', -1, false)).rejects.toThrow('Invalid history page');
  });
});

describe('Relationship Manager consent, dates and display privacy', () => {
  it('flags Unsubscribed whether or not the member is Expired', () => {
    expect(needsManualReview(member)).toBe(true);
    const distributor = { ...member, lead_type: 'Distributor' };
    expect(needsManualReview(distributor)).toBe(true);
    expect(needsManualReview({ communication_status: 'Active' })).toBe(false);
  });
  it('treats absent preference as unknown, not consent', () => { expect(recordedPreference('')).toBe('Not recorded here'); });
  it('recognizes recorded preference for calls without changing opt-out', () => { expect(recordedPreference('Prefers calls')).toContain('Prefers calls'); expect(member.auto_send_opt_out).toBe(true); });
  it('recognizes explicit no-WhatsApp instructions', () => { expect(recordedPreference('Does not want WhatsApp')).toContain('No WhatsApp'); });
  it('masks a recognizable identity number in a service note', () => { expect(privatePreview('Details 8001015009087')).not.toContain('8001015009087'); });
  it('masks bank details', () => { expect(privatePreview('Bank account number: 12345678')).not.toContain('12345678'); });
  it('masks full street addresses', () => { expect(privatePreview('Deliver to 12 Main Street')).not.toContain('12 Main Street'); });
  it('preserves neutral service notes instead of applying commercial noise filters', () => { expect(privatePreview('Asked about an appreciation event')).toBe('Asked about an appreciation event'); });
  it('uses South African dates at the UTC midnight boundary', () => { expect(followupDateStatus('2026-12-03', new Date('2026-12-02T22:30:00Z'))).toBe('Recorded for today'); });
  it('keeps date-only values on their recorded calendar day', () => { expect(displayDate('2026-12-02')).toContain('2'); expect(displayDate('invalid')).toBe('Not recorded'); });
  it('uses the latest recorded activity, without assuming message delivery', () => { expect(latestInteraction({ ...member, last_inbound_at: '2026-12-01T10:00:00Z' }, [{ created_at: '2026-12-02T10:00:00Z' }])).toBe('2026-12-02T10:00:00Z'); });
});