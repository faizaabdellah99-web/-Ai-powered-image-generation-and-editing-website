import { Router } from 'express';
import User from '../models/User.js';
import { config } from '../config.js';
import { requireAuth } from '../middleware/auth.js';
import { HttpError } from '../middleware/errors.js';
import { forceUnlockHolds } from '../services/credits.js';

const router = Router();

// Swap this out for a real payment webhook before going live.
router.post('/topup', requireAuth, async (req, res) => {
  if (!config.testTopup) throw new HttpError(403, 'Demo credits are turned off.');
  const user = await User.findOneAndUpdate(
    { _id: req.user._id },
    { $inc: { credits: config.topupAmount } },
    { new: true },
  );
  res.json({ credits: user.credits });
});

// Lets users clear stuck holds without waiting for the TTL sweep.
router.post('/unlock', requireAuth, async (req, res) => {
  const credits = await forceUnlockHolds(req.user._id);
  res.json({ credits, message: "Credit lock cleared. You're good to go." });
});

export default router;
