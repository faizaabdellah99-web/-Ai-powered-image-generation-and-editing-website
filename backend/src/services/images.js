import sharp from 'sharp';
import { HttpError } from '../middleware/errors.js';

const MAX_PIXELS = 40_000_000;
const ALLOWED = ['png', 'jpeg', 'webp'];

// Verifies the bytes really are an image, applies EXIF rotation and drops metadata.
export async function normalizeImage(buffer) {
  try {
    const image = sharp(buffer, { limitInputPixels: MAX_PIXELS });
    const meta = await image.metadata();
    if (!ALLOWED.includes(meta.format)) throw new Error('format');
    const { data, info } = await image.rotate().toFormat(meta.format).toBuffer({ resolveWithObject: true });
    return { buffer: data, mimeType: `image/${info.format}`, width: info.width, height: info.height };
  } catch {
    throw new HttpError(400, 'Please provide a valid PNG, JPEG or WebP image (max 40 megapixels)');
  }
}
