import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { useAssetUrl } from '../assetCache.js';
import { PRESETS, SHAPES, imageElement, shapeElement, textElement } from '../editor/elements.js';
import { fitText } from '../editor/draw.js';

function Thumb({ asset, onClick }) {
  const url = useAssetUrl(asset.id);
  return (
    <button className="thumb" onClick={onClick} title={asset.prompt || asset.kind}>
      {url && <img src={url} alt={asset.prompt || asset.kind} />}
    </button>
  );
}

export default function Sidebar({ design, addElement, change, newDesign, runAi, upload, busy, credits, libraryVersion }) {
  const [tab, setTab] = useState('design');
  const [prompt, setPrompt] = useState('');
  const [aspectRatio, setAspectRatio] = useState('1:1');
  const [size, setSize] = useState({ width: 800, height: 800 });
  const [assets, setAssets] = useState([]);
  const [error, setError] = useState('');

  const loadLibrary = useCallback(() => {
    api.assets().then((r) => { setAssets(r.assets); setError(''); }, (e) => setError(e.message));
  }, []);
  useEffect(() => { if (tab === 'library') loadLibrary(); }, [tab, libraryVersion, loadLibrary]);

  async function generate(e) {
    e.preventDefault();
    await runAi('Generating image…', () => api.generate({ prompt, aspectRatio }), (asset) =>
      addElement((d) => imageElement(d, asset)));
  }

  const validCustom = [size.width, size.height].every((n) => n >= 100 && n <= 4000);

  return (
    <aside className="panel">
      <div className="tabs" role="tablist">
        {['design', 'ai', 'library'].map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>
            {t === 'ai' ? 'AI' : t[0].toUpperCase() + t.slice(1)}
          </button>
        ))}
      </div>

      {tab === 'design' && (
        <>
          <h3>Add</h3>
          <button onClick={() => addElement((d) => fitText(textElement(d)))}>Add text</button>
          <div className="row">
            {SHAPES.map((s) => <button className="shape" key={s} onClick={() => addElement((d) => shapeElement(d, s))}>{s}</button>)}
          </div>
          <label className="file">Upload image
            <input type="file" accept="image/png,image/jpeg,image/webp" disabled={Boolean(busy)}
              onChange={(e) => { const f = e.target.files[0]; e.target.value = ''; if (f) upload(f); }} />
          </label>

          <h3>Background</h3>
          <div className="row">
            <input type="color" aria-label="Background color"
              value={design.background === 'transparent' ? '#ffffff' : design.background}
              onChange={(e) => change((d) => ({ ...d, background: e.target.value }), 'background')} />
            <button onClick={() => change((d) => ({ ...d, background: 'transparent' }))}>Transparent</button>
          </div>

          <h3>New design</h3>
          {PRESETS.map((p) => (
            <button key={p.label} onClick={() => newDesign(p.width, p.height)}>
              {p.label} <small>{p.width}×{p.height}</small>
            </button>
          ))}
          <div className="row">
            {['width', 'height'].map((k) => (
              <input key={k} type="number" min={100} max={4000} aria-label={`Custom ${k}`} value={size[k]}
                onChange={(e) => setSize({ ...size, [k]: Number(e.target.value) })} />
            ))}
            <button disabled={!validCustom} onClick={() => newDesign(size.width, size.height)}>Custom</button>
          </div>
        </>
      )}

      {tab === 'ai' && (
        <form onSubmit={generate}>
          <h3>Text to image</h3>
          <textarea rows={4} maxLength={1000} placeholder="A cozy coffee shop poster illustration…"
            aria-label="Prompt" value={prompt} onChange={(e) => setPrompt(e.target.value)} />
          <label>Aspect ratio
            <select value={aspectRatio} onChange={(e) => setAspectRatio(e.target.value)}>
              {['1:1', '16:9', '9:16', '2:3', '3:2', '4:5'].map((r) => <option key={r}>{r}</option>)}
            </select>
          </label>
          <button className="primary" disabled={Boolean(busy) || !prompt.trim() || credits < 1}>Generate (1 credit)</button>
          {credits < 1 && <p className="error">You are out of credits.</p>}
          <p className="muted">To remove a background or upscale, select an image on the canvas.</p>
        </form>
      )}

      {tab === 'library' && (
        <>
          {error && <p className="error">{error}</p>}
          {!assets.length && !error && <p className="muted">Your uploads and AI images appear here.</p>}
          <div className="thumbs">
            {assets.map((a) => <Thumb key={a.id} asset={a} onClick={() => addElement((d) => imageElement(d, a))} />)}
          </div>
        </>
      )}
    </aside>
  );
}
