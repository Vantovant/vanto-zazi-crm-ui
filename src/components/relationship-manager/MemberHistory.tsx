import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Loader2, LockKeyhole, MessageCircle, Phone } from 'lucide-react';
import { Button } from '@/components/callsheets/ui';
import { supabase } from '@/integrations/supabase/client';
import { displayDate, followupDateStatus, privatePreview, readHistory, text, type HistoryPage, type Member, type RelationshipReader } from '@/lib/relationshipManager';

export function MemberHistory({ owner, member, kind, access }: { owner: string; member: Member; kind: 'activity' | 'whatsapp'; access: 'loading' | 'admin' | 'restricted' | 'error' }) {
  const [page, setPage] = useState(0);
  const [result, setResult] = useState<HistoryPage>({ rows: [], hasNext: false });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let cancelled = false;
    setLoading(true); setResult({ rows: [], hasNext: false }); setError('');
    if (kind === 'whatsapp' && access !== 'admin') { setLoading(false); return; }
    readHistory(supabase as unknown as RelationshipReader, owner, member, kind, page, access === 'admin')
      .then(data => { if (!cancelled) setResult(data); })
      .catch(() => { if (!cancelled) setError('History could not be loaded.'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [owner, member.id, kind, page, access, retry]);

  if (kind === 'whatsapp' && access !== 'admin') return <div className="flex items-start gap-3 py-8 text-muted-foreground" role="status">
    <LockKeyhole className="mt-0.5 h-5 w-5 shrink-0" />
    <div><h3 className="font-medium text-foreground">{access === 'error' ? 'Access could not be verified' : access === 'loading' ? 'Checking access…' : 'Communication history restricted'}</h3>
      <p className="mt-1 text-sm">{access === 'error' ? 'Refresh the workspace to try again.' : 'WhatsApp history is available to authorized administrators only.'}</p></div>
  </div>;

  return <section aria-label={kind === 'activity' ? 'Recorded activity history' : 'Stored communication history'}>
    <div className="flex items-center justify-between gap-2 py-4"><h3 className="font-semibold">{kind === 'activity' ? 'Recorded activity history' : 'Stored WhatsApp history'}</h3>
      <span className="text-xs text-muted-foreground">Newest first</span></div>
    {loading ? <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Loading history…</div>
      : error ? <div role="alert" className="py-6"><p className="mb-3 text-sm text-destructive">{error}</p><Button variant="outline" onClick={() => setRetry(v => v + 1)}>Try again</Button></div>
      : result.rows.length === 0 ? <p className="py-8 text-sm text-muted-foreground">{kind === 'activity' ? 'No recorded activities on this page.' : 'No stored messages on this page.'}</p>
      : <div className="space-y-3">{result.rows.map(row => <article key={text(row.id)} className="rounded-md border border-border bg-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <span className="flex items-center gap-2">{kind === 'whatsapp' ? <MessageCircle className="h-3.5 w-3.5" /> : <Phone className="h-3.5 w-3.5" />}
            {kind === 'whatsapp' ? (row.direction === 'inbound' ? 'Incoming WhatsApp' : 'Outgoing WhatsApp') : privatePreview(row.activity_type) || 'Activity'}</span>
          <time>{displayDate(kind === 'activity' ? row.created_at : row.received_at)}</time>
        </div>
        <p className="mt-2 whitespace-pre-wrap break-words text-sm">{privatePreview(kind === 'activity' ? row.summary : row.body || row.body_preview) || (kind === 'whatsapp' ? 'No message text stored' : 'No summary recorded')}</p>
        {kind === 'whatsapp' && !!row.media_type && <p className="mt-2 text-xs text-muted-foreground">Media: {privatePreview(row.media_type)}</p>}
        {kind === 'activity' && !!row.notes && <p className="mt-2 whitespace-pre-wrap break-words text-sm text-muted-foreground">{privatePreview(row.notes)}</p>}
        {kind === 'activity' && !!row.outcome && <p className="mt-2 text-xs">Outcome: {privatePreview(row.outcome)}</p>}
        {kind === 'activity' && !!row.next_action && <p className="mt-2 break-words text-sm">Next action: {privatePreview(row.next_action)}</p>}
        {kind === 'activity' && !!row.follow_up_on && <p className="mt-2 text-xs text-gold">Follow-up: {displayDate(row.follow_up_on)} · {followupDateStatus(row.follow_up_on)}</p>}
        {kind === 'whatsapp' && !!row.status && <p className="mt-2 text-xs text-muted-foreground">Recorded status: {privatePreview(row.status)}</p>}
      </article>)}</div>}
    <div className="mt-4 flex items-center justify-between border-t border-border pt-4">
      <Button variant="outline" aria-label="Previous history page" disabled={loading || page === 0} onClick={() => setPage(v => v - 1)}><ChevronLeft className="h-4 w-4" /></Button>
      <span className="text-xs text-muted-foreground">Page {page + 1}</span>
      <Button variant="outline" aria-label="Next history page" disabled={loading || !!error || !result.hasNext} onClick={() => setPage(v => v + 1)}><ChevronRight className="h-4 w-4" /></Button>
    </div>
  </section>;
}