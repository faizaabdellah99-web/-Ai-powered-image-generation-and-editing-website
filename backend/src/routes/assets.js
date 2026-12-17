import { Router } from 'express';
import Asset, { ASSET_KINDS } from '../models/Asset.js';
import { requireAuth } from '../middleware/auth.js';
import { uploadImage } from '../middleware/upload.js';
import { HttpError } from '../middleware/errors.js';
import { createAsset, findOwnedAsset, toPublicAsset } from '../services/assets.js';
import { readFile, deleteFile } from '../services/storage.js';

const PAGE_SIZE = 40;
const router = Router();
router.use(requireAuth);

router.get('/', async (req, res) => {
  const filter = { owner: req.user._id };
  if (ASSET_KINDS.includes(req.query.kind)) filter.kind = req.query.kind;
  const page = Math.max(1, Math.floor(Number(req.query.page)) || 1);
  const items = await Asset.find(filter)
    .sort({ createdAt: -1 })
    .skip((page - 1) * PAGE_SIZE)
    .limit(PAGE_SIZE + 1)
    .lean();
  res.json({ assets: items.slice(0, PAGE_SIZE).map(toPublicAsset), hasMore: items.length > PAGE_SIZE });
});

// Uploads and exported designs. Free: no AI involved.
router.post('/', uploadImage, async (req, res) => {
  if (!req.file) throw new HttpError(400, 'No image provided');
  const kind = req.body?.kind === 'export' ? 'export' : 'upload';
  const asset = await createAsset({ owner: req.user._id, kind, buffer: req.file.buffer });
  res.status(201).json({ asset: toPublicAsset(asset) });
});

router.get('/:id/file', async (req, res) => {
  const asset = await findOwnedAsset(req.params.id, req.user._id);
  const data = await readFile(asset.storageKey);
  res.set({ 'Content-Type': asset.mimeType, 'Cache-Control': 'private, max-age=86400', 'X-Content-Type-Options': 'nosniff' });
  res.send(data);
});

router.delete('/:id', async (req, res) => {
  const asset = await findOwnedAsset(req.params.id, req.user._id);
  await Asset.deleteOne({ _id: asset._id });
  await deleteFile(asset.storageKey);
  res.json({ ok: true });
});

export default router;
