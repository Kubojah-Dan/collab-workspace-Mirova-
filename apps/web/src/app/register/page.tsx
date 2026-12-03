import Link from 'next/link';
import AuthShell from '@/components/auth-shell';
import Brand from '@/components/brand';

export default function Register() {
  return <AuthShell><main className="auth"><Brand/><p className="eyebrow auth-eyebrow">Your team’s next big idea starts here</p><h1>Create your account.</h1><p className="muted">Make a little room for the work you’ll do together.</p><form action="/api/auth/register" method="post"><label className="auth-field">Your name<input className="input" name="name" autoComplete="name" placeholder="Alex Morgan" minLength={2} required/></label><label className="auth-field">Email address<input className="input" name="email" type="email" autoComplete="email" placeholder="you@company.com" required/></label><label className="auth-field">Password<input className="input" name="password" type="password" autoComplete="new-password" placeholder="At least 8 characters" minLength={8} required/></label><button className="btn">Create free account</button></form><p className="auth-footer">Already have an account? <Link href="/login">Sign in</Link></p></main></AuthShell>;
}
