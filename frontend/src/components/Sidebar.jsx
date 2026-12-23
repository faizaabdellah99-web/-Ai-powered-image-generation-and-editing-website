import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api.js';
import { useAssetUrl } from '../assetCache.js';
import { GRADIENT_PRESETS, PRESETS, SHAPES, imageElement, shapeElement, textElement, titleFromPrompt } from '../editor/elements.js';
import { fitText, parseLinearGradient } from '../editor/draw.js';

const VISIBLE_PROMPTS = 8;

function readClearedAt(key) {
  try { return Number(localStorage.getItem(key)) || 0; } catch { return 0; }
}

function writeClearedAt(key, value) {
  try { localStorage.setItem(key, String(value)); } catch { /* ignore */ }
}

function Thumb({ asset, onClick, onSetBg }) {
  const url = useAssetUrl(asset.id);
  return (
    <div className="thumb-wrap">
      <button type="button" className="thumb" onClick={onClick} title={asset.prompt || asset.kind}>
        {url && <img src={url} alt={asset.prompt || asset.kind} />}
      </button>
      {onSetBg && (
        <span className="thumb-bg-wrap">
          <button
            type="button"
            className="thumb-bg-btn"
            aria-label="Use as FrameLab AI background"
            onClick={onSetBg}
          >
            BG
          </button>
          <span className="thumb-bg-tip" aria-hidden="true">Use as FrameLab AI background</span>
        </span>
      )}
    </div>
  );
}

function HistoryThumb({ assetId }) {
  const url = useAssetUrl(assetId);
  return <span className="history-thumb">{url && <img src={url} alt="" />}</span>;
}

