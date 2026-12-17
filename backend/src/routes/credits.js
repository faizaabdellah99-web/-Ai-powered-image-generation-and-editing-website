import { Router } from 'express';
import User from '../models/User.js';
import { config } from '../config.js';
import { requireAuth } from '../middleware/auth.js';
import { HttpError } from '../middleware/errors.js';

const router = Router();

// TEST ONLY: replace with a verified payment webhook when you add billing.
router.post('/topup', requireAuth, async (req, res) => {
  if (!config.testTopup) throw new HttpError(403, 'Demo top-up is disabled');
  const user = await User.findOneAndUpdate(
    { _id: req.user._id },
    { $inc: { credits: config.topupAmount } },
    { new: true }
  );
  res.json({ credits: user.credits });
});

export default router;
