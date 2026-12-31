import React, { useState } from 'react';
import { request } from './api';

export default function Account({ mode, token, onNavigate, onAuthenticated }) {
  const [name, setName] = useState(''), [email, setEmail] = useState('');
  const [password, setPassword] = useState(''), [confirm, setConfirm] = useState('');
  const [error, setError] = useState(''), [message, setMessage] = useState('');
  const [devLink, setDevLink] = useState(''), [busy, setBusy] = useState(false);
  const titles = { login: 'Sign in', signup: 'Create an account', forgot: 'Forgot password', 'reset-password': 'Set a new password' };
  async function submit(e) {
    e.preventDefault(); setError(''); setMessage(''); setDevLink('');
    if (['signup', 'reset-password'].includes(mode) && password !== confirm) {
      setError('Passwords do not match.'); return;
    }
    setBusy(true);
    try {
      if (mode === 'login' || mode === 'signup') {
        const user = await request(mode === 'login' ? '/auth/login' : '/auth/register', {
          method: 'POST', body: mode === 'login' ? { email, password } : { name, email, password }
        });
        onAuthenticated(user);
      } else if (mode === 'forgot') {
        const result = await request('/auth/forgot-password', { method: 'POST', body: { email } });
        setMessage(result.message); setDevLink(result.development_reset_link || '');
      } else {
        if (!token) throw new Error('This reset link is missing its token. Request a new link.');
        await request('/auth/reset-password', { method: 'POST', body: { token, password } });
        setMessage('Password updated. You can now sign in.');
        setPassword(''); setConfirm('');
      }
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  return <form className="card auth account-card" onSubmit={submit}>
    <div className="eyebrow">DependencyRadar account</div><h2>{titles[mode]}</h2>
    <p className="muted">{mode === 'forgot' ? 'Enter your account email to request a reset link.' :
      mode === 'signup' ? 'Create a private workspace for your projects.' : mode === 'login' ? 'Access your project workspace.' : 'Choose a password with at least 8 characters.'}</p>
    <div className="section">
      {mode === 'signup' && <label className="field"><span>Display name</span><input required maxLength={100} autoComplete="name" value={name} onChange={e => setName(e.target.value)} /></label>}
      {mode !== 'reset-password' && <label className="field"><span>Email</span><input required type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} /></label>}
      {mode !== 'forgot' && <label className="field"><span>Password</span><input required type="password" minLength={mode === 'login' ? 1 : 8} maxLength={128} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={password} onChange={e => setPassword(e.target.value)} /></label>}
      {['signup', 'reset-password'].includes(mode) && <label className="field"><span>Confirm password</span><input required type="password" maxLength={128} autoComplete="new-password" value={confirm} onChange={e => setConfirm(e.target.value)} /></label>}
      {error && <p className="error" role="alert">{error}</p>}
      {message && <p className="notice" role="status">{message}</p>}
      {devLink && <p className="notice">Local development only <a href={devLink}>Open reset link</a></p>}
      <button className="primary full" disabled={busy || (mode === 'reset-password' && (!token || !!message))}>{busy ? 'Please wait…' : titles[mode]}</button>
    </div>
    <div className="account-links">
      {mode === 'login' && <><button type="button" className="linkbtn" onClick={() => onNavigate('forgot')}>Forgot password?</button><button type="button" className="linkbtn" onClick={() => onNavigate('signup')}>Create account</button></>}
      {mode !== 'login' && <button type="button" className="linkbtn" onClick={() => onNavigate('login')}>Back to sign in</button>}
    </div>
  </form>;
}
