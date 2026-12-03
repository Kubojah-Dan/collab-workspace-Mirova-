'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { FileText, LayoutDashboard, Plus, X } from 'lucide-react';

type Workspace = { id: string; name: string };
type CreateKind = 'workspace' | 'document' | 'whiteboard';

export default function DashboardActions({ workspaces }: { workspaces: Workspace[] }) {
  const [kind, setKind] = useState<CreateKind | null>(null);
  const [name, setName] = useState('');
  const [workspaceId, setWorkspaceId] = useState(workspaces[0]?.id ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [portalReady, setPortalReady] = useState(false);
  useEffect(() => setPortalReady(true), []);
  async function create(event: React.FormEvent) {
    event.preventDefault(); if (!kind) return;
    setBusy(true); setError('');
    const isWorkspace = kind === 'workspace';
    const response = await fetch(isWorkspace ? '/api/workspaces' : '/api/items', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify(isWorkspace ? { name } : { title: name, kind, workspaceId: workspaceId || null }),
    });
    const body = await response.json(); setBusy(false);
    if (!response.ok) { setError(body.error ?? 'Could not create this page.'); return; }
    sessionStorage.setItem('mirova:show-loader-next-load', '1');
    if (isWorkspace) location.assign(`/workspaces/${body.workspace.id}`);
    else location.assign(kind === 'document' ? `/documents/${body.item.id}` : `/whiteboards/${body.item.id}`);
  }
  const options: { id: CreateKind; label: string; icon: typeof FileText; hint: string }[] = [
    { id: 'document', label: 'Document', icon: FileText, hint: 'Write and shape ideas together' },
    { id: 'whiteboard', label: 'Whiteboard', icon: LayoutDashboard, hint: 'Sketch, map, and explore freely' },
    { id: 'workspace', label: 'Workspace', icon: Plus, hint: 'Bring your team’s pages together' },
  ];
  return <><div className="dashboard-actions"><button className="btn" onClick={() => { setKind('document'); setName(''); setError(''); }}><Plus size={16}/> New page</button><button className="btn secondary" onClick={() => { setKind('workspace'); setName(''); setError(''); }}>+ Workspace</button></div>{kind && portalReady && createPortal(<div className="dialog-backdrop create-backdrop" onMouseDown={event=>{if(event.target===event.currentTarget)setKind(null);}}><section className="create-dialog" role="dialog" aria-modal="true" aria-label="Create in Mirova"><div className="versions-heading"><div><span className="eyebrow">Make something new</span><h2>{kind==='workspace'?'Create a workspace':`Create a ${kind}`}</h2></div><button onClick={()=>setKind(null)} aria-label="Close"><X size={18}/></button></div><div className="create-kind-list">{options.map(option=>{const Icon=option.icon;return <button type="button" className={kind===option.id?'selected':''} key={option.id} onClick={()=>setKind(option.id)}><Icon size={19}/><span><b>{option.label}</b><small>{option.hint}</small></span></button>;})}</div><form onSubmit={create}><label className="auth-field">{kind==='workspace'?'Workspace name':'Page title'}<input className="input" value={name} onChange={event=>setName(event.target.value)} placeholder={kind==='workspace'?'e.g. Product team':'Give your idea a name'} maxLength={180} autoFocus required/></label>{kind!=='workspace'&&workspaces.length>0&&<label className="auth-field">Add to workspace<select className="input" value={workspaceId} onChange={event=>setWorkspaceId(event.target.value)}>{workspaces.map(workspace=><option key={workspace.id} value={workspace.id}>{workspace.name}</option>)}</select></label>}{error&&<p className="form-error">{error}</p>}<button className="btn" disabled={busy}>{busy?'Creating…':`Create ${kind}`}</button></form></section></div>, document.body)}</>;
}
