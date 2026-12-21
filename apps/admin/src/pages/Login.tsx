import { useState, type FormEvent } from 'react';
import { errorText } from '../api';
import { useAuth } from '../auth';

export default function Login() {
  const { login, notice } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await login(email.trim(), password);
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }
  return (
    <div className="login">
      <form className="card" onSubmit={submit} aria-label="Sign in">
        <div className="brand" style={{ padding: 0, marginBottom: 8 }}>ZEROCONNECTION</div>
        <h1 style={{ fontSize: 22, marginBottom: 20 }}>Admin sign in</h1>
        {notice && <div className="ok-msg">{notice}</div>}
        {error && <div className="err" role="alert">{error}</div>}
        <label className="field"><span>Email</span><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" required /></label>
        <label className="field"><span>Password</span><input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required /></label>
        <button className="btn" style={{ width: '100%' }} disabled={busy || !email || !password}>{busy ? 'Signing in…' : 'Sign in'}</button>
      </form>
    </div>
  );
}
