import { FONTS } from '../editor/elements.js';

export default function PropertiesPanel({ element: el, update, layer, remove, editImage, busy, credits }) {
  if (!el) return <aside className="panel right"><p className="muted">Select an element to edit it.</p></aside>;
  const number = (label, key, props = {}) => (
    <label>{label}
      <input type="number" value={Math.round(el[key])} {...props}
        onChange={(e) => {
          const v = Number(e.target.value);
          if (e.target.value !== '' && Number.isFinite(v) && v >= (props.min ?? -Infinity)) update({ [key]: v });
        }} />
    </label>
  );

  return (
    <aside className="panel right">
      <h3>{el.type}</h3>
      {el.type === 'text' && (
        <>
          <textarea rows={3} aria-label="Text content" value={el.text} onChange={(e) => update({ text: e.target.value })} />
          <label>Font
            <select value={el.fontFamily} onChange={(e) => update({ fontFamily: e.target.value })}>
              {FONTS.map((f) => <option key={f}>{f}</option>)}
            </select>
          </label>
          {number('Font size', 'fontSize', { min: 8, max: 600 })}
          <label>Color<input type="color" value={el.color} onChange={(e) => update({ color: e.target.value })} /></label>
          <div className="row">
            <button aria-pressed={el.bold} onClick={() => update({ bold: !el.bold })}><b>B</b></button>
            <button aria-pressed={el.italic} onClick={() => update({ italic: !el.italic })}><i>I</i></button>
            {['left', 'center', 'right'].map((a) => (
              <button key={a} aria-pressed={el.align === a} onClick={() => update({ align: a })}>{a}</button>
            ))}
          </div>
        </>
      )}
      {el.type === 'shape' && (
        <label>Fill<input type="color" value={el.fill} onChange={(e) => update({ fill: e.target.value })} /></label>
      )}
      {el.type === 'image' && (
        <>
          <button
            disabled={Boolean(busy) || credits < 1}
            onClick={() => editImage('removeBackground')}
            title="Removes the background from this image (1 credit)"
          >
            Remove background (1 credit)
          </button>
          <button
            disabled={Boolean(busy) || credits < 1}
            onClick={() => editImage('upscale')}
            title="Doubles the resolution of this image (1 credit)"
          >
            Upscale (1 credit)
          </button>
        </>
      )}

      <div className="grid">
        {number('X', 'x')}
        {number('Y', 'y')}
        {number('Width', 'width', { min: 20 })}
        {el.type !== 'text' && number('Height', 'height', { min: 20 })}
        {number('Rotation', 'rotation')}
      </div>
      <label>Opacity
        <input type="range" min={0.05} max={1} step={0.05} value={el.opacity}
          onChange={(e) => update({ opacity: Number(e.target.value) })} />
      </label>

      <h3>Layer</h3>
      <div className="row">
        <button onClick={() => layer(1)}>Bring forward</button>
        <button onClick={() => layer(-1)}>Send backward</button>
      </div>
      <button className="danger" onClick={remove}>Delete element</button>
    </aside>
  );
}
