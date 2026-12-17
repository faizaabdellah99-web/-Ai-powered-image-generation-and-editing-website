import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';
import { useAuth } from './auth.jsx';
import AuthPage from './pages/AuthPage.jsx';
import StudioPage from './pages/StudioPage.jsx';
import GalleryPage from './pages/GalleryPage.jsx';
import TopBar from './components/TopBar.jsx';

const readRoute = () => (window.location.hash === '#/gallery' ? 'gallery' : 'studio');

export default function App() {
  const { user, loading } = useAuth();
  const [route, setRoute] = useState(readRoute);
  const [config, setConfig] = useState({});
  // A message from the gallery to the studio ("add this image", "open this design").
  const [request, setRequest] = useState(null);

  useEffect(() => {
    const onHash = () => setRoute(readRoute());
    window.addEventListener('hashchange', onHash);
    api.config().then(setConfig, () => {});
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => { if (!user) setRequest(null); }, [user]);

  const sendToStudio = useCallback((type, payload) => {
    setRequest({ type, payload, nonce: crypto.randomUUID() });
    window.location.hash = '#/studio';
  }, []);

  if (loading) return <p className="center">Loading…</p>;
  if (!user) return <AuthPage />; // every app screen is behind this gate

  return (
    <div className="app">
      <TopBar route={route} config={config} />
      {/* The studio stays mounted so unsaved work survives a visit to the gallery. */}
      <StudioPage key={user.id} active={route === 'studio'} request={request} />
      {route === 'gallery' && <GalleryPage sendToStudio={sendToStudio} />}
    </div>
  );
}
