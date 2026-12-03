'use client';

import { useState } from 'react';

type Version = { id: string; label: string; generation: number; created_at: string; creator_name: string };

export default function VersionsPanel({ itemId, generation, canRestore, canCreate }: { itemId: string; generation: number; canRestore: boolean; canCreate: boolean }) {
  const [open, setOpen] = useState(false);
  const [versions, setVersions] = useState<Version[]>([]);
  const [preview, setPreview] = useState<unknown>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function load() {
    setOpen((value) => !value);
    setError('');
    const response = await fetch(`/api/items/${itemId}/versions?limit=50`);
    const body = await response.json();
    if (response.ok) setVersions(body.versions as Version[]);
    else setError(body.error ?? 'Could not load version history.');
  }
  async function createCheckpoint() {
    const label = prompt('Name this checkpoint');
    if (!label) return;
    setBusy(true);
    const response = await fetch(`/api/items/${itemId}/versions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ label }) });
    setBusy(false);
    if (!response.ok) { const body = await response.json(); setError(body.error ?? 'Checkpoint failed.'); return; }
    await load();
    setOpen(true);
  }
  async function inspect(versionId: string) {
    setPreview(null);
    const response = await fetch(`/api/items/${itemId}/versions/${versionId}`);
    const body = await response.json();
    if (response.ok) setPreview(body.preview);
    else setError(body.error ?? 'Preview failed.');
  }
  async function restore(versionId: string) {
    if (!confirm('Restore this checkpoint? Mirova will preserve the current page as a pre-restore checkpoint.')) return;
    setBusy(true);
    const response = await fetch(`/api/items/${itemId}/versions/${versionId}/restore`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ expectedGeneration: generation }) });
    const body = await response.json();
    setBusy(false);
    if (!response.ok) { setError(body.error ?? 'Restore failed.'); return; }
    location.reload();
  }

  return <div className="versions-widget">
    <button className="btn secondary" onClick={load}>History</button>
    {open && <section className="versions-popover">
      <div className="versions-heading"><strong>Version history</strong><button onClick={() => setOpen(false)} aria-label="Close history">×</button></div>
      {canCreate && <button className="btn" disabled={busy} onClick={createCheckpoint}>Create checkpoint</button>}
      {error && <p className="form-error">{error}</p>}
      {!versions.length && <p className="muted">No checkpoints yet.</p>}
      <div className="version-list">{versions.map((version) => <article className="version-row" key={version.id}>
        <div><strong>{version.label}</strong><div className="muted">{version.creator_name} · {new Date(version.created_at).toLocaleString()}</div></div>
        <div className="version-actions"><button className="btn secondary" onClick={() => inspect(version.id)}>Preview</button>{canRestore && <button className="btn secondary" disabled={busy} onClick={() => restore(version.id)}>Restore</button>}</div>
      </article>)}</div>
      {preview !== null && <pre className="version-preview">{JSON.stringify(preview, null, 2)}</pre>}
    </section>}
  </div>;
}
