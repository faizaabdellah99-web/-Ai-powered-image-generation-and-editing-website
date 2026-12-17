// One renderer for both the on-screen preview and the export, so they always match.
const LINE_HEIGHT = 1.2;
const fontOf = (el) => `${el.italic ? 'italic ' : ''}${el.bold ? 'bold ' : ''}${el.fontSize}px "${el.fontFamily}"`;

let measureCtx;
function wrapText(el) {
  measureCtx ??= document.createElement('canvas').getContext('2d');
  measureCtx.font = fontOf(el);
  const fits = (s) => measureCtx.measureText(s).width <= el.width;
  const lines = [];
  for (const paragraph of el.text.split('\n')) {
    let line = '';
    for (const word of paragraph.split(' ')) {
      const candidate = line ? `${line} ${word}` : word;
      if (fits(candidate)) { line = candidate; continue; }
      if (line) lines.push(line);
      line = '';
      // Break words longer than the box.
      for (const char of word) {
        if (line && !fits(line + char)) { lines.push(line); line = ''; }
        line += char;
      }
    }
    lines.push(line);
  }
  return lines;
}

// Text boxes grow and shrink with their content.
export const fitText = (el) =>
  el.type === 'text' ? { ...el, height: wrapText(el).length * el.fontSize * LINE_HEIGHT } : el;

function shapePath(ctx, shape, w, h) {
  ctx.beginPath();
  if (shape === 'ellipse') ctx.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2);
  else if (shape === 'triangle') {
    ctx.moveTo(0, -h / 2); ctx.lineTo(w / 2, h / 2); ctx.lineTo(-w / 2, h / 2);
  } else if (shape === 'star') {
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? 0.22 : 0.5;
      const a = (i * Math.PI) / 5 - Math.PI / 2;
      ctx.lineTo(Math.cos(a) * r * w, Math.sin(a) * r * h);
    }
  } else ctx.rect(-w / 2, -h / 2, w, h);
  ctx.closePath();
}

export function drawDesign(ctx, design, images) {
  if (design.background !== 'transparent') {
    ctx.fillStyle = design.background;
    ctx.fillRect(0, 0, design.width, design.height);
  }
  for (const el of design.elements) {
    const { width: w, height: h } = el;
    ctx.save();
    ctx.translate(el.x, el.y);
    ctx.rotate((el.rotation * Math.PI) / 180);
    ctx.globalAlpha = el.opacity;
    if (el.type === 'image') {
      const image = images.get(el.assetId);
      if (image) ctx.drawImage(image, -w / 2, -h / 2, w, h);
      else { ctx.fillStyle = '#ddd'; ctx.fillRect(-w / 2, -h / 2, w, h); }
    } else if (el.type === 'shape') {
      shapePath(ctx, el.shape, w, h);
      ctx.fillStyle = el.fill;
      ctx.fill();
    } else {
      ctx.font = fontOf(el);
      ctx.fillStyle = el.color;
      ctx.textAlign = el.align;
      ctx.textBaseline = 'middle';
      const x = el.align === 'left' ? -w / 2 : el.align === 'right' ? w / 2 : 0;
      const step = el.fontSize * LINE_HEIGHT;
      wrapText(el).forEach((line, i) => ctx.fillText(line, x, -h / 2 + step * (i + 0.5)));
    }
    ctx.restore();
  }
}

export function renderToBlob(design, images, { type = 'image/png', scale = 1 } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(design.width * scale);
  canvas.height = Math.round(design.height * scale);
  const ctx = canvas.getContext('2d');
  if (type === 'image/jpeg') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height); }
  ctx.scale(scale, scale);
  drawDesign(ctx, design, images);
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Export failed'))), type, 0.92)
  );
}
