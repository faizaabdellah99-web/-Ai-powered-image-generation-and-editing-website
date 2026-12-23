import { DEFAULT_CROP, DEFAULT_FILTERS, FONTS } from '../editor/elements.js';
import LayersPanel from './LayersPanel.jsx';

const FILTER_CONTROLS = [
  { key: 'brightness', label: 'Brightness', min: 0, max: 200, unit: '%', fallback: 100 },
  { key: 'contrast',   label: 'Contrast',   min: 0, max: 200, unit: '%', fallback: 100 },
  { key: 'saturation', label: 'Saturation', min: 0, max: 200, unit: '%', fallback: 100 },
  { key: 'blur',       label: 'Blur',       min: 0, max: 20,  unit: 'px', fallback: 0, step: 0.5 },
  { key: 'grayscale',  label: 'Grayscale',  min: 0, max: 100, unit: '%', fallback: 0 },
];

const CROP_SIDES = [
  { key: 'cropTop',    label: 'Top' },
  { key: 'cropBottom', label: 'Bottom' },
  { key: 'cropLeft',   label: 'Left' },
  { key: 'cropRight',  label: 'Right' },
];

function AlignIcon({ align }) {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
      {align === 'left' && (<><line x1="2" y1="3" x2="14" y2="3" /><line x1="2" y1="7" x2="10" y2="7" /><line x1="2" y1="11" x2="13" y2="11" /></>)}
      {align === 'center' && (<><line x1="2" y1="3" x2="14" y2="3" /><line x1="4" y1="7" x2="12" y2="7" /><line x1="3" y1="11" x2="13" y2="11" /></>)}
      {align === 'right' && (<><line x1="2" y1="3" x2="14" y2="3" /><line x1="6" y1="7" x2="14" y2="7" /><line x1="3" y1="11" x2="14" y2="11" /></>)}
    </svg>
  );
}

