import { useState, type ReactNode } from 'react';
import { Menu, ShieldCheck } from 'lucide-react';
import { Sidebar } from '@/components/Sidebar';
import { Button } from '@/components/callsheets/ui';

export function RelationshipManagerLayout({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return <div className="min-h-screen bg-background text-foreground">
    <Sidebar mobileOpen={open} onClose={() => setOpen(false)} />
    <header className="flex h-14 items-center gap-3 border-b border-border bg-card px-4 lg:ml-56 lg:px-6">
      <Button variant="outline" className="w-9 px-0 lg:hidden" aria-label="Open navigation" onClick={() => setOpen(true)}><Menu className="h-4 w-4" /></Button>
      <ShieldCheck className="h-4 w-4 text-primary" /><span className="text-sm font-medium">Member services</span>
      <span className="ml-auto text-xs text-muted-foreground">Read only</span>
    </header>
    <main className="lg:ml-56">{children}</main>
  </div>;
}