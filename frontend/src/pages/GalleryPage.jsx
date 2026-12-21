import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { downloadAsset, evictAsset, useAssetUrl } from '../assetCache.js';

const FILTERS = [['', 'All images'], ['generated', 'Generated'], ['bg-removed', 'Cut-outs'],
  ['upscaled', 'Upscaled'], ['upload', 'Uploads'], ['export', 'Exports']];

function AssetCard({ asset, busy, credits, sendToStudio, edit, remove, onError }) {
  const url = useAssetUrl(asset.id);
  return (
    <article className="card">
      <div className="preview">{url && <img src={url} alt={asset.prompt || asset.kind} />}</div>
      <p title={asset.prompt}>{asset.prompt || asset.kind}</p>
      <small>{asset.width}×{asset.height} · {asset.kind}</small>
      <div className="row">
        <button onClick={() => sendToStudio('addAsset', asset)}>Use on canvas</button>
        <button onClick={() => downloadAsset(asset).catch(onError)}>Download</button>
        <button disabled={busy || credits < 1} onClick={() => edit('removeBackground', asset)}>Remove BG</button>
        <button disabled={busy || credits < 1} onClick={() => edit('upscale', asset)}>Upscale</button>
        <button className="danger" disabled={busy} onClick={() => remove(asset)}>Delete</button>
      </div>
    </article>
  );
}

export default function GalleryPage({ sendToStudio }) {
  const { user, setCredits } = useAuth();
  const [kind, setKind] = useState('');
  const [assets, setAssets] = useState([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [designs, setDesigns] = useState([]);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const onError = useCallback((e) => setError(e.message), []);

  const load = useCallback(async (nextPage = 1) => {
    try {
      const r = await api.assets(kind, nextPage);
      setAssets((current) => (nextPage === 1 ? r.assets : [...current, ...r.assets]));
      setPage(nextPage);
      setHasMore(r.hasMore);
    } catch (e) {
      onError(e);
    }
  }, [kind, onError]);

  useEffect(() => { load(1); }, [load]);
  useEffect(() => { api.designs().then((r) => setDesigns(r.designs), onError); }, [onError]);

  async function run(label, task) {
    setBusy(label);
    setError('');
    try {
      await task();
      await load(1);
    } catch (e) {
      if (typeof e.credits === 'number') setCredits(e.credits);
      const msg = e.status === 409
        ? `${e.message} Use the "Unlock credits" button in the top bar to clear the lock.`
        : e.message;
      setError(msg);
    } finally {
      setBusy('');
    }
  }
  const edit = (operation, asset) => run(
    operation === 'upscale' ? 'Upscaling…' : 'Removing background…',
    async () => setCredits((await api[operation](asset.id)).credits),
  );
  const remove = (asset) => window.confirm('Delete this image? Designs that use it will lose it.')
    && run('Deleting…', async () => {
      await api.deleteAsset(asset.id);
      evictAsset(asset.id);
    });

  async function removeDesign(design) {
    if (!window.confirm(`Delete "${design.name}"?`)) return;
    try {
      await api.deleteDesign(design.id);
      setDesigns((list) => list.filter((d) => d.id !== design.id));
    } catch (e) {
      onError(e);
    }
  }

  return (
    <main className="gallery">
      {error && <p className="error" role="alert">{error}</p>}
      <h2>Saved designs</h2>
      {!designs.length && <p className="muted">Nothing saved yet.</p>}
      <div className="cards">
        {designs.map((d) => (
          <article className="card" key={d.id}>
            <div className="preview">{d.thumbnail && <img src={d.thumbnail} alt={d.name} />}</div>
            <p>{d.name}</p>
            <small>{d.width}×{d.height}</small>
            <div className="row">
              <button onClick={() => sendToStudio('openDesign', d.id)}>Open</button>
              <button className="danger" onClick={() => removeDesign(d)}>Delete</button>
            </div>
          </article>
        ))}
      </div>

      <h2>Images</h2>
      <div className="tabs">
        {FILTERS.map(([value, label]) => (
          <button key={value} aria-selected={kind === value} onClick={() => setKind(value)}>{label}</button>
        ))}
      </div>
      {busy && <p>{busy}</p>}
      {!assets.length && <p className="muted">No images here yet.</p>}
      <div className="cards">
        {assets.map((a) => (
          <AssetCard key={a.id} asset={a} busy={Boolean(busy)} credits={user.credits} sendToStudio={sendToStudio}
            edit={edit} remove={remove} onError={onError} />
        ))}
      </div>
      {hasMore && <button onClick={() => load(page + 1)}>Load more</button>}
    </main>
  );
}
