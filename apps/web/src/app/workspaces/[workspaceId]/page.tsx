import { notFound, redirect } from 'next/navigation';
import Link from 'next/link';
import { db } from '@mirova/database';
import { currentUser } from '@/lib/auth';
import WorkspaceSettings from './settings';
import Brand from '@/components/brand';
import { ArrowLeft, FileText, LayoutDashboard, Plus, Sparkles } from 'lucide-react';

export default async function WorkspacePage({ params }: { params: Promise<{ workspaceId: string }> }) {
  const user = await currentUser(); if (!user) redirect('/login');
  const { workspaceId } = await params;
  const result = await db.query(`SELECT w.id,w.name,m.role FROM workspaces w JOIN workspace_members m ON m.workspace_id=w.id WHERE w.id=$1 AND m.user_id=$2`, [workspaceId, user.id]);
  if (!result.rowCount) notFound();
  const workspace = result.rows[0] as { id: string; name: string; role: string };
  const items = await db.query('SELECT id,title,kind,updated_at FROM items WHERE workspace_id=$1 AND deleted_at IS NULL ORDER BY updated_at DESC LIMIT 50', [workspaceId]);
  return <><header className="topbar"><Brand href="/dashboard"/><nav className="app-nav"><Link href="/dashboard">Home</Link><span className="nav-separator">/</span><span className="active">{workspace.name}</span></nav><Link className="btn secondary" href="/dashboard"><ArrowLeft size={15}/> Dashboard</Link></header><main className="shell"><div className="workspace-hero"><span className="workspace-mark"><Sparkles size={20}/></span><div><span className="eyebrow">Team workspace</span><h1>{workspace.name}</h1><p>A shared home for your team’s thinking.</p></div><WorkspaceSettings id={workspace.id} name={workspace.name} role={workspace.role}/></div><div className="section-heading"><h2>Pages</h2><span className="muted">{items.rowCount} {items.rowCount===1?'page':'pages'} in this space</span></div>{items.rowCount ? <div className="grid">{items.rows.map((row) => { const item=row as {id:string;title:string;kind:string;updated_at:string};return <Link className="card page-card" href={item.kind==='document'?`/documents/${item.id}`:`/whiteboards/${item.id}`} key={item.id}><span className={`page-icon${item.kind==='whiteboard'?' board':''}`}>{item.kind==='document'?<FileText size={18}/>:<LayoutDashboard size={18}/>}</span><h3>{item.title}</h3><div className="page-meta"><span>{item.kind==='document'?'Document':'Whiteboard'}</span><span>{new Date(item.updated_at).toLocaleDateString()}</span></div></Link>;})}</div>:<div className="empty-state card"><span className="page-icon"><Plus size={18}/></span><strong>This space is ready for its first idea.</strong><p>Create a document or whiteboard from your dashboard to get started.</p><Link className="btn" href="/dashboard">Go to dashboard</Link></div>}</main></>;
}
