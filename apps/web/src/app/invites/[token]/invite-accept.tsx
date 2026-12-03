'use client';

import { useEffect, useState } from 'react';
import Brand from '@/components/brand';
import { ArrowRight, ShieldCheck } from 'lucide-react';

type Invite = { role: string; expires_at: string; item_id: string; title: string; kind: string };

export default function InviteAccept({ token }: { token: string }) {
  const [invite, setInvite] = useState<Invite | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void fetch(`/api/invites/${token}`).then(async (response) => {
      const body = await response.json();
      if (response.ok) setInvite(body.invite); else setError(body.error ?? 'Invitation not available.');
    }).catch(() => setError('Could not load this invitation.'));
  }, [token]);
  async function accept() {
    setBusy(true);
    const response = await fetch(`/api/invites/${token}`, { method: 'POST' });
    const body = await response.json();
    setBusy(false);
    if (response.ok) location.assign('/dashboard'); else setError(body.error ?? 'Could not accept invitation.');
  }
  return <main className="invite-shell"><section className="invite-card"><Brand/><p className="eyebrow" style={{marginTop:35}}><ShieldCheck size={15}/> A Mirova invitation</p><h1>{invite?.title ?? 'You’re invited to collaborate'}</h1>{invite ? <><p className="muted">You’ll join as a <strong>{invite.role}</strong>. The invitation expires {new Date(invite.expires_at).toLocaleString()} and can only be used once.</p><button className="btn" disabled={busy} onClick={accept}>{busy ? 'Joining…' : <>Accept invitation <ArrowRight size={16}/></>}</button></> : <p className="form-error">{error || 'Checking invitation…'}</p>}{error&&invite&&<p className="form-error">{error}</p>}</section></main>;
}
