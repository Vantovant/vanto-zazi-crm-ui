import { useEffect, useMemo, useState } from 'react';
import { ChevronRight, Loader2, RefreshCw, Search, ShieldAlert, Users } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { Button, Input } from '@/components/callsheets/ui';
import { RelationshipManagerLayout } from '@/components/relationship-manager/RelationshipManagerLayout';
import { MemberDetails } from '@/components/relationship-manager/MemberDetails';
import { needsManualReview, privatePreview, readAdminAccess, readMembers, type Member, type RelationshipReader } from '@/lib/relationshipManager';

export function RelationshipManager() {
  const { user } = useAuth();
  // Remount all local state on identity changes; no cross-user cache is retained.
  return user ? <RelationshipWorkspace key={user.id} owner={user.id} /> : null;
}

function RelationshipWorkspace({ owner }: { owner: string }) {
  const [members, setMembers] = useState<Member[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [reviewOnly, setReviewOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [access, setAccess] = useState<'loading' | 'admin' | 'restricted' | 'error'>('loading');
  useEffect(() => {
    let cancelled = false;
    setLoading(true); setError(''); setMembers([]); setAccess('loading');
    readMembers(supabase as unknown as RelationshipReader, owner)
      .then(data => { if (!cancelled) { setMembers(data); setSelected(id => data.some(m => m.id === id) ? id : null); } })
      .catch(() => { if (!cancelled) setError('Members could not be loaded. No changes have been made.'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    readAdminAccess(supabase as unknown as RelationshipReader, owner)
      .then(admin => { if (!cancelled) setAccess(admin ? 'admin' : 'restricted'); })
      .catch(() => { if (!cancelled) setAccess('error'); });
    return () => { cancelled = true; };
  }, [owner, refresh]);
  const reviewCount = members.filter(needsManualReview).length;
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return members.filter(m => (!reviewOnly || needsManualReview(m)) && (!q || [m.full_name, m.phone_number, m.phone_normalized, m.city].some(value => (value || '').toLowerCase().includes(q))));
  }, [members, query, reviewOnly]);
  const member = members.find(m => m.id === selected);
  return <RelationshipManagerLayout>
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
      <header className="mb-6 flex items-start justify-between gap-4">
        <div><p className="mb-2 text-xs font-medium uppercase text-primary">Level One · Member services</p><h1 className="text-2xl font-semibold sm:text-3xl">Relationship Manager</h1></div>
        <Button variant="outline" className="w-9 shrink-0 px-0" aria-label="Refresh members" title="Refresh members" disabled={loading} onClick={() => setRefresh(v => v + 1)}><RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /></Button>
      </header>
      <div className="mb-4 flex flex-wrap items-center gap-x-6 gap-y-2 border-y border-border py-3 text-sm">
        <span className="flex items-center gap-2"><Users className="h-4 w-4 text-primary" /><strong>{members.length}</strong> members</span>
        <span className="flex items-center gap-2 text-muted-foreground"><ShieldAlert className="h-4 w-4 text-gold" /><strong className="text-gold">{reviewCount}</strong> communication statuses for manual review</span>
      </div>
      <div className="grid min-h-[560px] md:grid-cols-[280px_minmax(0,1fr)] lg:grid-cols-[310px_minmax(0,1fr)]">
        <aside className={`${member ? 'hidden md:block' : ''} min-w-0 border-border md:border-r md:pr-4`} aria-label="Level One members">
          <div className="relative mb-3"><Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" /><Input className="pl-9" aria-label="Search Level One members" placeholder="Search name, phone or town" value={query} onChange={e => setQuery(e.target.value)} /></div>
          <label className="mb-4 flex items-center gap-2 text-xs text-muted-foreground"><input type="checkbox" checked={reviewOnly} onChange={e => setReviewOnly(e.target.checked)} className="h-4 w-4 accent-primary" />Manual review only</label>
          {loading ? <p className="flex items-center gap-2 py-8 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Loading members…</p>
            : error ? <p role="alert" className="py-6 text-sm text-destructive">{error}</p>
            : visible.length === 0 ? <p className="py-8 text-sm text-muted-foreground">{members.length ? 'No members match these filters.' : 'No authorized Level One members on the current Call Sheet.'}</p>
            : <div className="max-h-[720px] space-y-1 overflow-y-auto">{visible.map(m => <Button key={m.id} variant="outline" aria-label={`View ${m.full_name}`} aria-pressed={m.id === selected} onClick={() => setSelected(m.id)} className={`h-auto w-full justify-between gap-2 border-0 px-3 py-3 text-left ${m.id === selected ? 'bg-primary/10' : ''}`}>
              <span className="min-w-0"><span className="block break-words text-sm font-medium">{m.full_name}</span><span className="mt-1 block break-words text-xs text-muted-foreground">{[privatePreview(m.lead_type), privatePreview(m.city)].filter(Boolean).join(' · ')}</span>{needsManualReview(m) && <span className="mt-1.5 flex items-center gap-1 text-xs text-gold"><ShieldAlert className="h-3 w-3" />Manual review</span>}</span>
              <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
            </Button>)}</div>}
        </aside>
        <section className={`${!member ? 'hidden md:flex' : ''} min-w-0`} aria-label="Selected member">
          {member ? <MemberDetails key={`${member.id}:${refresh}`} owner={owner} member={member} access={access} onBack={() => setSelected(null)} />
            : <div className="flex w-full flex-col items-center justify-center px-6 py-16 text-center text-muted-foreground"><Users className="mb-4 h-8 w-8 text-primary" /><h2 className="font-medium text-foreground">Member service record</h2><p className="mt-2 text-sm">No member selected</p></div>}
        </section>
      </div>
    </div>
  </RelationshipManagerLayout>;
}