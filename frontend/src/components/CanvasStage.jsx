import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { drawDesign, fitText } from '../editor/draw.js';
import { angleTo, hitTest, resize } from '../editor/geometry.js';
import { patchElement } from '../editor/history.js';
import EraserOverlay from './EraserOverlay.jsx';

export default function CanvasStage({
  design, images, selectedId, onSelect, dispatch,
  // Eraser overlay props (active when eraserEl is set)
  eraserEl, eraserImage, eraserSize, eraserHardness, onEraseDone, onEraserCancel,
}) {
  const areaRef = useRef(null);
  const canvasRef = useRef(null);
  const drag = useRef(null);
  const [area, setArea] = useState({ width: 0, height: 0 });
  const scale = Math.max(0.05, Math.min(
    (area.width  - 80)  / design.width,
    (area.height - 100) / design.height,
    1,
  ));
  const selected = design.elements.find((e) => e.id === selectedId);

  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width) setArea({ width, height });
    });
    observer.observe(areaRef.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const dpr = window.devicePixelRatio || 1;
    const filterScale = scale * dpr;
    canvas.width  = Math.round(design.width  * filterScale);
    canvas.height = Math.round(design.height * filterScale);
    const ctx = canvas.getContext('2d');
    ctx.scale(filterScale, filterScale);
    drawDesign(ctx, design, images, filterScale);
  }, [design, images, scale]);

  const toDesign = (e) => {
    const rect = canvasRef.current.getBoundingClientRect();
    return { x: (e.clientX - rect.left) / scale, y: (e.clientY - rect.top) / scale };
  };

  // Suppress normal pointer handling when the eraser overlay is active.
  const eraserActive = Boolean(eraserEl);

  function onPointerDown(e) {
    if (eraserActive || e.button !== 0) return;
    const p = toDesign(e);
    const handle = e.target.dataset.handle;
    const el = handle ? selected : hitTest(design.elements, p);
    if (handle && (!el || el.locked || el.hidden)) return;
    onSelect(el?.id ?? null);
    if (!el || el.locked || el.hidden) return;
    document.activeElement?.blur();
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { handle: handle || 'move', el, start: p };
  }

  function onPointerMove(e) {
    if (eraserActive || !drag.current) return;
    const { handle, el, start } = drag.current;
    const p = toDesign(e);
    if (handle === 'move' && Math.hypot(p.x - start.x, p.y - start.y) * scale < 2 && !drag.current.moved) return;
    drag.current.moved = true;
    let next;
    if (handle === 'move') next = { ...el, x: el.x + p.x - start.x, y: el.y + p.y - start.y };
    else if (handle === 'rotate') next = { ...el, rotation: angleTo(el, p, e.shiftKey) };
    else {
      const [sx, sy] = handle.split(',').map(Number);
      next = resize(el, sx, sy, p, el.type === 'image' && !e.shiftKey, fitText);
    }
    dispatch({ type: 'preview', update: patchElement(el.id, () => next) });
  }

  function onPointerUp() {
    if (eraserActive) return;
    if (drag.current?.moved) dispatch({ type: 'commit' });
    drag.current = null;
  }

  return (
    <div className="stage-area" ref={areaRef} onPointerDown={(e) => e.target === areaRef.current && onSelect(null)}>
      <div
        className="stage"
        data-testid="stage"
        style={{ width: design.width * scale, height: design.height * scale }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <canvas ref={canvasRef} />

        {/* Eraser overlay */}
        {eraserActive && eraserImage && (
          <EraserOverlay
            el={eraserEl}
            image={eraserImage}
            scale={scale}
            size={eraserSize}
            hardness={eraserHardness}
            onCommit={onEraseDone}
            onCancel={onEraserCancel}
          />
        )}

        {/* Selection handles (hidden while erasing) */}
        {!eraserActive && selected && !selected.hidden && (
          <div
            className={`selection ${selected.locked ? 'locked' : ''}`}
            data-testid="selection"
            style={{
              left:      (selected.x - selected.width  / 2) * scale,
              top:       (selected.y - selected.height / 2) * scale,
              width:     selected.width  * scale,
              height:    selected.height * scale,
              transform: `rotate(${selected.rotation}deg)`,
            }}
          >
            {!selected.locked && ['-1,-1', '1,-1', '-1,1', '1,1'].map((h) => {
              const [sx, sy] = h.split(',').map(Number);
              return (
                <i
                  key={h}
                  data-handle={h}
                  className="handle"
                  style={{ left: sx < 0 ? '0%' : '100%', top: sy < 0 ? '0%' : '100%' }}
                />
              );
            })}
            {!selected.locked && (
              <i data-handle="rotate" className="handle rotate" title="Rotate (Shift snaps)" />
            )}
          </div>
        )}
      </div>
      <small className="hint">
        {design.width} × {design.height} px · {Math.round(scale * 100)}%
        {eraserActive
          ? ' · Eraser on (Esc to exit)'
          : ' · Del remove · Ctrl+Z undo · Arrows nudge'}
      </small>
    </div>
  );
}
