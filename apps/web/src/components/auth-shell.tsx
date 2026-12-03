import type { ReactNode } from 'react';
import { Check, Users, Wifi } from 'lucide-react';
import Brand from '@/components/brand';

export default function AuthShell({ children }: { children: ReactNode }) {
  return <main className="auth-page"><aside className="auth-aside"><Brand/><div className="auth-pitch"><span className="eyebrow">Make room for good ideas</span><h2>Great work starts when we <span>think together.</span></h2><p>One shared space for the notes, sketches, and conversations that turn into something meaningful.</p><div className="auth-list"><span><Check/> Live collaboration, wherever your team is</span><span><Users/> Documents and infinite whiteboards</span><span><Wifi/> Your work stays with you, even offline</span></div></div><div className="auth-aside-foot">A calmer place to make progress together.</div></aside><section className="auth-form-side">{children}</section></main>;
}
