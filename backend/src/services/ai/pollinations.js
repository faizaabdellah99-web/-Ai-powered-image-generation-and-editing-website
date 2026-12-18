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
// Provider priority:
//   1. Poof (poof.bg) — if POOF_API_KEY is set
//   2. Local rembg sidecar — if REMBG_URL is set (e.g. http://localhost:7000)
//   3. Clear 501 explaining what to configure — no silent fallback, no credit charge

export async function removeBackground(buffer) {
  if (config.poofApiKey) return removeBackgroundPoof(buffer);
  if (config.rembgUrl)   return removeBackgroundRembg(buffer);
  throw new HttpError(
    501,
    'Background removal is not configured. ' +
    'Add POOF_API_KEY (get one at https://poof.bg) ' +
    'or set REMBG_URL to a running rembg sidecar (see .env.example). ' +
    'No credit was used.',
  );
}

async function removeBackgroundPoof(buffer) {
  // Poof REST API — POST multipart/form-data to /v1/image/background/remove
  // Docs: https://poof.bg/docs  Auth: X-API-Key header
  const form = new FormData();
  form.set('image', new Blob([buffer], { type: 'image/png' }), 'image.png');
  form.set('format', 'png');   // transparent PNG output

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 55_000);

  let res;
  try {
    res = await fetch('https://api.poof.bg/v1/image/background/remove', {
      method: 'POST',
      headers: { 'X-API-Key': config.poofApiKey },
      body: form,
      signal: controller.signal,
    });
  } catch (err) {
    clearTimeout(timer);
    const isTimeout = err.name === 'AbortError' || err.name === 'TimeoutError';
    console.error('Poof fetch error:', err.message);
    throw new HttpError(
      isTimeout ? 504 : 502,
      isTimeout
        ? 'Background removal timed out. Please try again. No credit was used.'
        : 'Could not reach the background removal service. No credit was used.',
    );
  }
  clearTimeout(timer);

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    console.error('Poof error', res.status, body);
    if (res.status === 401) throw new HttpError(502, 'Poof API key is invalid. Check POOF_API_KEY in .env. No credit was used.');
    if (res.status === 402) throw new HttpError(502, 'Your Poof account has no credits. Top up at https://poof.bg. No credit was used.');
    if (res.status === 429) throw new HttpError(429, 'Background removal service is busy — please wait and try again. No credit was used.');
    if (res.status >= 500) throw new HttpError(502, `Background removal service error (${res.status}). No credit was used.`);
    let detail = '';
    try { detail = ' — ' + JSON.parse(body)?.message; } catch { /* ignore */ }
    throw new HttpError(502, `Background removal failed (${res.status})${detail}. No credit was used.`);
  }

  const contentType = res.headers.get('content-type') || '';
  if (!contentType.startsWith('image/')) {
    const preview = await res.text().catch(() => '');
    console.error('Poof unexpected content-type:', contentType, preview.slice(0, 120));
    throw new HttpError(502, 'Background removal returned an unexpected response. No credit was used.');
  }

  return Buffer.from(await res.arrayBuffer());
}

async function removeBackgroundRembg(buffer) {
  // rembg HTTP sidecar: POST /api/remove  (https://github.com/danielgatis/rembg)
  // Start locally with: rembg s  (default port 7000)
  const form = new FormData();
  form.set('file', new Blob([buffer], { type: 'image/png' }), 'image.png');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 55_000);

  let res;
  try {
    res = await fetch(`${config.rembgUrl.replace(/\/$/, '')}/api/remove`, {
      method: 'POST',
      body: form,
      signal: controller.signal,
    });
  } catch (err) {
    clearTimeout(timer);
    const isTimeout = err.name === 'AbortError' || err.name === 'TimeoutError';
    console.error('rembg fetch error:', err.message);
    throw new HttpError(
      isTimeout ? 504 : 502,
      isTimeout
        ? 'Local background removal timed out. No credit was used.'
        : `Could not reach the rembg sidecar at ${config.rembgUrl}. Is it running? No credit was used.`,
    );
  }
  clearTimeout(timer);

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    console.error('rembg error', res.status, body);
    throw new HttpError(502, `Local background removal failed (${res.status}). No credit was used.`);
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
