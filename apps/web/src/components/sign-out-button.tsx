'use client';

export default function SignOutButton() {
  async function signOut() {
    const names = JSON.parse(localStorage.getItem('mirova:cache-names') ?? '[]') as string[];
    await Promise.all(names.map((name) => new Promise<void>((resolve) => {
      const request = indexedDB.deleteDatabase(name);
      request.onsuccess = request.onerror = request.onblocked = () => resolve();
    })));
    localStorage.removeItem('mirova:cache-names');
    const response = await fetch('/api/auth/logout', { method: 'POST' });
    if (response.redirected) location.assign(response.url); else location.assign('/login');
  }
  return <button className="btn secondary" onClick={() => void signOut()}>Sign out</button>;
}
