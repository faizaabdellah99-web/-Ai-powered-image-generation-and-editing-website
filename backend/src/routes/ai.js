import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { uploadImage } from '../middleware/upload.js';
import { rateLimit } from '../middleware/rateLimit.js';
import { HttpError } from '../middleware/errors.js';
import { ai, ASPECT_RATIOS } from '../services/ai/index.js';
import { withCredit, HOLD_TTL } from '../services/credits.js';
import { createAsset, findOwnedAsset, toPublicAsset } from '../services/assets.js';
import { normalizeImage } from '../services/images.js';
import { readFile } from '../services/storage.js';
import { config } from '../config.js';

const router = Router();
router.use(rateLimit({ windowMs: 60 * 1000, max: 20 }), requireAuth);

// Keep socket timeouts slightly above each service timeout so our JSON errors fire first.
const GENERATE_SOCKET_MS = 30_000;
const UPSCALE_SOCKET_MS  = 30_000;
const REMBG_SOCKET_MS    = config.rembgTimeoutMs + 10_000;

function socketTimeout(ms) {
  return (req, res, next) => {
    res.setTimeout(ms, () => {
      if (!res.headersSent) {
        res.status(504).json({ error: 'That took too long. Please try again.' });
      }
    });
    next();
  };
}

router.post('/generate', socketTimeout(GENERATE_SOCKET_MS), async (req, res, next) => {
  try {
    const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
    const aspectRatio = req.body?.aspectRatio || '1:1';
    if (!prompt || prompt.length > 1000) throw new HttpError(400, 'Enter a prompt (up to 1,000 characters).');
    if (!ASPECT_RATIOS.includes(aspectRatio)) throw new HttpError(400, 'Pick a supported aspect ratio.');

    const { result, credits } = await withCredit(req.user._id, async () => {
      const buffer = await ai.generate({ prompt, aspectRatio });
      const asset = await createAsset({ owner: req.user._id, kind: 'generated', buffer, prompt });
      buffer.fill(0);
      return asset;
    }, HOLD_TTL.generate);

    if (res.headersSent) return;
    res.status(201).json({ asset: toPublicAsset(result), credits });
  } catch (err) {
    if (res.headersSent) return;
    next(err);
  }
});

// Accepts either a multipart upload ("image") or a saved assetId (JSON or form field).
function editRoute(path, kind, operation, socketMs, holdTtlMs) {
  router.post(
    path,
    socketTimeout(socketMs),
    (req, res, next) => {
      if (req.is('application/json')) return next();
      uploadImage(req, res, next);
    },
    async (req, res, next) => {
      try {
        let input;
        let source;
        if (req.file) {
          input = (await normalizeImage(req.file.buffer)).buffer;
        } else {
          const assetId = req.body?.assetId;
          if (!assetId) throw new HttpError(400, 'Upload an image or pick one from your library.');
          source = await findOwnedAsset(assetId, req.user._id);
          input = await readFile(source.storageKey);
        }

        const { result, credits } = await withCredit(req.user._id, async () => {
          const buffer = await ai[operation](input);
          const asset = await createAsset({
            owner: req.user._id,
            kind,
            buffer,
            prompt: source?.prompt,
            sourceAsset: source?._id,
          });
          buffer.fill(0);
          return asset;
        }, holdTtlMs);

        if (res.headersSent) return;
        res.status(201).json({ asset: toPublicAsset(result), credits });
      } catch (err) {
        if (res.headersSent) return;
        console.error(`[route] POST /api/ai${path} failed: ${err.message}`);
        next(err);
      }
    },
  );
}

editRoute('/remove-background', 'bg-removed', 'removeBackground', REMBG_SOCKET_MS,   HOLD_TTL.rembg);
editRoute('/upscale',           'upscaled',   'upscale',          UPSCALE_SOCKET_MS, HOLD_TTL.upscale);

export default router;
