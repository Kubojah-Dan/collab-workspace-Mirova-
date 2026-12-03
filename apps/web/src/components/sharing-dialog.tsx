'use client';

import { useEffect, useState } from 'react';

type Share = { user_id: string; email: string; display_name: string; role: 'editor' | 'commenter' | 'viewer' };
type Suggestion = { id: string; email: string; display_name: string };

export default function SharingDialog({ itemId, canManage }: { itemId: string; canManage: boolean }) {
  const [open, setOpen] = useState(false);
  const [shares, setShares] = useState<Share[]>([]);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'editor' | 'commenter' | 'viewer'>('editor');
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [inviteUrl, setInviteUrl] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function load() {
    const response = await fetch(`/api/items/${itemId}/shares`);
    const body = await response.json();
    if (response.ok) setShares(body.shares as Share[]);
    else setError(body.error ?? 'Could not load collaborators.');
  }
  useEffect(() => {
    if (!open) return;
    setError('');
    void load();
  }, [open, itemId]);
  useEffect(() => {
    if (!canManage || email.trim().length < 2) { setSuggestions([]); return; }
    const timer = setTimeout(() => {
      void fetch(`/api/users/search?q=${encodeURIComponent(email)}`).then((res) => res.json()).then((body) => setSuggestions(body.users ?? [])).catch(() => setSuggestions([]));
    }, 180);
    return () => clearTimeout(timer);
  }, [canManage, email]);

  async function addShare(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setError('');
    const response = await fetch(`/api/items/${itemId}/shares`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, role }) });
    const body = await response.json(); setBusy(false);
    if (!response.ok) { setError(body.error ?? 'Could not share this item.'); return; }
    setEmail(''); setSuggestions([]); await load();
  }
  async function changeRole(userId: string, nextRole: string) {
    const response = await fetch(`/api/items/${itemId}/shares/${userId}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ role: nextRole }) });
    if (!response.ok) { const body = await response.json(); setError(body.error ?? 'Could not update access.'); return; }
    await load();
  }
  async function remove(userId: string) {
    const response = await fetch(`/api/items/${itemId}/shares/${userId}`, { method: 'DELETE' });
    if (!response.ok) { const body = await response.json(); setError(body.error ?? 'Could not remove access.'); return; }
    await load();
  }
  async function createInvite() {
    setBusy(true); setError('');
    const response = await fetch(`/api/items/${itemId}/invites`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ role, expiresInHours: 168 }) });
    const body = await response.json(); setBusy(false);
    if (response.ok) setInviteUrl(body.inviteUrl); else setError(body.error ?? 'Could not create invitation.');
  }

  return <div className="share-widget">
    <button className="btn secondary" onClick={() => setOpen(true)}>Share</button>
    {open && <div className="dialog-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setOpen(false); }}>
      <section className="share-dialog" role="dialog" aria-modal="true" aria-label="Share item">
        <div className="versions-heading"><strong>Share this page</strong><button onClick={() => setOpen(false)} aria-label="Close sharing">×</button></div>
        {canManage ? <>
          <form className="share-form" onSubmit={addShare}>
            <div className="share-search-wrap"><input className="input" type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="Add someone by email" required />
              {!!suggestions.length && <div className="share-suggestions">{suggestions.map((person) => <button type="button" key={person.id} onClick={() => { setEmail(person.email); setSuggestions([]); }}><strong>{person.display_name}</strong><span>{person.email}</span></button>)}</div>}
            </div>
            <select className="input share-role" value={role} onChange={(event) => setRole(event.target.value as typeof role)}><option value="editor">Editor</option><option value="commenter">Commenter</option><option value="viewer">Viewer</option></select>
            <button className="btn" disabled={busy}>Share</button>
          </form>
          <div className="share-invite"><button className="btn secondary" disabled={busy} onClick={createInvite}>Create 7-day invite link</button>{inviteUrl && <div className="invite-copy"><input className="input" readOnly value={inviteUrl} /><button className="btn" onClick={() => void navigator.clipboard.writeText(inviteUrl)}>Copy</button></div>}</div>
          <h3 className="share-subheading">People with access</h3>
          <div className="share-list">{shares.length ? shares.map((share) => <div className="share-row" key={share.user_id}><div><strong>{share.display_name}</strong><div className="muted">{share.email}</div></div><select className="share-role-select" value={share.role} onChange={(event) => void changeRole(share.user_id, event.target.value)}><option value="editor">Editor</option><option value="commenter">Commenter</option><option value="viewer">Viewer</option></select><button className="link-button" onClick={() => void remove(share.user_id)}>Remove</button></div>) : <p className="muted">No direct collaborators yet.</p>}</div>
        </> : <p className="muted">Only the owner can change sharing settings.</p>}
        {error && <p className="form-error">{error}</p>}
      </section>
    </div>}
  </div>;
}
