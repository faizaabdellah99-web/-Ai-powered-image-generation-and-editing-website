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

// Socket timeouts per route. Each must be LONGER than its inner service
// timeout so the AbortController in the service layer always fires first
// with a clean JSON error rather than the socket hard-cutting the connection.
//
//   generate / upscale : inner 25 s   -> socket 30 s   -> browser 32 s
//   remove-background  : inner rembgTimeoutMs (600 s default)
//                                     -> socket +10 s  -> browser +20 s
const GENERATE_SOCKET_MS = 30_000;
const UPSCALE_SOCKET_MS  = 30_000;
const REMBG_SOCKET_MS    = config.rembgTimeoutMs + 10_000;

function socketTimeout(ms) {
  return (req, res, next) => {
    res.setTimeout(ms, () => {
      if (!res.headersSent) {
        res.status(504).json({ error: 'Request timed out - please try again. No credit was used.' });
      }
    });
    next();
  };
}

router.post('/generate', socketTimeout(GENERATE_SOCKET_MS), async (req, res, next) => {
  try {
    const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
    const aspectRatio = req.body?.aspectRatio || '1:1';
    if (!prompt || prompt.length > 1000) throw new HttpError(400, 'Prompt is required (max 1000 characters)');
    if (!ASPECT_RATIOS.includes(aspectRatio)) throw new HttpError(400, 'Unsupported aspect ratio');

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

// Edits accept either an uploaded file ("image") or the id of a saved asset
// ("assetId"). assetId can arrive as multipart field OR application/json body.
function editRoute(path, kind, operation, socketMs, holdTtlMs) {
  router.post(
    path,
    socketTimeout(socketMs),
    (req, res, next) => {
      if (req.is('application/json')) return next();
      uploadImage(req, res, next);
    },
    async (req, res, next) => {
      const startedAt = Date.now();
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
        const elapsed = Date.now() - startedAt;
        console.log(`[route] POST /api/ai${path} OK  elapsed=${elapsed} ms`);
        res.status(201).json({ asset: toPublicAsset(result), credits });
      } catch (err) {
        if (res.headersSent) return;
        const elapsed = Date.now() - startedAt;
        console.error(`[route] POST /api/ai${path} failed  elapsed=${elapsed} ms  error="${err.message}"`);
        next(err);
      }
    },
  );
}

editRoute('/remove-background', 'bg-removed', 'removeBackground', REMBG_SOCKET_MS,   HOLD_TTL.rembg);
editRoute('/upscale',           'upscaled',   'upscale',          UPSCALE_SOCKET_MS, HOLD_TTL.upscale);

export default router;
