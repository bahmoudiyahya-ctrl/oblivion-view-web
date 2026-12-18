'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Logo from './Logo';

export default function LoginScreen() {
  const router = useRouter();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!username.trim() || !password) { setError('Enter your username and password.'); return; }
    setBusy(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setError(data.error || 'Sign-in failed.'); setBusy(false); return; }
      router.replace('/dashboard');
      router.refresh();
    } catch {
      setError('Cannot reach the server. Check your connection.');
      setBusy(false);
    }
  }

  return (
    <div className="login-view">
      <div className="bg-navy" aria-hidden="true" />
      <div className="bg-glow bg-glow-a" aria-hidden="true" />
      <div className="bg-glow bg-glow-b" aria-hidden="true" />
      <div className="bg-grid" aria-hidden="true" />
      <div className="login-card glass">
        <Logo variant="login" className="logo-md" />
        <h1 className="brand-title">OBLIVION VIEW</h1>
        <p className="brand-sub">STAFF CONTROL DECK · RESTRICTED ACCESS</p>
        <form onSubmit={onSubmit} autoComplete="off" noValidate>
          <label className="field">
            <span>USERNAME</span>
            <input value={username} onChange={(e) => setUsername(e.target.value)} type="text" maxLength={40} spellCheck={false} autoComplete="username" />
          </label>
          <label className="field">
            <span>PASSWORD</span>
            <input value={password} onChange={(e) => setPassword(e.target.value)} type="password" maxLength={100} autoComplete="current-password" />
          </label>
          <p className="login-error" role="alert">{error}</p>
          <button type="submit" className="btn btn-primary btn-block" disabled={busy}>{busy ? 'AUTHORIZING…' : 'AUTHORIZE ACCESS'}</button>
        </form>
        <p className="login-foot">Access is limited to authorized staff accounts. Every action is recorded on your account. Player accounts never use this page.</p>
      </div>
    </div>
  );
}
