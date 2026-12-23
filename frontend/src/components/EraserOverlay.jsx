// Transparent canvas layered over the stage to preview eraser strokes.
// Commits brush circles in the image's natural pixel coordinates on pointer-up.
import { useEffect, useRef } from 'react';

function unrotate(px, py, cx, cy, deg) {
  if (!deg) return { x: px, y: py };
  const a = (-deg * Math.PI) / 180;
  const dx = px - cx;
  const dy = py - cy;
  return {
    x: cx + dx * Math.cos(a) - dy * Math.sin(a),
    y: cy + dx * Math.sin(a) + dy * Math.cos(a),
  };
}

function designToImagePixel(dx, dy, el, imageNW, imageNH) {
  const ur = unrotate(dx, dy, el.x, el.y, el.rotation);
  const relX = ur.x - (el.x - el.width / 2);
  const relY = ur.y - (el.y - el.height / 2);
  return {
    x: (relX / el.width) * imageNW,
    y: (relY / el.height) * imageNH,
  };
}

export default function EraserOverlay({
  el,
  image,
  scale,
  size,
  hardness,
  onCommit,
  onCancel,
}) {
  const overlayRef = useRef(null);
  const stroke = useRef([]);
  const painting = useRef(false);
  const lastDesign = useRef(null);

  // Match the full stage size so pointer capture works outside the image bounds.
  useEffect(() => {
    const canvas = overlayRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const stage = canvas.parentElement;
    if (!stage) return;
    const sw = stage.offsetWidth;
    const sh = stage.offsetHeight;
    canvas.width  = Math.round(sw * dpr);
    canvas.height = Math.round(sh * dpr);
    canvas.style.width  = sw + 'px';
    canvas.style.height = sh + 'px';
  }, [el, scale]);

  function getDesignPoint(e) {
    const rect = overlayRef.current.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left)  / scale,
      y: (e.clientY - rect.top)   / scale,
    };
  }

  function drawCursor(designX, designY) {
    const canvas = overlayRef.current;
    const ctx = canvas.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    const fScale = scale * dpr;

    ctx.save();
    ctx.scale(fScale, fScale);

    const r = size / 2;
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth   = 1.5 / scale;
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur  = 2 / scale;
    ctx.globalCompositeOperation = 'source-over';
    ctx.beginPath();
    ctx.arc(designX, designY, r, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.beginPath();
    ctx.arc(designX, designY, 1.5 / scale, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  function redrawOverlay(cursorX, cursorY) {
    const canvas = overlayRef.current;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    for (const { imgX, imgY, imgR } of stroke.current) {
      const designCX = el.x - el.width  / 2 + (imgX / image.naturalWidth)  * el.width;
      const designCY = el.y - el.height / 2 + (imgY / image.naturalHeight) * el.height;
      const designR = (imgR / image.naturalWidth) * el.width;
      paintCircleAtDesign(designCX, designCY, designR);
    }
    if (cursorX !== undefined) drawCursor(cursorX, cursorY);
  }

  function paintCircleAtDesign(designX, designY, r) {
    const canvas = overlayRef.current;
    const ctx = canvas.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    const fScale = scale * dpr;

    ctx.save();
    ctx.scale(fScale, fScale);
    ctx.translate(el.x, el.y);
    ctx.rotate((el.rotation * Math.PI) / 180);

    const ur = unrotate(designX, designY, el.x, el.y, el.rotation);
    const lx = ur.x - el.x;
    const ly = ur.y - el.y;

    const gradient = ctx.createRadialGradient(lx, ly, 0, lx, ly, r);
    gradient.addColorStop(hardness, 'rgba(0,0,0,1)');
    gradient.addColorStop(1,        'rgba(0,0,0,0)');

    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(lx, ly, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function onPointerDown(e) {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    painting.current = true;
    stroke.current = [];
    const dp = getDesignPoint(e);
    lastDesign.current = dp;
    addCircle(dp.x, dp.y);
    redrawOverlay(dp.x, dp.y);
  }

  function addCircle(dx, dy) {
    if (!image) return;
    const imgPt = designToImagePixel(dx, dy, el, image.naturalWidth, image.naturalHeight);
    // Brush radius in image natural pixels.
    const imgR = (size / 2 / el.width) * image.naturalWidth;
    stroke.current.push({ imgX: imgPt.x, imgY: imgPt.y, imgR });
  }

  function onPointerMove(e) {
    const dp = getDesignPoint(e);
    if (painting.current) {
      // Skip if pointer hasn't moved enough (avoid duplicate circles).
      const last = lastDesign.current;
      const minMove = size * 0.15; // move at least 15% of brush radius
      if (last && Math.hypot(dp.x - last.x, dp.y - last.y) < minMove) {
        // Still draw cursor update.
        const canvas = overlayRef.current;
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        // Redraw accumulated strokes.
        for (const { imgX, imgY, imgR } of stroke.current) {
          const designCX = el.x - el.width  / 2 + (imgX / image.naturalWidth)  * el.width;
          const designCY = el.y - el.height / 2 + (imgY / image.naturalHeight) * el.height;
          const designR  = (imgR / image.naturalWidth) * el.width;
          paintCircleAtDesign(designCX, designCY, designR);
        }
        drawCursor(dp.x, dp.y);
        return;
      }
      lastDesign.current = dp;
      addCircle(dp.x, dp.y);
      redrawOverlay(dp.x, dp.y);
    } else {
      // Just cursor ring, no painting.
      const canvas = overlayRef.current;
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      drawCursor(dp.x, dp.y);
    }
  }

  function onPointerUp(e) {
    if (!painting.current) return;
    painting.current = false;
    e.currentTarget.releasePointerCapture(e.pointerId);
    const circles = stroke.current.filter(({ imgR }) => imgR > 0);
    stroke.current = [];
    // Clear preview so the updated canvas image shows through cleanly.
    const canvas = overlayRef.current;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (circles.length > 0) onCommit(circles);
  }

  function onPointerLeave() {
    if (painting.current) return;
    const canvas = overlayRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
  }

  function onKeyDown(e) {
    if (e.key === 'Escape') {
      painting.current = false;
      stroke.current = [];
      const canvas = overlayRef.current;
      if (canvas) canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
      onCancel();
    }
  }

  function onContextMenu(e) { e.preventDefault(); }

  useEffect(() => {
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  return (
    <canvas
      ref={overlayRef}
      className="eraser-overlay"
      style={{ cursor: 'none' }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onPointerLeave={onPointerLeave}
      onContextMenu={onContextMenu}
    />
  );
}
