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

export function imageFilterCss(el, blurScale = 1) {
  const brightness = el.brightness ?? 100;
  const contrast = el.contrast ?? 100;
  const saturation = el.saturation ?? 100;
  const blur = el.blur ?? 0;
  const grayscale = el.grayscale ?? 0;
  const parts = [];
  if (brightness !== 100) parts.push(`brightness(${brightness}%)`);
  if (contrast !== 100) parts.push(`contrast(${contrast}%)`);
  if (saturation !== 100) parts.push(`saturate(${saturation}%)`);
  if (grayscale !== 0) parts.push(`grayscale(${grayscale}%)`);
  if (blur > 0) parts.push(`blur(${(blur * blurScale).toFixed(2)}px)`);
  return parts.length ? parts.join(' ') : 'none';
}

export function parseLinearGradient(bg) {
  if (typeof bg !== 'string') return null;
  const match = bg.trim().match(/^linear-gradient\(\s*(-?\d+(?:\.\d+)?)deg\s*,\s*(#[0-9a-fA-F]{3,8})\s*,\s*(#[0-9a-fA-F]{3,8})\s*\)$/);
  if (!match) return null;
  return { angle: Number(match[1]), from: match[2], to: match[3] };
}

function drawBackground(ctx, design, images) {
  const { width, height, background } = design;
  if (background && background !== 'transparent') {
    const grad = parseLinearGradient(background);
    if (grad) {
      const rad = ((grad.angle - 90) * Math.PI) / 180;
      const dx = Math.cos(rad);
      const dy = Math.sin(rad);
      const len = Math.abs(width * dx) / 2 + Math.abs(height * dy) / 2;
      const cx = width / 2;
      const cy = height / 2;
      const g = ctx.createLinearGradient(cx - dx * len, cy - dy * len, cx + dx * len, cy + dy * len);
      g.addColorStop(0, grad.from);
      g.addColorStop(1, grad.to);
      ctx.fillStyle = g;
    } else {
      ctx.fillStyle = background;
    }
    ctx.fillRect(0, 0, width, height);
  }
  if (design.backgroundAssetId) {
    const bgImg = images.get(design.backgroundAssetId);
    if (bgImg) {
      const imgRatio = bgImg.width / bgImg.height;
      const canvasRatio = width / height;
      let dw = width;
      let dh = height;
      let dx = 0;
      let dy = 0;
      if (imgRatio > canvasRatio) {
        dw = height * imgRatio;
        dx = (width - dw) / 2;
      } else {
        dh = width / imgRatio;
        dy = (height - dh) / 2;
      }
      ctx.drawImage(bgImg, dx, dy, dw, dh);
    }
  }
}

export function getCropBox(el, w, h) {
  const l = (w * (el.cropLeft ?? 0)) / 100;
  const t = (h * (el.cropTop ?? 0)) / 100;
  const r = (w * (el.cropRight ?? 0)) / 100;
  const b = (h * (el.cropBottom ?? 0)) / 100;
  const x = -w / 2 + l;
  const y = -h / 2 + t;
  const iw = Math.max(1, w - l - r);
  const ih = Math.max(1, h - t - b);
  const hasInset = l > 0 || t > 0 || r > 0 || b > 0;
  return { x, y, iw, ih, hasInset };
}

function applyImageCrop(ctx, el, w, h) {
  const shape = el.cropShape || 'none';
  const { x, y, iw, ih, hasInset } = getCropBox(el, w, h);
  if (shape === 'none' && !hasInset) return;
  ctx.beginPath();
  if (shape === 'circle') {
    const radius = Math.min(iw, ih) / 2;
    ctx.arc(x + iw / 2, y + ih / 2, radius, 0, Math.PI * 2);
  } else if (shape === 'rounded') {
    const radius = Math.min(iw, ih) * ((el.cropRadius ?? 12) / 100);
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(x, y, iw, ih, radius);
    } else {
      ctx.rect(x, y, iw, ih);
    }
  } else {
    ctx.rect(x, y, iw, ih);
  }
  ctx.closePath();
  ctx.clip();
}

export function drawDesign(ctx, design, images, filterScale = 1) {
  drawBackground(ctx, design, images);
  for (const el of design.elements) {
    if (el.hidden) continue;
    const { width: w, height: h } = el;
    ctx.save();
    ctx.translate(el.x, el.y);
    ctx.rotate((el.rotation * Math.PI) / 180);
    ctx.globalAlpha = el.opacity;
    if (el.type === 'image') {
      const image = images.get(el.assetId);
      applyImageCrop(ctx, el, w, h);
      if (image) {
        const filter = imageFilterCss(el, filterScale);
        if (filter !== 'none') ctx.filter = filter;
        ctx.drawImage(image, -w / 2, -h / 2, w, h);
      } else {
        ctx.fillStyle = '#ddd';
        ctx.fillRect(-w / 2, -h / 2, w, h);
      }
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

export function renderToBlob(design, images, { type = 'image/png', scale = 1, quality = 0.92 } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(design.width * scale);
  canvas.height = Math.round(design.height * scale);
  const ctx = canvas.getContext('2d');
  if (type === 'image/jpeg') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height); }
  ctx.scale(scale, scale);
  drawDesign(ctx, design, images, scale);
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Export failed'))), type, quality)
  );
}

const escXml = (s) => String(s)
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

export function renderToSvgBlob(design, dataUrls) {
  const { width, height, background, backgroundAssetId } = design;
  const defs = [];
  const body = [];

  if (background && background !== 'transparent') {
    const grad = parseLinearGradient(background);
    if (grad) {
      const rad = ((grad.angle - 90) * Math.PI) / 180;
      const dx = Math.cos(rad);
      const dy = Math.sin(rad);
      const x1 = (50 - dx * 50).toFixed(2);
      const y1 = (50 - dy * 50).toFixed(2);
      const x2 = (50 + dx * 50).toFixed(2);
      const y2 = (50 + dy * 50).toFixed(2);
      defs.push(
        `<linearGradient id="bg-grad" x1="${x1}%" y1="${y1}%" x2="${x2}%" y2="${y2}%">` +
        `<stop offset="0%" stop-color="${escXml(grad.from)}" />` +
        `<stop offset="100%" stop-color="${escXml(grad.to)}" /></linearGradient>`,
      );
      body.push(`<rect width="${width}" height="${height}" fill="url(#bg-grad)" />`);
    } else {
      body.push(`<rect width="${width}" height="${height}" fill="${escXml(background)}" />`);
    }
  }
  if (backgroundAssetId && dataUrls.has(backgroundAssetId)) {
    body.push(
      `<image href="${dataUrls.get(backgroundAssetId)}" x="0" y="0" width="${width}" height="${height}" preserveAspectRatio="xMidYMid slice" />`,
    );
  }

  design.elements.forEach((el, i) => {
    if (el.hidden) return;
    const { width: w, height: h } = el;
    const transform = `translate(${el.x} ${el.y}) rotate(${el.rotation || 0})`;
    const opacity = el.opacity ?? 1;
    if (el.type === 'image') {
      const href = dataUrls.get(el.assetId);
      if (!href) return;
      const filter = imageFilterCss(el, 1);
      const { x, y, iw, ih, hasInset } = getCropBox(el, w, h);
      const shape = el.cropShape || 'none';
      let clipAttr = '';
      if (shape !== 'none' || hasInset) {
        const cid = `clip-${i}`;
        let clipShape;
        if (shape === 'circle') {
          const r = Math.min(iw, ih) / 2;
          clipShape = `<circle cx="${x + iw / 2}" cy="${y + ih / 2}" r="${r}" />`;
        } else if (shape === 'rounded') {
          const r = Math.min(iw, ih) * ((el.cropRadius ?? 12) / 100);
          clipShape = `<rect x="${x}" y="${y}" width="${iw}" height="${ih}" rx="${r}" ry="${r}" />`;
        } else {
          clipShape = `<rect x="${x}" y="${y}" width="${iw}" height="${ih}" />`;
        }
        defs.push(`<clipPath id="${cid}">${clipShape}</clipPath>`);
        clipAttr = ` clip-path="url(#${cid})"`;
      }
      const filterStyle = filter !== 'none' ? ` style="filter:${escXml(filter)}"` : '';
      body.push(
        `<g transform="${transform}" opacity="${opacity}"${clipAttr}${filterStyle}>` +
        `<image href="${href}" x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" preserveAspectRatio="none" /></g>`,
      );
    } else if (el.type === 'shape') {
      const fill = escXml(el.fill);
      let node;
      if (el.shape === 'ellipse') {
        node = `<ellipse cx="0" cy="0" rx="${w / 2}" ry="${h / 2}" fill="${fill}" />`;
      } else if (el.shape === 'triangle') {
        node = `<polygon points="0,${-h / 2} ${w / 2},${h / 2} ${-w / 2},${h / 2}" fill="${fill}" />`;
      } else if (el.shape === 'star') {
        const pts = Array.from({ length: 10 }, (_, k) => {
          const r = k % 2 ? 0.22 : 0.5;
          const a = (k * Math.PI) / 5 - Math.PI / 2;
          return `${(Math.cos(a) * r * w).toFixed(1)},${(Math.sin(a) * r * h).toFixed(1)}`;
        }).join(' ');
        node = `<polygon points="${pts}" fill="${fill}" />`;
      } else {
        node = `<rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" fill="${fill}" />`;
      }
      body.push(`<g transform="${transform}" opacity="${opacity}">${node}</g>`);
    } else {
      const anchor = el.align === 'left' ? 'start' : el.align === 'right' ? 'end' : 'middle';
      const tx = el.align === 'left' ? -w / 2 : el.align === 'right' ? w / 2 : 0;
      const step = el.fontSize * LINE_HEIGHT;
      const lines = wrapText(el).map((line, li) =>
        `<tspan x="${tx}" y="${(-h / 2 + step * (li + 0.5)).toFixed(1)}">${escXml(line)}</tspan>`
      ).join('');
      body.push(
        `<text transform="${transform}" opacity="${opacity}" fill="${escXml(el.color)}" ` +
        `font-family="${escXml(el.fontFamily)}" font-size="${el.fontSize}" ` +
        `font-weight="${el.bold ? 'bold' : 'normal'}" font-style="${el.italic ? 'italic' : 'normal'}" ` +
        `text-anchor="${anchor}" dominant-baseline="central">${lines}</text>`,
      );
    }
  });

  const svg =
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">` +
    (defs.length ? `<defs>${defs.join('')}</defs>` : '') +
    body.join('') +
    `</svg>`;
  return new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
}
