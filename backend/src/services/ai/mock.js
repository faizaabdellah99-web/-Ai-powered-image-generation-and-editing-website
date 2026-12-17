// DEMO provider: no AI involved. It lets you exercise the whole app without API keys or cost.
import sharp from 'sharp';
import crypto from 'node:crypto';
import { HttpError } from '../../middleware/errors.js';

const escapeXml = (s) => s.replace(/[<>&'"]/g, (c) => `&#${c.charCodeAt(0)};`);

export async function generate({ prompt, aspectRatio }) {
  const [a, b] = aspectRatio.split(':').map(Number);
  const width = a >= b ? 1024 : Math.round((1024 * a) / b);
  const height = b >= a ? 1024 : Math.round((1024 * b) / a);
  const hue = crypto.createHash('sha1').update(prompt).digest().readUInt16BE(0) % 360;
  const r = Math.min(width, height) * 0.3;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
    <rect width="100%" height="100%" fill="hsl(${hue},45%,88%)"/>
    <circle cx="${width / 2}" cy="${height / 2}" r="${r}" fill="hsl(${(hue + 160) % 360},65%,45%)"/>
    <circle cx="${width / 2 + r * 0.3}" cy="${height / 2 - r * 0.3}" r="${r * 0.4}" fill="hsl(${(hue + 40) % 360},85%,60%)"/>
    <text x="50%" y="${height - 60}" font-family="sans-serif" font-size="34" text-anchor="middle" fill="#222">DEMO: ${escapeXml(prompt.slice(0, 40))}</text>
  </svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

// Flood-fills from the borders, erasing pixels close to the top-left colour. Only works on flat backdrops.
export async function removeBackground(buffer) {
  const { data, info } = await sharp(buffer).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width, height } = info;
  const bg = [data[0], data[1], data[2]];
  const seen = new Uint8Array(width * height);
  const stack = [];
  const visit = (p) => {
    if (seen[p]) return;
    seen[p] = 1;
    const i = p * 4;
    if (Math.abs(data[i] - bg[0]) + Math.abs(data[i + 1] - bg[1]) + Math.abs(data[i + 2] - bg[2]) < 40) {
      data[i + 3] = 0;
      stack.push(p);
    }
  };
  for (let x = 0; x < width; x++) { visit(x); visit((height - 1) * width + x); }
  for (let y = 0; y < height; y++) { visit(y * width); visit(y * width + width - 1); }
  while (stack.length) {
    const p = stack.pop();
    const x = p % width;
    if (x > 0) visit(p - 1);
    if (x < width - 1) visit(p + 1);
    if (p >= width) visit(p - width);
    if (p < width * (height - 1)) visit(p + width);
  }
  return sharp(data, { raw: { width, height, channels: 4 } }).png().toBuffer();
}

export async function upscale(buffer) {
  const { width, height } = await sharp(buffer).metadata();
  const factor = Math.min(2, 4096 / Math.max(width, height));
  if (factor <= 1) throw new HttpError(400, 'This image is already at the maximum resolution');
  return sharp(buffer)
    .resize(Math.round(width * factor), Math.round(height * factor), { kernel: 'lanczos3' })
    .png()
    .toBuffer();
}
