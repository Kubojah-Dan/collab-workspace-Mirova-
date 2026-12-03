import Link from 'next/link';
import { redirect } from 'next/navigation';
import { db } from '@mirova/database';
import { currentUser } from '@/lib/auth';
import DashboardActions from './ui';
import SignOutButton from '@/components/sign-out-button';
import Brand from '@/components/brand';
import { FileText, LayoutDashboard, Plus, Sparkles } from 'lucide-react';
export default async function Dashboard() {
  const user = await currentUser();
  if (!user) redirect('/login');
  const [workspaces, items] = await Promise.all([
    db.query(
      'SELECT w.id,w.name FROM workspaces w JOIN workspace_members m ON m.workspace_id=w.id WHERE m.user_id=$1 ORDER BY w.created_at DESC',
      [user.id],
    ),
    db.query(
      'SELECT DISTINCT i.id,i.title,i.kind,i.workspace_id,i.updated_at FROM items i LEFT JOIN workspace_members m ON m.workspace_id=i.workspace_id LEFT JOIN item_acl a ON a.item_id=i.id AND a.user_id=$1 WHERE i.deleted_at IS NULL AND (i.created_by=$1 OR m.user_id=$1 OR a.user_id=$1) ORDER BY i.updated_at DESC',
      [user.id],
    ),
  ]);
  return (
    <>
      <header className="topbar">
        <Brand href="/dashboard" />
        <nav className="app-nav"><Link className="active" href="/dashboard">Home</Link><a href="#workspaces">Workspaces</a><a href="#pages">My pages</a></nav>
        <div className="account-actions"><span className="account-avatar">{user.displayName.slice(0,1).toUpperCase()}</span><span className="account-name">{user.displayName}</span><SignOutButton /></div>
      </header>
      <main className="shell">
        <section className="dashboard-welcome">
          <div><span className="eyebrow"><Sparkles size={14}/> Your Mirova studio</span><h1>A little room to think, {user.displayName.split(' ')[0]}.</h1><p>Everything your team is creating, all in one place.</p></div>
          <DashboardActions
            workspaces={workspaces.rows as { id: string; name: string }[]}
          />
        </section>
        <div className="section-heading" id="workspaces"><h2>Your workspaces</h2><span className="muted">Spaces shared with your team</span></div>
        {workspaces.rowCount ? (
          <div className="grid">
            {workspaces.rows.map((w) => (
              <Link
                className="card workspace-card"
                href={`/workspaces/${w.id}`}
                key={w.id}
              >
                <div className="eyebrow">Workspace</div>
                <h3>{w.name}</h3><p>Open your team space <span>↗</span></p>
              </Link>
            ))}
          </div>
        ) : (
          <p className="muted">
            Create a workspace to gather your team’s ideas.
          </p>
        )}
        <div className="section-heading" id="pages"><h2>Recent pages</h2><span className="muted">Pick up where you left off</span></div>
        {items.rowCount ? (
          <div className="grid">
            {items.rows.map((item) => {
              const i = item as { id: string; title: string; kind: string };
              return (
                <Link
                  className="card page-card"
                  href={
                    i.kind === 'document'
                      ? `/documents/${i.id}`
                      : `/whiteboards/${i.id}`
                  }
                  key={i.id}
                >
                  <span className={`page-icon${i.kind === 'whiteboard' ? ' board' : ''}`}>{i.kind === 'document' ? <FileText size={18}/> : <LayoutDashboard size={18}/>}</span>
                  <h3>{i.title}</h3><div className="page-meta"><span>{i.kind === 'document' ? 'Document' : 'Whiteboard'}</span><span>Open page ↗</span></div>
                </Link>
              );
            })}
          </div>
        ) : (
          <div className="card muted empty-state">
            <span className="page-icon"><Plus size={18}/></span><strong>Your next idea starts here.</strong>
            A fresh page is a good place to start. Create a document or
            whiteboard above.
          </div>
        )}
      </main>
    </>
  );
}
