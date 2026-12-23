import crypto from 'node:crypto';
import User from '../models/User.js';
import { HttpError } from '../middleware/errors.js';
import { config } from '../config.js';

// Hold TTLs sit above each route timeout so active requests don't get swept early.
const MARGIN_MS = 60_000;

export const HOLD_TTL = {
  generate: 25_000  + MARGIN_MS,
  rembg:    config.rembgTimeoutMs + MARGIN_MS,
  upscale:  30_000  + MARGIN_MS,
  default:  2 * MARGIN_MS,
};

export const MAX_HOLD_TTL = Math.max(HOLD_TTL.generate, HOLD_TTL.rembg, HOLD_TTL.upscale);

class CreditError extends HttpError {
  constructor(status, message, credits) {
    super(status, message);
    this.credits = credits;
  }
}

export async function clearStaleHolds(userId = null, ttlMs = HOLD_TTL.default) {
  try {
    const cutoff = new Date(Date.now() - ttlMs);
    const filter = userId ? { _id: userId } : {};
    await User.updateMany(filter, { $pull: { holds: { at: { $lt: cutoff } } } });
  } catch (err) {
    console.error('[credits] clearStaleHolds error:', err.message);
  }
}

export async function forceUnlockHolds(userId) {
  const user = await User.findOneAndUpdate(
    { _id: userId },
    { $set: { holds: [] } },
    { new: true },
  );
  if (!user) throw new HttpError(404, 'User not found');
  return user.credits;
}

// Reserves a hold before running the task and only charges 1 credit on success.
export async function withCredit(userId, task, ttlMs = HOLD_TTL.default) {
  await clearStaleHolds(userId, ttlMs);

  const holdId = crypto.randomUUID();
  const held = await User.findOneAndUpdate(
    { _id: userId, $expr: { $gt: ['$credits', { $size: '$holds' }] } },
    { $push: { holds: { id: holdId, at: new Date() } } },
    { new: true },
  );

  if (!held) {
    const user = await User.findById(userId).lean();
    const balance = user?.credits ?? 0;
    if (balance > 0) {
      throw new CreditError(
        409,
        'Your credits are tied up in another task. Wait a moment, or click "Unlock credits" if something got stuck.',
        balance,
      );
    }
    throw new CreditError(402, "You're out of credits.", 0);
  }

  let taskResult;
  let taskError;
  let succeeded = false;

  try {
    taskResult = await task();
    succeeded = true;
  } catch (err) {
    taskError = err;
  } finally {
    if (succeeded) {
      try {
        const user = await User.findOneAndUpdate(
          { _id: userId, credits: { $gt: 0 } },
          { $inc: { credits: -1 }, $pull: { holds: { id: holdId } } },
          { new: true },
        );
        if (!user) {
          taskError = new CreditError(402, "You're out of credits.", 0);
          succeeded = false;
          await User.updateOne({ _id: userId }, { $pull: { holds: { id: holdId } } })
            .catch((e) => console.error('[credits] hold cleanup error:', e.message));
        } else {
          taskResult = { result: taskResult, credits: user.credits };
        }
      } catch (finallyErr) {
        console.error('[credits] deduct+release error:', finallyErr.message);
        await User.updateOne({ _id: userId }, { $pull: { holds: { id: holdId } } })
          .catch((e) => console.error('[credits] hold removal retry error:', e.message));
        taskError = new HttpError(500, "Finished the edit, but couldn't update your credits. Try refreshing the page.");
        succeeded = false;
      }
    } else {
      try {
        await User.updateOne({ _id: userId }, { $pull: { holds: { id: holdId } } });
      } catch (finallyErr) {
        console.error('[credits] hold release error (sweep will clean up):', finallyErr.message);
      }
    }
  }

  if (!succeeded) throw taskError;
  return taskResult;
}
