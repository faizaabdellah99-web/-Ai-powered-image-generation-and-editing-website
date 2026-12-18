// Image generation via Pollinations.ai (free, no API key needed).
// Background removal via Poof API (requires POOF_API_KEY in .env).
// Upscaling uses sharp local bicubic resize as a lightweight fallback.
import sharp from 'sharp';
import { config } from '../../config.js';
import { HttpError } from '../../middleware/errors.js';

// Map aspect ratios to concrete pixel dimensions (long side = 1024).
const DIMENSIONS = {
  '1:1':  { width: 1024, height: 1024 },
  '16:9': { width: 1024, height: 576  },
  '9:16': { width: 576,  height: 1024 },
  '2:3':  { width: 682,  height: 1024 },
  '3:2':  { width: 1024, height: 682  },
  '4:5':  { width: 819,  height: 1024 },
};

// ─── Text-to-image ────────────────────────────────────────────────────────────

export async function generate({ prompt, aspectRatio }) {
  const { width, height } = DIMENSIONS[aspectRatio] ?? DIMENSIONS['1:1'];
  const url =
    `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}` +
    `?width=${width}&height=${height}&nologo=true&nofeed=true`;

  // 25-second timeout — well under the Vite proxy / browser timeout so the
  // client always receives a clean JSON error rather than an ECONNRESET drop.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25_000);

  let res;
  try {
    res = await fetch(url, { signal: controller.signal });
  } catch (err) {
    clearTimeout(timer);
    const isTimeout = err.name === 'AbortError' || err.name === 'TimeoutError';
    console.error('Pollinations fetch error:', err.message);
    throw new HttpError(
      isTimeout ? 504 : 502,
      isTimeout
        ? 'Image generation timed out. Please try again. No credit was used.'
        : 'Could not reach the image generation service. No credit was used.',
    );
  }
  clearTimeout(timer);

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    console.error('Pollinations error', res.status, body);
    if (res.status === 429) {
      throw new HttpError(429, 'The image service is busy — please wait a moment and try again. No credit was used.');
    }
    if (res.status >= 500) {
      throw new HttpError(502, `The image service is temporarily unavailable (${res.status}). No credit was used.`);
    }
    throw new HttpError(502, `Image generation failed (${res.status}). No credit was used.`);
  }

  const contentType = res.headers.get('content-type') || '';
  if (!contentType.startsWith('image/')) {
    const preview = await res.text().catch(() => '');
    console.error('Pollinations unexpected content-type:', contentType, preview.slice(0, 120));
    throw new HttpError(502, 'Image generation returned an unexpected response. No credit was used.');
  }

  let buffer;
  try {
    buffer = Buffer.from(await res.arrayBuffer());
  } catch (err) {
    console.error('Pollinations body read error:', err.message);
    throw new HttpError(502, 'Failed to read the generated image. No credit was used.');
  }

  return buffer;
}

// ─── Background removal ───────────────────────────────────────────────────────

export async function removeBackground(buffer) {
  if (!config.poofApiKey) {
    throw new HttpError(501,
      'Background removal requires a POOF_API_KEY. Add it to your .env file and restart the server.'
    );
  }

  const form = new FormData();
  form.set('image_file', new Blob([buffer], { type: 'image/png' }), 'image.png');
  form.set('size', 'auto');

  let res;
  try {
    res = await fetch('https://api.poof.im/v1.0/removebg', {
      method: 'POST',
      headers: { 'X-Api-Key': config.poofApiKey },
      body: form,
      signal: AbortSignal.timeout(60_000),
    });
  } catch {
    throw new HttpError(502, 'Could not reach the background removal service. No credit was used.');
  }

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    console.error('Poof API error', res.status, body);
    let detail = '';
    try { detail = ' — ' + JSON.parse(body)?.errors?.[0]?.title; } catch { detail = ''; }
    throw new HttpError(502, `Background removal failed (${res.status})${detail}. No credit was used.`);
  }

  return Buffer.from(await res.arrayBuffer());
}

// ─── Upscaling ────────────────────────────────────────────────────────────────

export async function upscale(buffer) {
  const { width, height } = await sharp(buffer).metadata();
  if (Math.max(width, height) >= 4096) {
    throw new HttpError(400, 'This image is already at the maximum resolution (4096 px).');
  }
  // 2× bicubic upscale, capped at 4096 on the long side.
  const factor = Math.min(2, Math.floor(4096 / Math.max(width, height)));
  return sharp(buffer)
    .resize(width * factor, height * factor, { kernel: sharp.kernel.lanczos3 })
    .png()
    .toBuffer();
}
