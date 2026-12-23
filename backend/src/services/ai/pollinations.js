// Image generation via Pollinations.ai, background removal via local rembg, upscaling via sharp.
import sharp from 'sharp';
import { config } from '../../config.js';
import { HttpError } from '../../middleware/errors.js';

const DIMENSIONS = {
  '1:1':  { width: 1024, height: 1024 },
  '16:9': { width: 1024, height: 576  },
  '9:16': { width: 576,  height: 1024 },
  '2:3':  { width: 682,  height: 1024 },
  '3:2':  { width: 1024, height: 682  },
  '4:5':  { width: 819,  height: 1024 },
};

export async function generate({ prompt, aspectRatio }) {
  const { width, height } = DIMENSIONS[aspectRatio] ?? DIMENSIONS['1:1'];
  const url =
    `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}` +
    `?width=${width}&height=${height}&nologo=true&nofeed=true`;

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
        ? 'Image generation took too long. Try again in a moment.'
        : "Couldn't reach the image generator right now.",
    );
  }
  clearTimeout(timer);

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    console.error('Pollinations error', res.status, body);
    if (res.status === 429) throw new HttpError(429, 'The image generator is busy right now. Try again in a minute.');
    if (res.status >= 500) throw new HttpError(502, 'The image generator is having trouble right now. Try again later.');
    throw new HttpError(502, "Couldn't generate that image. Try a different prompt.");
  }

  const contentType = res.headers.get('content-type') || '';
  if (!contentType.startsWith('image/')) {
    const preview = await res.text().catch(() => '');
    console.error('Pollinations unexpected content-type:', contentType, preview.slice(0, 120));
    throw new HttpError(502, "The image generator sent back something we couldn't use.");
  }

  let buffer;
  try {
    buffer = Buffer.from(await res.arrayBuffer());
  } catch (err) {
    console.error('Pollinations body read error:', err.message);
    throw new HttpError(502, "Couldn't read the generated image. Try again.");
  }
  return buffer;
}

// Quick check so we fail fast before putting a hold on the user's credits.
async function probeRembg(endpoint) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 3_000);
  try {
    const url = new URL(endpoint);
    await fetch(`${url.protocol}//${url.host}/api`, { signal: ctrl.signal });
  } catch (err) {
    clearTimeout(t);
    const code = err.cause?.code ?? err.code ?? err.name ?? 'UNKNOWN';
    console.error(`[rembg] unreachable (${code}) at ${endpoint}`);
    throw new HttpError(
      503,
      "Background removal isn't running right now. Start the rembg server and try again.",
    );
  }
  clearTimeout(t);
}

export async function removeBackground(buffer) {
  const endpoint  = `${config.rembgUrl}/api/remove`;
  const model     = config.rembgModel;
  const timeoutMs = config.rembgTimeoutMs;

  await probeRembg(endpoint);

  // Normalize to PNG so rembg always gets a clean input.
  let pngBuffer;
  try {
    pngBuffer = await sharp(buffer).png().toBuffer();
  } catch (err) {
    console.error('[rembg] pre-process error:', err.message);
    throw new HttpError(400, "Couldn't read that image.");
  }

  const form = new FormData();
  form.set('file', new Blob([pngBuffer], { type: 'image/png' }), 'image.png');
  form.set('model', model);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const startedAt = Date.now();

  let res;
  try {
    res = await fetch(endpoint, { method: 'POST', body: form, signal: controller.signal });
  } catch (err) {
    clearTimeout(timer);
    const elapsed = Date.now() - startedAt;
    const isTimeout = err.name === 'AbortError' || err.name === 'TimeoutError';
    const code = err.cause?.code ?? err.code ?? err.name ?? 'UNKNOWN';
    console.error(`[rembg] fetch failed after ${elapsed} ms  code=${code}  error="${err.message}"`);
    if (isTimeout) {
      throw new HttpError(
        504,
        'Background removal took too long and timed out. If this is your first run, wait for the model to finish downloading and try again.',
      );
    }
    throw new HttpError(
      503,
      'Lost connection to the background removal service. Check that rembg is still running and try again.',
    );
  }
  clearTimeout(timer);
  const elapsed = Date.now() - startedAt;

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    console.error(`[rembg] HTTP ${res.status} after ${elapsed} ms  body="${body.slice(0, 300)}"`);
    if (res.status === 413) throw new HttpError(400, 'That image is too large for background removal (max 50 MB).');
    if (res.status === 422) throw new HttpError(400, "Couldn't process that image for background removal.");
    throw new HttpError(502, 'Background removal failed. Please try again.');
  }

  const contentType = res.headers.get('content-type') || '';
  if (!contentType.startsWith('image/')) {
    const preview = await res.text().catch(() => '');
    console.error(`[rembg] unexpected content-type="${contentType}"  body="${preview.slice(0, 200)}"`);
    throw new HttpError(502, "Background removal returned something we couldn't use.");
  }

  let result;
  try {
    result = Buffer.from(await res.arrayBuffer());
  } catch (err) {
    console.error(`[rembg] body read error: ${err.message}`);
    throw new HttpError(502, "Couldn't read the processed image. Try again.");
  }

  console.log(`[rembg] OK in ${elapsed} ms (${result.length} bytes)`);
  return result;
}

export async function upscale(buffer) {
  const { width, height } = await sharp(buffer).metadata();
  if (!width || !height) throw new HttpError(400, "Couldn't read the image dimensions.");
  const maxSide = Math.max(width, height);
  if (maxSide >= 4096) throw new HttpError(400, 'This image is already at max resolution (4096 px).');
  const factor = Math.min(2, 4096 / maxSide);
  return sharp(buffer)
    .resize(Math.round(width * factor), Math.round(height * factor), { kernel: sharp.kernel.lanczos3 })
    .png()
    .toBuffer();
}
