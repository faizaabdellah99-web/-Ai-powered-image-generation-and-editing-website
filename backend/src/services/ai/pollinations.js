// Image generation  - Pollinations.ai (free, no API key needed).
// Background removal - local rembg HTTP sidecar (free, no API key needed).
//                      Start with: rembg s --port 7000 --no-ui
// Upscaling          - sharp 2x Lanczos3 (runs in-process, always available).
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

// --- Text-to-image -----------------------------------------------------------

export async function generate({ prompt, aspectRatio }) {
  const { width, height } = DIMENSIONS[aspectRatio] ?? DIMENSIONS['1:1'];
  const url =
    `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}` +
    `?width=${width}&height=${height}&nologo=true&nofeed=true`;

  // 25 s - well under the Vite proxy / browser timeout so the client always
  // receives a clean JSON error rather than an ECONNRESET drop.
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
      throw new HttpError(429, 'The image service is busy - please wait a moment and try again. No credit was used.');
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

// --- Background removal ------------------------------------------------------
// Uses the local rembg HTTP server: POST /api/remove?model=<model>
// Field name: file  (raw bytes, multipart/form-data)
//
// rembg docs:  https://github.com/danielgatis/rembg
// Quick start: pip install rembg[cli] && rembg s --port 7000 --no-ui
//
// Timeout ladder (each outer layer must be longer than the layer inside it):
//   rembg fetch     config.rembgTimeoutMs  (default 600 s)   <- this file
//   route socket    rembgTimeoutMs + 10 s                     <- routes/ai.js
//   browser fetch   rembgTimeoutMs + 20 s                     <- frontend/api.js

export async function removeBackground(buffer) {
  const endpoint = `${config.rembgUrl}/api/remove`;
  const model    = config.rembgModel;      // e.g. "u2netp"
  const timeoutMs = config.rembgTimeoutMs; // e.g. 600 000

  // Convert to PNG so rembg always receives a decodable format.
  let pngBuffer;
  try {
    pngBuffer = await sharp(buffer).png().toBuffer();
  } catch (err) {
    console.error('[rembg] pre-process error:', err.message);
    throw new HttpError(400, 'Could not read the source image. No credit was used.');
  }

  // rembg 2.x reads `model` from multipart FormData on POST /api/remove
  // (query string params are ignored on POST and fall back to bria-rmbg).
  const form = new FormData();
  form.set('file', new Blob([pngBuffer], { type: 'image/png' }), 'image.png');
  form.set('model', model);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const startedAt = Date.now();

  console.log(`[rembg] POST ${endpoint}  timeout=${timeoutMs} ms  model=${model}  inputBytes=${pngBuffer.length}`);

  let res;
  try {
    res = await fetch(endpoint, { method: 'POST', body: form, signal: controller.signal });
  } catch (err) {
    clearTimeout(timer);
    const elapsed = Date.now() - startedAt;
    const isTimeout = err.name === 'AbortError' || err.name === 'TimeoutError';
    const code = err.cause?.code ?? err.code ?? err.name ?? 'UNKNOWN';
    console.error(
      `[rembg] fetch failed after ${elapsed} ms` +
      `  url=${endpoint}  code=${code}  isTimeout=${isTimeout}  error="${err.message}"`,
    );
    if (isTimeout) {
      throw new HttpError(
        504,
        `Background removal timed out after ${Math.round(elapsed / 1000)} s ` +
        `(model may still be downloading on first run). ` +
        `No credit was used. Please try again.`,
      );
    }
    throw new HttpError(
      503,
      `Background removal service is offline (${code}). ` +
      `Start it with: rembg s --port 7000 --no-ui  then try again. ` +
      `No credit was used.`,
    );
  }
  clearTimeout(timer);
  const elapsed = Date.now() - startedAt;

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    console.error(
      `[rembg] HTTP ${res.status} after ${elapsed} ms` +
      `  url=${endpoint}  body="${body.slice(0, 300)}"`,
    );
    if (res.status === 413) {
      throw new HttpError(400, 'Image is too large for background removal (max 50 MB). No credit was used.');
    }
    if (res.status === 422) {
      throw new HttpError(400, `rembg rejected the request (422): ${body.slice(0, 200)}. No credit was used.`);
    }
    throw new HttpError(502, `Background removal failed (HTTP ${res.status}) after ${Math.round(elapsed / 1000)} s. No credit was used.`);
  }

  const contentType = res.headers.get('content-type') || '';
  if (!contentType.startsWith('image/')) {
    const preview = await res.text().catch(() => '');
    console.error(
      `[rembg] unexpected content-type after ${elapsed} ms` +
      `  url=${endpoint}  content-type="${contentType}"  body="${preview.slice(0, 200)}"`,
    );
    throw new HttpError(502, `Background removal returned an unexpected response (content-type: ${contentType}). No credit was used.`);
  }

  let result;
  try {
    result = Buffer.from(await res.arrayBuffer());
  } catch (err) {
    console.error(`[rembg] body read error after ${elapsed} ms  url=${endpoint}  error="${err.message}"`);
    throw new HttpError(502, 'Failed to read the background-removed image. No credit was used.');
  }

  console.log(`[rembg] OK  url=${endpoint}  model=${model}  status=${res.status}  elapsed=${elapsed} ms  outputBytes=${result.length}`);
  return result;
}

// --- Upscaling ---------------------------------------------------------------

export async function upscale(buffer) {
  const { width, height } = await sharp(buffer).metadata();
  if (!width || !height) {
    throw new HttpError(400, 'Could not read image dimensions. No credit was used.');
  }
  const maxSide = Math.max(width, height);
  if (maxSide >= 4096) {
    throw new HttpError(400, 'This image is already at the maximum resolution (4096 px).');
  }
  // 2x Lanczos3, capped at 4096 on the long side (no flooring so 2049-4095px images still upscale).
  const factor = Math.min(2, 4096 / maxSide);
  const nextWidth = Math.round(width * factor);
  const nextHeight = Math.round(height * factor);
  return sharp(buffer)
    .resize(nextWidth, nextHeight, { kernel: sharp.kernel.lanczos3 })
    .png()
    .toBuffer();
}
