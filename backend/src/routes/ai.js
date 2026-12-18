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

// Hard socket timeout for AI routes — ensures the socket is closed and a JSON
// error is sent even if an upstream service hangs and our AbortController fails.
const AI_SOCKET_TIMEOUT_MS = 30_000;

function withSocketTimeout(req, res, next) {
  res.setTimeout(AI_SOCKET_TIMEOUT_MS, () => {
    if (!res.headersSent) {
      res.status(504).json({ error: 'Request timed out — please try again. No credit was used.' });
    }
  });
  next();
}

router.post('/generate', withSocketTimeout, async (req, res, next) => {
  try {
    const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
    const aspectRatio = req.body?.aspectRatio || '1:1';
    if (!prompt || prompt.length > 1000) throw new HttpError(400, 'Prompt is required (max 1000 characters)');
    if (!ASPECT_RATIOS.includes(aspectRatio)) throw new HttpError(400, 'Unsupported aspect ratio');

    const { result, credits } = await withCredit(req.user._id, async () => {
      const buffer = await ai.generate({ prompt, aspectRatio });
      const asset = await createAsset({ owner: req.user._id, kind: 'generated', buffer, prompt });
      // Release the large image buffer from this closure immediately after saving.
      buffer.fill(0);
      return asset;
    });

    if (res.headersSent) return; // socket timeout already responded
    res.status(201).json({ asset: toPublicAsset(result), credits });
  } catch (err) {
    if (res.headersSent) return;
    next(err);
  }
});

// Edits accept either an uploaded file ("image") or the id of a saved asset ("assetId").
// assetId can arrive as multipart field OR as a JSON body (content-type: application/json).
function editRoute(path, kind, operation) {
  router.post(path, withSocketTimeout, (req, res, next) => {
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
        const asset = await createAsset({ owner: req.user._id, kind, buffer, prompt: source?.prompt, sourceAsset: source?._id });
        buffer.fill(0);
        return asset;
      });
      if (res.headersSent) return;
      res.status(201).json({ asset: toPublicAsset(result), credits });
    } catch (err) {
      if (res.headersSent) return;
      next(err);
    }
  });
}

editRoute('/remove-background', 'bg-removed', 'removeBackground');
editRoute('/upscale', 'upscaled', 'upscale');

export default router;
