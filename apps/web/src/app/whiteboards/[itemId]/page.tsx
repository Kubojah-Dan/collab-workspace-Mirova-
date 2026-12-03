import { notFound, redirect } from 'next/navigation';
import Link from 'next/link';
import { currentUser } from '@/lib/auth';
import { resolveItemAccess } from '@mirova/database';
import Whiteboard from './whiteboard';
import VersionsPanel from '@/components/versions-panel';
import SharingDialog from '@/components/sharing-dialog';
import './whiteboard.css';
import Brand from '@/components/brand';

export default async function WhiteboardPage({
  params,
}: {
  params: Promise<{ itemId: string }>;
}) {
  const user = await currentUser();
  if (!user) redirect('/login');
  const { itemId } = await params;
  const item = await resolveItemAccess(itemId, user.id);
  if (!item || item.kind !== 'whiteboard') notFound();
  return (
    <>
      <header className="topbar editor-page-header">
        <Brand href="/dashboard" />
        <span className="editor-title">{item.title}</span>
        <div className="editor-actions"><VersionsPanel itemId={item.id} generation={item.active_generation} canRestore={item.role === 'owner'} canCreate={item.role === 'owner' || item.role === 'editor'} />
        <SharingDialog itemId={item.id} canManage={item.role === 'owner'} />
        <Link href="/dashboard" className="btn secondary">All pages</Link></div>
      </header>
      <Whiteboard
        itemId={item.id}
        title={item.title}
        displayName={user.displayName}
        accountId={user.id}
        generation={item.active_generation}
        role={item.role}
      />
    </>
  );
}
