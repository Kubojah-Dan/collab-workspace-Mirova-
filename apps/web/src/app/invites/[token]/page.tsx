import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/auth';
import InviteAccept from './invite-accept';

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const user = await currentUser();
  const { token } = await params;
  if (!user) redirect(`/login?returnTo=${encodeURIComponent(`/invites/${token}`)}`);
  return <InviteAccept token={token} />;
}
