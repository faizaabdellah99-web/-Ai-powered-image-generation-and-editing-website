import Asset from '../models/Asset.js';
import { HttpError } from '../middleware/errors.js';
import { normalizeImage } from './images.js';
import { saveFile, deleteFile } from './storage.js';

export const isObjectId = (value) => typeof value === 'string' && /^[a-f0-9]{24}$/i.test(value);

export async function createAsset({ owner, kind, buffer, prompt, sourceAsset }) {
  const image = await normalizeImage(buffer);
  const storageKey = await saveFile(image.buffer, image.mimeType);
  try {
    return await Asset.create({
      owner, kind, prompt, sourceAsset, storageKey,
      mimeType: image.mimeType, width: image.width, height: image.height, size: image.buffer.length,
    });
  } catch (err) {
    await deleteFile(storageKey);
    throw err;
  }
}

// Always scoped by owner, so one user can never read another's files.
export async function findOwnedAsset(id, owner) {
  const asset = isObjectId(id) ? await Asset.findOne({ _id: id, owner }) : null;
  if (!asset) throw new HttpError(404, 'Image not found');
  return asset;
}

export function toPublicAsset(a) {
  return {
    id: String(a._id), kind: a.kind, width: a.width, height: a.height,
    mimeType: a.mimeType, prompt: a.prompt, createdAt: a.createdAt,
  };
}