export default function Sidebar({ design, addElement, change, newDesign, runAi, upload, busy, credits, libraryVersion, userId }) {
  const [tab, setTab] = useState('design');
  const [bgMode, setBgMode] = useState('solid');
  const [prompt, setPrompt] = useState('');
  const [aspectRatio, setAspectRatio] = useState('1:1');
  const [size, setSize] = useState({ width: 800, height: 800 });
  const [assets, setAssets] = useState([]);
  const [promptAssets, setPromptAssets] = useState([]);
  const [promptFilter, setPromptFilter] = useState('');
  const [showAllPrompts, setShowAllPrompts] = useState(false);
  const clearedKey = `framelab.promptsClearedAt.${userId || 'anon'}`;
  const [clearedAt, setClearedAt] = useState(() => readClearedAt(clearedKey));
  const [error, setError] = useState('');
  const promptRef = useRef(null);

  const loadLibrary = useCallback(() => {
    api.assets().then((r) => { setAssets(r.assets); setError(''); }, (e) => setError(e.message));
  }, []);

  const loadPrompts = useCallback(() => {
    api.assets('generated', 1).then((r) => setPromptAssets(r.assets || []), () => {});
  }, []);

  useEffect(() => {
    if (tab === 'library' || (tab === 'design' && bgMode === 'image')) loadLibrary();
  }, [tab, bgMode, libraryVersion, loadLibrary]);

  useEffect(() => {
    if (tab === 'ai') loadPrompts();
  }, [tab, libraryVersion, loadPrompts]);

  const promptHistory = useMemo(() => {
    const seen = new Set();
    const list = [];
    for (const a of promptAssets) {
      if (clearedAt && a.createdAt && new Date(a.createdAt).getTime() <= clearedAt) continue;
      const p = a.prompt?.trim();
      if (!p || seen.has(p)) continue;
      seen.add(p);
      list.push({ id: a.id, prompt: p });
    }
    return list;
  }, [promptAssets, clearedAt]);

  const filteredPrompts = useMemo(() => {
    const q = promptFilter.trim().toLowerCase();
    if (!q) return promptHistory;
    return promptHistory.filter((item) => item.prompt.toLowerCase().includes(q));
  }, [promptHistory, promptFilter]);

  const visiblePrompts = showAllPrompts ? filteredPrompts : filteredPrompts.slice(0, VISIBLE_PROMPTS);
  const hiddenCount = Math.max(0, filteredPrompts.length - VISIBLE_PROMPTS);

  function clearPromptHistory() {
    const now = Date.now();
    writeClearedAt(clearedKey, now);
    setClearedAt(now);
    setPromptFilter('');
    setShowAllPrompts(false);
  }

  const grad = parseLinearGradient(design.background) || { angle: 135, from: '#6c4cf1', to: '#ff7eb3' };
  const setGradient = (patch) => {
    const next = { ...grad, ...patch };
    change(
      (d) => ({ ...d, background: `linear-gradient(${next.angle}deg, ${next.from}, ${next.to})` }),
      'background',
    );
  };

  async function generate(e) {
    e.preventDefault();
    const currentPrompt = prompt;
    await runAi('Generating...', () => api.generate({ prompt: currentPrompt, aspectRatio }), (asset) =>
      addElement((d) => imageElement(d, asset), titleFromPrompt(currentPrompt)));
  }

  const validCustom = [size.width, size.height].every((n) => n >= 100 && n <= 4000);
  const solidValue = design.background && design.background.startsWith('#') ? design.background : '#ffffff';

  return (
    <aside className="panel">
      <div className="tabs" role="tablist">
        {['design', 'ai', 'library'].map((t) => (
          <button type="button" key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>
            {t === 'ai' ? 'AI' : t[0].toUpperCase() + t.slice(1)}
          </button>
        ))}
      </div>

      {tab === 'design' && (
        <>
          <h3>Add</h3>
          <button type="button" onClick={() => addElement((d) => fitText(textElement(d)))}>Add text</button>
          <div className="row">
            {SHAPES.map((s) => (
              <button type="button" className="shape" key={s} onClick={() => addElement((d) => shapeElement(d, s))}>
                {s}
              </button>
            ))}
          </div>
          <label className="file">Upload image
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              disabled={Boolean(busy)}
              onChange={(e) => { const f = e.target.files[0]; e.target.value = ''; if (f) upload(f); }}
            />
          </label>

          <h3>Background</h3>
          <div className="btn-group full" role="tablist" aria-label="Background type">
            {[['solid', 'Solid'], ['gradient', 'Gradient'], ['image', 'Image']].map(([key, label]) => (
              <button type="button" key={key} aria-pressed={bgMode === key} onClick={() => setBgMode(key)}>
                {label}
              </button>
            ))}
          </div>

          {bgMode === 'solid' && (
            <div className="row">
              <div className="color-field flex-1">
                <input
                  type="color"
                  aria-label="Background color"
                  value={solidValue}
                  onChange={(e) => change((d) => ({ ...d, background: e.target.value }), 'background')}
                />
                <span className="hex-code">{design.background === 'transparent' ? 'transparent' : solidValue}</span>
              </div>
              <button
                type="button"
                aria-pressed={design.background === 'transparent'}
                onClick={() => change((d) => ({ ...d, background: 'transparent' }))}
              >
                None
              </button>
            </div>
          )}

          {bgMode === 'gradient' && (
            <div className="prop-group">
              <div className="swatches">
                {GRADIENT_PRESETS.map((preset) => (
                  <button
                    type="button"
                    key={preset.label}
                    className={`swatch ${design.background === preset.value ? 'active' : ''}`}
                    style={{ background: preset.value }}
                    title={preset.label}
                    aria-label={`${preset.label} gradient`}
                    onClick={() => change((d) => ({ ...d, background: preset.value }))}
                  />
                ))}
              </div>
              <div className="grid">
                <label>
                  <span>Start</span>
                  <div className="color-field">
                    <input type="color" aria-label="Gradient start color" value={grad.from} onChange={(e) => setGradient({ from: e.target.value })} />
                    <span className="hex-code">{grad.from}</span>
                  </div>
                </label>
                <label>
                  <span>End</span>
                  <div className="color-field">
                    <input type="color" aria-label="Gradient end color" value={grad.to} onChange={(e) => setGradient({ to: e.target.value })} />
                    <span className="hex-code">{grad.to}</span>
                  </div>
                </label>
              </div>
              <label className="slider-row">
                <span className="slider-label">
                  <span>Angle</span>
                  <span className="slider-val">{grad.angle}°</span>
                </span>
                <input
                  type="range"
                  min={0}
                  max={360}
                  step={15}
                  value={grad.angle}
                  onChange={(e) => setGradient({ angle: Number(e.target.value) })}
                />
              </label>
            </div>
          )}

          {bgMode === 'image' && (
            <div className="prop-group">
              {design.backgroundAssetId && (
                <button
                  type="button"
                  className="mini-btn"
                  onClick={() => change((d) => ({ ...d, backgroundAssetId: null }))}
                >
                  Remove background image
                </button>
              )}
              {!assets.length && <p className="muted small-note">Upload or generate an image first.</p>}
              <div className="thumbs">
                {assets.slice(0, 12).map((a) => (
                  <Thumb
                    key={a.id}
                    asset={a}
                    onClick={() => change((d) => ({ ...d, backgroundAssetId: a.id }))}
                  />
                ))}
              </div>
            </div>
          )}

          <h3>New design</h3>
          {PRESETS.map((p) => (
            <button type="button" key={p.label} onClick={() => newDesign(p.width, p.height)}>
              {p.label} <small>{p.width}×{p.height}</small>
            </button>
          ))}
          <div className="row">
            {['width', 'height'].map((k) => (
              <input
                key={k}
                type="number"
                min={100}
                max={4000}
                aria-label={`Custom ${k}`}
                value={size[k]}
                onChange={(e) => setSize({ ...size, [k]: Number(e.target.value) })}
              />
            ))}
            <button type="button" disabled={!validCustom} onClick={() => newDesign(size.width, size.height)}>Custom</button>
          </div>
        </>
      )}

      {tab === 'ai' && (
        <>
          <form onSubmit={generate}>
            <h3>Text to image</h3>
            <textarea
              ref={promptRef}
              rows={4}
              maxLength={1000}
              placeholder="A cozy coffee shop poster illustration..."
              aria-label="Prompt"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
            />
            <label>Aspect ratio
              <select value={aspectRatio} onChange={(e) => setAspectRatio(e.target.value)}>
                {['1:1', '16:9', '9:16', '2:3', '3:2', '4:5'].map((r) => <option key={r}>{r}</option>)}
              </select>
            </label>
            <button className="primary" disabled={Boolean(busy) || !prompt.trim() || credits < 1}>Generate (1 credit)</button>
            {credits < 1 && <p className="error small-note">No credits left. Grab &ldquo;+10 demo credits&rdquo; above.</p>}
          </form>

          <div className="section-head prompt-head">
            <h3>Prompt history</h3>
            {promptHistory.length > 0 && (
              <button type="button" className="link mini-link" onClick={clearPromptHistory}>
                Clear
              </button>
            )}
          </div>
          {!promptHistory.length ? (
            <p className="muted small-note">Past prompts show up here.</p>
          ) : (
            <>
              <input
                type="search"
                className="prompt-filter"
                placeholder="Filter prompts..."
                aria-label="Filter prompts"
                value={promptFilter}
                onChange={(e) => {
                  setPromptFilter(e.target.value);
                  setShowAllPrompts(false);
                }}
              />
              {!filteredPrompts.length ? (
                <p className="muted small-note">No prompts match &ldquo;{promptFilter.trim()}&rdquo;.</p>
              ) : (
                <ul className="prompt-history">
                  {visiblePrompts.map((item) => (
                    <li key={item.id} className="prompt-item">
                      <HistoryThumb assetId={item.id} />
                      <span className="prompt-text" title={item.prompt}>{item.prompt}</span>
                      <button
                        type="button"
                        className="mini-btn"
                        onClick={() => {
                          setPrompt(item.prompt);
                          promptRef.current?.focus();
                        }}
                      >
                        Reuse
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {hiddenCount > 0 && (
                <button
                  type="button"
                  className="link mini-link prompt-toggle"
                  onClick={() => setShowAllPrompts((v) => !v)}
                >
                  {showAllPrompts ? 'Show less' : `Show all (${filteredPrompts.length})`}
                </button>
              )}
            </>
          )}
        </>
      )}

      {tab === 'library' && (
        <>
          {error && <p className="error">{error}</p>}
          {!assets.length && !error && <p className="muted">Nothing here yet.</p>}
          <div className="thumbs">
            {assets.map((a) => (
              <Thumb
                key={a.id}
                asset={a}
                onClick={() => addElement((d) => imageElement(d, a), a.prompt ? titleFromPrompt(a.prompt) : '')}
                onSetBg={() => change((d) => ({ ...d, backgroundAssetId: a.id }))}
              />
            ))}
          </div>
        </>
      )}
    </aside>
  );
}
