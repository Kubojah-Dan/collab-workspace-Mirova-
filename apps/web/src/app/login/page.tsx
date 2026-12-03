import Link from 'next/link';
import AuthShell from '@/components/auth-shell';
import Brand from '@/components/brand';

export default async function Login({ searchParams }: { searchParams: Promise<{ returnTo?: string }> }) {
  const { returnTo } = await searchParams;
  const safeReturnTo = returnTo?.startsWith('/') && !returnTo.startsWith('//') ? returnTo : '/dashboard';
  return <AuthShell><main className="auth"><Brand/><p className="eyebrow auth-eyebrow">Welcome back</p><h1>Good to see you.</h1><p className="muted">Sign in to pick up where your team left off.</p><form action="/api/auth/login" method="post"><input type="hidden" name="returnTo" value={safeReturnTo}/><label className="auth-field">Email address<input className="input" name="email" type="email" autoComplete="email" placeholder="you@company.com" required/></label><label className="auth-field">Password<input className="input" name="password" type="password" autoComplete="current-password" placeholder="Your password" required/></label><button className="btn">Sign in</button></form><p className="auth-footer">New to Mirova? <Link href="/register">Create an account</Link></p></main></AuthShell>;
}
