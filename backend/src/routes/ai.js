import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { uploadImage } from '../middleware/upload.js';
import { rateLimit } from '../middleware/rateLimit.js';
import { HttpError } from '../middleware/errors.js';
import { ai, ASPECT_RATIOS } from '../services/ai/index.js';
import { withCredit } from '../services/credits.js';
import { createAsset, findOwnedAsset, toPublicAsset } from '../services/assets.js';
import { normalizeImage } from '../services/images.js';
import { readFile } from '../services/storage.js';

const router = Router();
router.use(rateLimit({ windowMs: 60 * 1000, max: 20 }), requireAuth);

router.post('/generate', async (req, res, next) => {
  try {
    const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
    const aspectRatio = req.body?.aspectRatio || '1:1';
    if (!prompt || prompt.length > 1000) throw new HttpError(400, 'Prompt is required (max 1000 characters)');
    if (!ASPECT_RATIOS.includes(aspectRatio)) throw new HttpError(400, 'Unsupported aspect ratio');

    const { result, credits } = await withCredit(req.user._id, async () => {
      const buffer = await ai.generate({ prompt, aspectRatio });
      return createAsset({ owner: req.user._id, kind: 'generated', buffer, prompt });
    });
    res.status(201).json({ asset: toPublicAsset(result), credits });
  } catch (err) {
    next(err);
  }
});

// Edits accept either an uploaded file ("image") or the id of a saved asset ("assetId").
// assetId can arrive as multipart field OR as a JSON body (content-type: application/json).
function editRoute(path, kind, operation) {
  router.post(path, (req, res, next) => {
    // If the request is JSON (assetId path), skip multer and go straight to handler.
    if (req.is('application/json')) return next();
    uploadImage(req, res, next);
  }, async (req, res, next) => {
    try {
      let input;
      let source;
      if (req.file) {
        input = (await normalizeImage(req.file.buffer)).buffer;
      } else {
        const assetId = req.body?.assetId;
        if (!assetId) throw new HttpError(400, 'Provide an image file or an assetId');
        source = await findOwnedAsset(assetId, req.user._id);
        input = await readFile(source.storageKey);
      }
      const { result, credits } = await withCredit(req.user._id, async () => {
        const buffer = await ai[operation](input);
        return createAsset({ owner: req.user._id, kind, buffer, prompt: source?.prompt, sourceAsset: source?._id });
      });
      res.status(201).json({ asset: toPublicAsset(result), credits });
    } catch (err) {
      next(err);
    }
  });
}

editRoute('/remove-background', 'bg-removed', 'removeBackground');
editRoute('/upscale', 'upscaled', 'upscale');

export default router;
