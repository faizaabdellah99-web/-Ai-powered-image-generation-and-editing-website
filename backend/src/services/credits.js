import crypto from 'node:crypto';
import User from '../models/User.js';
import { HttpError } from '../middleware/errors.js';

// Must exceed the AI request timeout (25 s for Pollinations + processing margin).
const HOLD_TTL_MS = 35_000;

// A CreditError carries the user's real current balance so the frontend
// can re-sync its credit display without an extra round-trip.
class CreditError extends HttpError {
  constructor(status, message, credits) {
    super(status, message);
    this.credits = credits;
  }
}

/**
 * Runs an AI task and charges 1 credit only if it succeeds.
 * A "hold" is placed atomically first so parallel requests can't spend the
 * same credit twice. The hold is always released on failure.
 */
export async function withCredit(userId, task) {
  // Expire stale holds from crashed/timed-out requests before checking balance.
  await User.updateOne(
    { _id: userId },
    { $pull: { holds: { at: { $lt: new Date(Date.now() - HOLD_TTL_MS) } } } },
  );

  const holdId = crypto.randomUUID();
  const held = await User.findOneAndUpdate(
    { _id: userId, $expr: { $gt: ['$credits', { $size: '$holds' }] } },
    { $push: { holds: { id: holdId, at: new Date() } } },
    { new: true },
  );

  if (!held) {
    // Fetch the real balance so the frontend can re-sync.
    const user = await User.findById(userId).lean();
    const balance = user?.credits ?? 0;
    if (balance > 0) {
      throw new CreditError(409,
        'Your remaining credits are in use. Wait for the current action to finish.',
        balance,
      );
    }
    throw new CreditError(402, 'You are out of credits', 0);
  }

  try {
    const result = await task();
    const user = await User.findOneAndUpdate(
      { _id: userId, credits: { $gt: 0 } },
      { $inc: { credits: -1 }, $pull: { holds: { id: holdId } } },
      { new: true },
    );
    if (!user) {
      throw new CreditError(402, 'You are out of credits', 0);
    }
    return { result, credits: user.credits };
  } catch (err) {
    await User.updateOne({ _id: userId }, { $pull: { holds: { id: holdId } } });
    throw err;
  }
}
