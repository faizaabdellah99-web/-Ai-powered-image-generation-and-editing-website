import { useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';

export default function TopBar({ route, config }) {
  const { user, logout, setCredits } = useAuth();
  const [error, setError] = useState('');
  const [unlocking, setUnlocking] = useState(false);

  async function topup() {
    setError('');
    try {
      setCredits((await api.topup()).credits);
    } catch (err) {
      setError(err.message);
    }
  }

  async function unlock() {
    setError('');
    setUnlocking(true);
    try {
      const { credits } = await api.unlockCredits();
      setCredits(credits);
    } catch (err) {
      setError(err.message);
    } finally {
      setUnlocking(false);
    }
  }

  return (
    <header className="topbar">
      <strong>FrameLab AI</strong>
      <nav>
        <a href="#/studio" aria-current={route === 'studio' ? 'page' : undefined}>Studio</a>
        <a href="#/gallery" aria-current={route === 'gallery' ? 'page' : undefined}>Gallery</a>
      </nav>
      <div className="spacer" />
      {error && <span className="error">{error}</span>}
      <span className="credits" data-testid="credits">{user.credits} credits</span>
      {config.testTopup && <button onClick={topup}>+{config.topupAmount} demo credits</button>}
      {/* Shown always so users can self-recover from a stuck credit lock */}
      <button
        className="link"
        onClick={unlock}
        disabled={unlocking}
        title="Clear any stuck in-flight credit locks left by a failed or timed-out request"
      >
        {unlocking ? 'Unlocking…' : 'Unlock credits'}
      </button>
      <span className="username">{user.name}</span>
      <button onClick={logout}>Log out</button>
    </header>
  );
}
