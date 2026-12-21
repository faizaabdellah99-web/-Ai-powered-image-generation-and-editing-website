import { useRef, useState } from 'react';
import { useAssetUrl } from '../assetCache.js';

export default function BeforeAfterModal({ compare, onClose }) {
  const beforeUrl = useAssetUrl(compare?.beforeAssetId);
  const afterUrl = useAssetUrl(compare?.afterAssetId);
  const [pos, setPos] = useState(50);
  const boxRef = useRef(null);
  const dragging = useRef(false);

  if (!compare) return null;

  const title = compare.operation === 'upscale' ? 'Upscale — Before / After' : 'Background Removal — Before / After';

  function updateFromPointer(clientX) {
    const rect = boxRef.current?.getBoundingClientRect();
    if (!rect || !rect.width) return;
    const pct = Math.min(100, Math.max(0, ((clientX - rect.left) / rect.width) * 100));
    setPos(pct);
  }

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label={title} onClick={onClose}>
      <div className="compare-modal" onClick={(e) => e.stopPropagation()}>
        <div className="section-head">
          <h3>{title}</h3>
          <button type="button" className="mini-btn" onClick={onClose}>Close</button>
        </div>

        <div
          ref={boxRef}
          className="compare-stage"
          onPointerDown={(e) => {
            dragging.current = true;
            e.currentTarget.setPointerCapture(e.pointerId);
            updateFromPointer(e.clientX);
          }}
          onPointerMove={(e) => {
            if (dragging.current) updateFromPointer(e.clientX);
          }}
          onPointerUp={() => { dragging.current = false; }}
          onPointerCancel={() => { dragging.current = false; }}
        >
          {afterUrl && <img src={afterUrl} alt="After" className="compare-img" draggable={false} />}
          {beforeUrl && (
            <img
              src={beforeUrl}
              alt="Before"
              className="compare-img compare-before"
              style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }}
              draggable={false}
            />
          )}
          <div className="compare-line" style={{ left: `${pos}%` }}>
            <span className="compare-knob" aria-hidden="true">↔</span>
          </div>
          <span className="compare-badge left">Before</span>
          <span className="compare-badge right">After</span>
        </div>

        <label className="slider-row">
          <span className="slider-label">
            <span>Drag to compare</span>
            <span className="slider-val">{Math.round(pos)}%</span>
          </span>
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={Math.round(pos)}
            aria-label="Before and after slider"
            onChange={(e) => setPos(Number(e.target.value))}
          />
        </label>
      </div>
    </div>
  );
}
