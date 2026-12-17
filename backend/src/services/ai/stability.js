// Stability AI "Stable Image" v2beta REST API. Docs: https://platform.stability.ai/docs/api-reference
import sharp from 'sharp';
import { config } from '../../config.js';
import { HttpError } from '../../middleware/errors.js';

const BASE = 'https://stability.comfy.org/v2beta/stable-image';

async function call(endpoint, fields, image) {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.set(key, value);
  if (image) form.set('image', new Blob([image], { type: 'image/png' }), 'image.png');

  let res;
  try {
    res = await fetch(`${BASE}/${endpoint}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${config.stabilityKey}`, accept: 'image/*' },
      body: form,
      signal: AbortSignal.timeout(90_000),
    });
  } catch {
    throw new HttpError(502, 'Could not reach the AI service. No credit was used.');
  }
  // A filtered result can come back as 200 with a blurred image; don't charge for it.
  if (res.status === 403 || res.headers.get('finish-reason') === 'CONTENT_FILTERED') {
    throw new HttpError(422, 'The AI service declined this content. No credit was used.');
  }
  if (!res.ok) {
    const body = await res.text();
    console.error('Stability error', res.status, body);
    // Surface the actual Stability AI message so it's easier to diagnose
    let detail = '';
    try { detail = ' — ' + (JSON.parse(body)?.errors?.[0] ?? JSON.parse(body)?.message ?? ''); } catch { detail = body ? ' — ' + body.slice(0, 120) : ''; }
    throw new HttpError(502, `The AI service failed (${res.status})${detail}. No credit was used.`);
  }
  const contentType = res.headers.get('content-type') || '';
  if (!contentType.startsWith('image/')) {
    const body = await res.text();
    console.error('Stability unexpected content-type', contentType, body);
    throw new HttpError(502, `The AI service returned an unexpected response. No credit was used.`);
  }
  return Buffer.from(await res.arrayBuffer());
}

// Shrinks an image (if needed) to the endpoint's input limits.
async function fit(buffer, { maxSide, maxPixels, minSide }) {
  const { width, height } = await sharp(buffer).metadata();
  const scale = Math.min(1, maxSide / Math.max(width, height), Math.sqrt(maxPixels / (width * height)));
  const w = Math.floor(width * scale);
  const h = Math.floor(height * scale);
  if (Math.min(w, h) < minSide) throw new HttpError(400, `Image sides must be at least ${minSide}px`);
  return sharp(buffer).resize(w, h).png().toBuffer();
}

export const generate = ({ prompt, aspectRatio }) =>
  call('generate/core', { prompt, aspect_ratio: aspectRatio, output_format: 'png' });

export async function removeBackground(buffer) {
  const input = await fit(buffer, { maxSide: 4096, maxPixels: 4_194_304, minSide: 64 });
  return call('edit/remove-background', { output_format: 'png' }, input);
}

export async function upscale(buffer) {
  const source = await sharp(buffer).metadata();
  if (Math.max(source.width, source.height) >= 4096) {
    throw new HttpError(400, 'This image is already at high resolution');
  }
  const input = await fit(buffer, { maxSide: 1536, maxPixels: 1_048_576, minSide: 32 });
  const output = await call('upscale/fast', { output_format: 'png' }, input);
  if (!source.hasAlpha) return output;

  // Re-apply transparency from the source so cut-outs stay cut-outs.
  const { width, height } = await sharp(output).metadata();
  const alpha = await sharp(input).ensureAlpha().extractChannel('alpha').resize(width, height).raw().toBuffer();
  const rgb = await sharp(output).removeAlpha().raw().toBuffer();
  return sharp(rgb, { raw: { width, height, channels: 3 } })
    .joinChannel(alpha, { raw: { width, height, channels: 1 } })
    .png()
    .toBuffer();
}
