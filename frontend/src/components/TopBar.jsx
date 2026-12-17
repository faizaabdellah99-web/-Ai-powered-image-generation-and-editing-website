import { useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';

export default function TopBar({ route, config }) {
  const { user, logout, setCredits } = useAuth();
  const [error, setError] = useState('');

  async function topup() {
    setError('');
    try {
      setCredits((await api.topup()).credits);
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <header className="topbar">
      <strong>Canvas AI</strong>
      <nav>
        <a href="#/studio" aria-current={route === 'studio' ? 'page' : undefined}>Studio</a>
        <a href="#/gallery" aria-current={route === 'gallery' ? 'page' : undefined}>Gallery</a>
      </nav>
      {config.aiProvider === 'mock' && <span className="badge">Demo mode: AI results are placeholders</span>}
      <div className="spacer" />
      {error && <span className="error">{error}</span>}
      <span className="credits" data-testid="credits">{user.credits} credits</span>
      {config.testTopup && <button onClick={topup}>+{config.topupAmount} demo credits</button>}
      <span className="username">{user.name}</span>
      <button onClick={logout}>Log out</button>
    </header>
  );
}
