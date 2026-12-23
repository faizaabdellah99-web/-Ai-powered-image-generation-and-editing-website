import { Router } from 'express';
import Design from '../models/Design.js';
import { requireAuth } from '../middleware/auth.js';
import { HttpError } from '../middleware/errors.js';
import { isObjectId } from '../services/assets.js';

const router = Router();
router.use(requireAuth);

const FIELDS = [
  'id', 'type', 'x', 'y', 'width', 'height', 'rotation', 'opacity', 'assetId',
  'text', 'fontFamily', 'fontSize', 'color', 'bold', 'italic', 'align', 'shape', 'fill',
  'hidden', 'locked',
  'brightness', 'contrast', 'saturation', 'blur', 'grayscale',
  'cropShape', 'cropRadius', 'cropTop', 'cropRight', 'cropBottom', 'cropLeft',
];

function readDesign(body = {}) {
  const { name, width, height, background, backgroundAssetId, elements, thumbnail } = body;
  const validSize = (n) => Number.isFinite(n) && n >= 100 && n <= 4000;
  if (!validSize(width) || !validSize(height)) throw new HttpError(400, 'Canvas size must be between 100 and 4000 px.');
  if (!Array.isArray(elements) || elements.length > 200) throw new HttpError(400, 'Too many layers on the canvas (max 200).');
  const clean = elements.map((el) => {
    if (!el || !['image', 'text', 'shape'].includes(el.type)) throw new HttpError(400, "One of the layers isn't valid.");
    return Object.fromEntries(FIELDS.filter((f) => ['string', 'number', 'boolean'].includes(typeof el[f])).map((f) => [f, el[f]]));
  });
  return {
    name: (typeof name === 'string' && name.trim().slice(0, 100)) || 'Untitled',
    width, height,
    background: typeof background === 'string' ? background.slice(0, 200) : '#ffffff',
    backgroundAssetId: isObjectId(backgroundAssetId) ? backgroundAssetId : null,
    elements: clean,
    thumbnail: typeof thumbnail === 'string' && thumbnail.startsWith('data:image/') ? thumbnail : undefined,
  };
}

const toPublic = (d) => ({
  id: String(d._id), name: d.name, width: d.width, height: d.height,
  background: d.background, backgroundAssetId: d.backgroundAssetId || null,
  thumbnail: d.thumbnail, updatedAt: d.updatedAt,
});

async function findOwned(req) {
  const design = isObjectId(req.params.id) ? await Design.findOne({ _id: req.params.id, owner: req.user._id }) : null;
  if (!design) throw new HttpError(404, 'Design not found');
  return design;
}

router.get('/', async (req, res) => {
  const designs = await Design.find({ owner: req.user._id }).select('-elements').sort({ updatedAt: -1 }).limit(100).lean();
  res.json({ designs: designs.map(toPublic) });
});

router.get('/:id', async (req, res) => {
  const d = await findOwned(req);
  res.json({ design: { ...toPublic(d), elements: d.elements } });
});

router.post('/', async (req, res) => {
  const d = await Design.create({ ...readDesign(req.body), owner: req.user._id });
  res.status(201).json({ design: toPublic(d) });
});

router.put('/:id', async (req, res) => {
  const d = await findOwned(req);
  d.set(readDesign(req.body));
  await d.save();
  res.json({ design: toPublic(d) });
});

router.delete('/:id', async (req, res) => {
  const d = await findOwned(req);
  await Design.deleteOne({ _id: d._id });
  res.json({ ok: true });
});

export default router;