export default function PropertiesPanel({
  elements,
  selectedId,
  onSelect,
  element: el,
  update,
  toggleLayer,
  layer,
  reorderLayer,
  remove,
  editImage,
  setAsBackground,
  canCompare,
  onCompare,
  busy,
  credits,
  eraserActive,
  eraserSize,
  eraserHardness,
  onEraserToggle,
  onEraserSize,
  onEraserHardness,
}) {
  const locked = Boolean(el?.locked);

  const number = (label, key, props = {}) => (
    <label>
      <span>{label}</span>
      <input
        type="number"
        value={Math.round(el[key])}
        disabled={locked}
        {...props}
        onChange={(e) => {
          const v = Number(e.target.value);
          if (e.target.value !== '' && Number.isFinite(v) && v >= (props.min ?? -Infinity)) {
            update({ [key]: v });
          }
        }}
      />
    </label>
  );

  const hasFilterChanges = el?.type === 'image' && FILTER_CONTROLS.some(
    (c) => (el[c.key] ?? c.fallback) !== c.fallback,
  );
  const cropShape = el?.cropShape || 'none';
  const hasCropChanges = el?.type === 'image' && (
    cropShape !== 'none' || CROP_SIDES.some((s) => (el[s.key] ?? 0) !== 0)
  );

  return (
    <aside className="panel right">
      {!el ? (
        <p className="muted small-note">Select an element to edit its properties.</p>
      ) : (
        <>
          <div className="section-head">
            <h3>{el.type}</h3>
            <div className="row compact">
              <button
                type="button"
                className="mini-btn"
                aria-pressed={locked}
                onClick={() => toggleLayer(el.id, { locked: !locked })}
                title={locked ? 'Unlock element' : 'Lock element'}
              >
                {locked ? 'Unlock' : 'Lock'}
              </button>
              <button
                type="button"
                className="mini-btn"
                aria-pressed={Boolean(el.hidden)}
                onClick={() => toggleLayer(el.id, { hidden: !el.hidden })}
                title={el.hidden ? 'Show element' : 'Hide element'}
              >
                {el.hidden ? 'Show' : 'Hide'}
              </button>
            </div>
          </div>

          {locked && <p className="lock-banner">Layer is locked. Unlock to edit.</p>}

          {el.type === 'text' && (
            <section className="prop-group" aria-label="Text formatting">
              <h4>Text formatting</h4>
              <textarea
                rows={3}
                aria-label="Text content"
                value={el.text}
                disabled={locked}
                onChange={(e) => update({ text: e.target.value })}
              />
              <label>
                <span>Font family</span>
                <select
                  value={el.fontFamily}
                  disabled={locked}
                  style={{ fontFamily: el.fontFamily }}
                  onChange={(e) => update({ fontFamily: e.target.value })}
                >
                  {FONTS.map((f) => (
                    <option key={f} value={f} style={{ fontFamily: f }}>{f}</option>
                  ))}
                </select>
              </label>
              <div className="grid">
                {number('Font size', 'fontSize', { min: 8, max: 600 })}
                <label>
                  <span>Color</span>
                  <div className="color-field">
                    <input
                      type="color"
                      aria-label="Text color"
                      value={el.color}
                      disabled={locked}
                      onChange={(e) => update({ color: e.target.value })}
                    />
                    <span className="hex-code">{el.color}</span>
                  </div>
                </label>
              </div>
              <input
                type="range"
                aria-label="Font size slider"
                min={8}
                max={240}
                step={1}
                disabled={locked}
                value={Math.min(240, Math.max(8, Math.round(el.fontSize)))}
                onChange={(e) => update({ fontSize: Number(e.target.value) })}
              />
              <div className="format-bar">
                <div className="btn-group" role="group" aria-label="Text style">
                  <button
                    type="button"
                    aria-pressed={el.bold}
                    aria-label="Bold"
                    title="Bold"
                    disabled={locked}
                    onClick={() => update({ bold: !el.bold })}
                  >
                    <b>B</b>
                  </button>
                  <button
                    type="button"
                    aria-pressed={el.italic}
                    aria-label="Italic"
                    title="Italic"
                    disabled={locked}
                    onClick={() => update({ italic: !el.italic })}
                  >
                    <i>I</i>
                  </button>
                </div>
                <div className="btn-group" role="group" aria-label="Text alignment">
                  {['left', 'center', 'right'].map((a) => (
                    <button
                      key={a}
                      type="button"
                      aria-pressed={el.align === a}
                      aria-label={`Align ${a}`}
                      title={`Align ${a}`}
                      disabled={locked}
                      onClick={() => update({ align: a })}
                    >
                      <AlignIcon align={a} />
                    </button>
                  ))}
                </div>
              </div>
            </section>
          )}

          {el.type === 'shape' && (
            <section className="prop-group">
              <label>
                <span>Fill color</span>
                <div className="color-field">
                  <input
                    type="color"
                    aria-label="Fill color"
                    value={el.fill}
                    disabled={locked}
                    onChange={(e) => update({ fill: e.target.value })}
                  />
                  <span className="hex-code">{el.fill}</span>
                </div>
              </label>
            </section>
          )}

          {el.type === 'image' && (
            <>
              <section className="prop-group" aria-label="AI image tools">
                <button
                  type="button"
                  disabled={locked || Boolean(busy) || credits < 1}
                  onClick={() => editImage('removeBackground')}
                  title="Cut out the background (1 credit)"
                >
                  Remove background (1 credit)
                </button>
                <button
                  type="button"
                  disabled={locked || Boolean(busy) || credits < 1}
                  onClick={() => editImage('upscale')}
                  title="Double the resolution (1 credit)"
                >
                  Upscale (1 credit)
                </button>
                <div className="row compact">
                  <button
                    type="button"
                    className="mini-btn flex-1"
                    onClick={() => setAsBackground(el.assetId)}
                    title="Place this image behind the entire design"
                  >
                    Set as BG
                  </button>
                  {canCompare && (
                    <button
                      type="button"
                      className="mini-btn flex-1"
                      onClick={onCompare}
                      title="Compare before and after"
                    >
                      Before / After
                    </button>
                  )}
                </div>
                {credits < 1 && (
                  <p className="error small-note">No credits left. Grab &ldquo;+10 demo credits&rdquo; above.</p>
                )}
              </section>

              {/* Free eraser tool */}
              <section className="prop-group eraser-section" aria-label="Eraser tool">
                <div className="section-head">
                  <h4>Eraser (Free)</h4>
                  <button
                    type="button"
                    className={`mini-btn${eraserActive ? ' eraser-active' : ''}`}
                    disabled={locked || Boolean(busy)}
                    onClick={onEraserToggle}
                    title={eraserActive ? 'Exit eraser (Esc)' : 'Paint over the image to erase pixels'}
                  >
                    {eraserActive ? 'Exit eraser' : 'Erase'}
                  </button>
                </div>
                {eraserActive && (
                  <p className="info-note small-note">
                    Brush over what you want gone. Ctrl+Z undoes the last stroke.
                  </p>
                )}
                <label className="slider-row">
                  <span className="slider-label">
                    <span>Size</span>
                    <span className="slider-val">{eraserSize}px</span>
                  </span>
                  <input
                    type="range"
                    min={5}
                    max={300}
                    step={5}
                    value={eraserSize}
                    onChange={(e) => onEraserSize(Number(e.target.value))}
                  />
                </label>
                <label className="slider-row">
                  <span className="slider-label">
                    <span>Hardness</span>
                    <span className="slider-val">{Math.round(eraserHardness * 100)}%</span>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={eraserHardness}
                    onChange={(e) => onEraserHardness(Number(e.target.value))}
                  />
                </label>
              </section>

              <section className="prop-group" aria-label="Crop and mask">
                <div className="section-head">
                  <h4>Crop &amp; Mask (Free)</h4>
                  <button
                    type="button"
                    className="link mini-link"
                    disabled={locked || !hasCropChanges}
                    onClick={() => update({ ...DEFAULT_CROP })}
                  >
                    Reset
                  </button>
                </div>
                <div className="btn-group full" role="group" aria-label="Mask shape">
                  {[['none', 'Rect'], ['circle', 'Circle'], ['rounded', 'Rounded']].map(([shape, label]) => (
                    <button
                      key={shape}
                      type="button"
                      disabled={locked}
                      aria-pressed={cropShape === shape}
                      onClick={() => update({ cropShape: shape })}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {cropShape === 'rounded' && (
                  <label className="slider-row">
                    <span className="slider-label">
                      <span>Corner radius</span>
                      <span className="slider-val">{el.cropRadius ?? 12}%</span>
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={50}
                      step={1}
                      disabled={locked}
                      value={el.cropRadius ?? 12}
                      onChange={(e) => update({ cropRadius: Number(e.target.value) })}
                    />
                  </label>
                )}
                <div className="grid">
                  {CROP_SIDES.map((s) => {
                    const value = el[s.key] ?? 0;
                    return (
                      <label key={s.key} className="slider-row">
                        <span className="slider-label">
                          <span>{s.label}</span>
                          <span className="slider-val">{value}%</span>
                        </span>
                        <input
                          type="range"
                          aria-label={`Crop ${s.label}`}
                          min={0}
                          max={45}
                          step={1}
                          disabled={locked}
                          value={value}
                          onChange={(e) => update({ [s.key]: Number(e.target.value) })}
                        />
                      </label>
                    );
                  })}
                </div>
              </section>

              <section className="prop-group" aria-label="Image adjustments">
                <div className="section-head">
                  <h4>Adjustments (Free)</h4>
                  <button
                    type="button"
                    className="link mini-link"
                    disabled={locked || !hasFilterChanges}
                    onClick={() => update({ ...DEFAULT_FILTERS })}
                  >
                    Reset
                  </button>
                </div>
                {FILTER_CONTROLS.map((c) => {
                  const value = el[c.key] ?? c.fallback;
                  return (
                    <label key={c.key} className="slider-row">
                      <span className="slider-label">
                        <span>{c.label}</span>
                        <span className="slider-val">{value}{c.unit}</span>
                      </span>
                      <input
                        type="range"
                        aria-label={c.label}
                        min={c.min}
                        max={c.max}
                        step={c.step ?? 1}
                        disabled={locked}
                        value={value}
                        onChange={(e) => update({ [c.key]: Number(e.target.value) })}
                      />
                    </label>
                  );
                })}
              </section>
            </>
          )}

          <section className="prop-group" aria-label="Position and size">
            <h4>Position &amp; Size</h4>
            <div className="grid">
              {number('X', 'x')}
              {number('Y', 'y')}
              {number('Width', 'width', { min: 20 })}
              {el.type !== 'text' && number('Height', 'height', { min: 20 })}
              {number('Rotation', 'rotation')}
            </div>
            <label className="slider-row">
              <span className="slider-label">
                <span>Opacity</span>
                <span className="slider-val">{Math.round(el.opacity * 100)}%</span>
              </span>
              <input
                type="range"
                min={0.05}
                max={1}
                step={0.05}
                disabled={locked}
                value={el.opacity}
                onChange={(e) => update({ opacity: Number(e.target.value) })}
              />
            </label>
          </section>

          <button type="button" className="danger" disabled={locked} onClick={remove}>
            Delete element
          </button>
        </>
      )}

      <hr className="divider" />

      <LayersPanel
        elements={elements}
        selectedId={selectedId}
        onSelect={onSelect}
        onReorder={reorderLayer}
        onMove={layer}
        onToggle={toggleLayer}
      />
    </aside>
  );
}
