import { useState } from 'react';
import { useAuth } from '../auth.jsx';

export default function AuthPage() {
  const { authenticate } = useAuth();
  const [mode, setMode] = useState('login');
  const [fields, setFields] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const signup = mode === 'register';
  const bind = (key) => ({ value: fields[key], onChange: (e) => setFields({ ...fields, [key]: e.target.value }) });

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await authenticate(mode, fields);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <main className="auth">
      <form onSubmit={submit}>
        <h1>Canvas AI Studio</h1>
        <p>{signup ? 'Create an account and get 5 free credits.' : 'Log in to your workspace.'}</p>
        {signup && <label>Name<input {...bind('name')} required maxLength={60} autoComplete="name" /></label>}
        <label>Email<input type="email" {...bind('email')} required autoComplete="email" /></label>
        <label>Password
          <input type="password" {...bind('password')} required minLength={signup ? 8 : undefined}
            autoComplete={signup ? 'new-password' : 'current-password'} />
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary" disabled={busy}>{busy ? 'Please wait…' : signup ? 'Sign up' : 'Log in'}</button>
        <button type="button" className="link" onClick={() => { setMode(signup ? 'login' : 'register'); setError(''); }}>
          {signup ? 'I already have an account' : 'Create a new account'}
        </button>
      </form>
    </main>
  );
}
