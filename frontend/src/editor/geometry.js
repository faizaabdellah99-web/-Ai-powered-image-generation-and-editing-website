const rotate = (x, y, deg) => {
  const a = (deg * Math.PI) / 180;
  return { x: x * Math.cos(a) - y * Math.sin(a), y: x * Math.sin(a) + y * Math.cos(a) };
};

// Topmost visible, unlocked element under a point (design coordinates).
export function hitTest(elements, p) {
  return [...elements].reverse().find((el) => {
    if (el.hidden || el.locked) return false;
    const local = rotate(p.x - el.x, p.y - el.y, -el.rotation);
    return Math.abs(local.x) <= el.width / 2 && Math.abs(local.y) <= el.height / 2;
  });
}

// Drag a corner (sx, sy = ±1) while the opposite corner stays fixed, at any rotation.
export function resize(el, sx, sy, p, keepRatio, fit) {
  const offset = rotate((-sx * el.width) / 2, (-sy * el.height) / 2, el.rotation);
  const anchor = { x: el.x + offset.x, y: el.y + offset.y };
  const local = rotate(p.x - anchor.x, p.y - anchor.y, -el.rotation);
  let width = Math.max(20, local.x * sx);
  let height = Math.max(20, local.y * sy);
  if (keepRatio) {
    const s = Math.max(width / el.width, height / el.height);
    width = el.width * s;
    height = el.height * s;
  }
  const next = fit({ ...el, width, height }); // text recalculates its own height
  const center = rotate((sx * next.width) / 2, (sy * next.height) / 2, el.rotation);
  return { ...next, x: anchor.x + center.x, y: anchor.y + center.y };
}

export function angleTo(el, p, snap) {
  const deg = (Math.atan2(p.y - el.y, p.x - el.x) * 180) / Math.PI + 90;
  const step = snap ? 15 : 1;
  return ((Math.round(deg / step) * step) + 360) % 360;
}
