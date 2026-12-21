import { Router } from 'express';
import User from '../models/User.js';
import { config } from '../config.js';
import { requireAuth } from '../middleware/auth.js';
import { HttpError } from '../middleware/errors.js';
import { forceUnlockHolds } from '../services/credits.js';

const router = Router();

// TEST ONLY: replace with a verified payment webhook when you add billing.
router.post('/topup', requireAuth, async (req, res) => {
  if (!config.testTopup) throw new HttpError(403, 'Demo top-up is disabled');
  const user = await User.findOneAndUpdate(
    { _id: req.user._id },
    { $inc: { credits: config.topupAmount } },
    { new: true },
  );
  res.json({ credits: user.credits });
});

// Self-service credit unlock.
// Clears ALL holds for the requesting user so a stuck "credits in use" lock
// can be recovered without waiting for the TTL or restarting the server.
// Safe to call any time — holds only gate new AI requests, they don't affect
// credits themselves, so force-clearing them never loses or creates money.
router.post('/unlock', requireAuth, async (req, res) => {
  const credits = await forceUnlockHolds(req.user._id);
  res.json({ credits, message: 'All credit holds cleared. You can now start new actions.' });
});

export default router;
