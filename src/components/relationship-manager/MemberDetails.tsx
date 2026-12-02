import { useEffect, useState } from 'react';
import { ArrowLeft, CalendarDays, Loader2, Mail, MapPin, Phone, ShieldAlert } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button, Badge } from '@/components/callsheets/ui';
import { formatLocalPhone } from '@/lib/callSheets';
import { displayDate, latestInteraction, needsManualReview, privatePreview, readDetails, readHistory, recordedPreference, text, type Member, type MemberDetails as Details, type RelationshipReader, type Row } from '@/lib/relationshipManager';
import { MemberHistory } from './MemberHistory';

function Field({ label, value }: { label: string; value: unknown }) {
  return <div className="min-w-0"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-1 whitespace-pre-wrap break-words text-sm">{privatePreview(value) || 'Not recorded here'}</dd></div>;
}

export function MemberDetails({ owner, member, access, onBack }: { owner: string; member: Member; access: 'loading' | 'admin' | 'restricted' | 'error'; onBack: () => void }) {
  const [tab, setTab] = useState<'overview' | 'activity' | 'whatsapp'>('overview');
  const [details, setDetails] = useState<Details | null>(null);
  const [recent, setRecent] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    let cancelled = false;
    setLoading(true); setDetails(null); setRecent([]); setError('');
    Promise.all([readDetails(supabase as unknown as RelationshipReader, owner, member),
      readHistory(supabase as unknown as RelationshipReader, owner, member, 'activity', 0, false)])
      .then(([info, history]) => { if (!cancelled) { setDetails(info); setRecent(history.rows); } })
      .catch(() => { if (!cancelled) setError('Member service details could not be loaded. Refresh to try again.'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [owner, member.id]);
  return <div className="min-w-0 px-4 py-5 sm:px-6">
    <Button variant="outline" size="sm" className="mb-4 md:hidden" onClick={onBack}><ArrowLeft className="mr-2 h-4 w-4" />Members</Button>
    <header className="border-b border-border pb-5">
      <div className="mb-2 flex flex-wrap gap-2"><Badge variant="outline">Level One</Badge><Badge variant="secondary">{privatePreview(member.lead_type) || 'Status not recorded'}</Badge>{member.go_status && <Badge variant="outline">{privatePreview(member.go_status)}</Badge>}</div>
      <h2 className="break-words text-2xl font-semibold">{member.full_name}</h2>
      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted-foreground">
        <span className="flex items-center gap-2"><Phone className="h-4 w-4 shrink-0" />{formatLocalPhone(member.phone_number) || 'No phone recorded'}</span>
        {member.city && <span className="flex items-center gap-2"><MapPin className="h-4 w-4 shrink-0" />{privatePreview(member.city)}{member.province ? `, ${privatePreview(member.province)}` : ''}</span>}
      </div>
      <p className="mt-3 flex items-center gap-2 text-xs text-muted-foreground"><CalendarDays className="h-3.5 w-3.5" />Last recorded interaction: {displayDate(latestInteraction(member, recent))}</p>
    </header>
    {needsManualReview(member) && <div role="status" className="my-4 border-l-2 border-gold bg-gold/10 p-4">
      <div className="flex items-start gap-2"><ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-gold" /><p className="text-sm font-medium text-gold">Manual review needed: membership and communication status are separate</p></div>
      <p className="mt-2 text-sm text-muted-foreground">Historical misclassification may be involved. The recorded Unsubscribed status and all communication protections remain in place.</p>
    </div>}
    <nav className="mt-4 flex gap-1 overflow-x-auto border-b border-border pb-3" aria-label="Member details" role="tablist">
      {([['overview', 'Service overview'], ['activity', 'Activity history'], ['whatsapp', 'Communications']] as const).map(([key, label]) => <Button key={key} className="shrink-0 whitespace-nowrap" role="tab" aria-selected={tab === key} size="sm" variant={tab === key ? 'default' : 'outline'} onClick={() => setTab(key)}>{label}</Button>)}
    </nav>
    {tab !== 'overview' ? <MemberHistory key={`${member.id}:${tab}`} owner={owner} member={member} access={access} kind={tab === 'activity' ? 'activity' : 'whatsapp'} />
      : loading ? <p className="flex items-center gap-2 py-8 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Loading service details…</p>
      : error ? <p role="alert" className="py-6 text-sm text-destructive">{error}</p>
      : <div className="divide-y divide-border">
        <section className="py-5"><h3 className="mb-4 font-semibold">Member information</h3><dl className="grid grid-cols-2 gap-4">
          <Field label="Recorded member category" value={member.lead_type} /><Field label="Registration status" value={details?.contact?.registration_status} />
          <Field label="Enrolled" value={displayDate(details?.contact?.enrolled_on)} /><Field label="Activated" value={displayDate(details?.contact?.activated_on)} />
          <div className="col-span-2 min-w-0"><dt className="flex items-center gap-2 text-xs text-muted-foreground"><Mail className="h-3.5 w-3.5" />Email</dt><dd className="mt-1 break-all text-sm">{text(details?.contact?.email_address) || 'Not recorded here'}</dd></div>
        </dl></section>
        <section className="py-5"><h3 className="mb-4 font-semibold">Communication preferences & protections</h3><dl className="grid grid-cols-2 gap-4">
          <Field label="Recorded communication status" value={member.communication_status} /><Field label="Automated-send opt-out" value={member.auto_send_opt_out ? 'Opted out — protection retained' : 'Not marked opted out; not evidence of consent'} />
          <Field label="Recorded channel preference" value={recordedPreference(member.additional_notes)} /><Field label="Channel consent" value="Not recorded here" />
        </dl></section>
        <section className="py-5"><h3 className="mb-4 font-semibold">Next actions & call follow-ups</h3><dl className="grid grid-cols-2 gap-4">
          <div className="col-span-2"><Field label="Contact next action" value={member.next_action} /></div>
          <Field label="Last recorded call" value={displayDate(member.last_call_at)} /><Field label="Last call outcome" value={member.last_call_outcome} />
          <div className="col-span-2"><Field label="Recorded meeting time" value={details?.contact?.meeting_time ? displayDate(details.contact.meeting_time) : ''} /></div>
        </dl><p className="mt-4 text-xs text-muted-foreground">Dated follow-ups and call notes are shown with their original records in Activity history.</p></section>
        <section className="py-5"><h3 className="mb-4 font-semibold">Recorded support issues</h3>
          {!details?.issues.length ? <p className="text-sm text-muted-foreground">No recorded Waiting Room issues.</p> : <ul className="space-y-4">{details.issues.map(issue => <li key={text(issue.id)} className="border-l-2 border-border pl-3"><p className="text-sm font-medium">{privatePreview(text(issue.issue_type).replace(/_/g, ' '))}</p><p className="mt-1 whitespace-pre-wrap break-words text-sm text-muted-foreground">{privatePreview(issue.issue_note) || 'No issue note recorded'}</p><p className="mt-2 text-xs text-muted-foreground">{privatePreview(issue.status)} · {privatePreview(issue.priority)} · {displayDate(issue.created_at)}</p></li>)}</ul>}
        </section>
        <section className="py-5"><h3 className="mb-4 font-semibold">Communication follow-up states</h3>
          {!details?.followups.length ? <p className="text-sm text-muted-foreground">No communication follow-up state recorded.</p> : <ul className="space-y-4">{details.followups.map(state => <li key={text(state.id)} className="border-l-2 border-border pl-3"><p className="text-sm font-medium">{privatePreview(state.channel)} · {privatePreview(state.reply_status)}</p><p className="mt-1 break-words text-sm text-muted-foreground">{privatePreview(state.recommended_action) || 'No recommended action recorded'}</p></li>)}</ul>}
        </section>
        <section className="py-5"><h3 className="mb-3 font-semibold">Existing contact notes</h3><p className="whitespace-pre-wrap break-words text-sm text-muted-foreground">{privatePreview(member.additional_notes) || 'No contact notes recorded.'}</p></section>
      </div>}
  </div>;
}