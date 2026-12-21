import crypto from 'node:crypto';
import User from '../models/User.js';
import { HttpError } from '../middleware/errors.js';
import { config } from '../config.js';

// Per-operation hold TTLs.
// A hold must outlive its operation's timeout so a running request is never
// auto-expired while still in flight. The margin gives DB round-trips room.
const MARGIN_MS = 60_000; // 60 s safety margin on top of the operation timeout

export const HOLD_TTL = {
  // generate: Pollinations fetch (25 s) + margin
  generate: 25_000 + MARGIN_MS,
  // rembg: configured timeout (default 600 s) + margin
  rembg: config.rembgTimeoutMs + MARGIN_MS,
  // upscale: sharp runs in-process, should finish in a few seconds
  upscale: 30_000 + MARGIN_MS,
  // fallback if caller doesn't specify
  default: 2 * MARGIN_MS,
};

// Longest hold TTL across all operations — used by the global background sweep
// so it never expires a legitimate long-running rembg hold prematurely.
export const MAX_HOLD_TTL = Math.max(HOLD_TTL.generate, HOLD_TTL.rembg, HOLD_TTL.upscale);

// A CreditError carries the user's real current balance so the frontend
// can re-sync its credit display without an extra round-trip.
class CreditError extends HttpError {
  constructor(status, message, credits) {
    super(status, message);
    this.credits = credits;
  }
}

/**
 * Remove holds older than ttlMs for a single user (or all users if userId is
 * null). Safe to call at any time — never touches credits, only holds.
 * Always resolves; logs but never throws so callers don't need try/catch.
 */
export async function clearStaleHolds(userId = null, ttlMs = HOLD_TTL.default) {
  try {
    const cutoff = new Date(Date.now() - ttlMs);
    const filter = userId ? { _id: userId } : {};
    const result = await User.updateMany(
      filter,
      { $pull: { holds: { at: { $lt: cutoff } } } },
    );
    if (result.modifiedCount > 0) {
      console.log(
        `[credits] cleared stale holds  userId=${userId ?? 'ALL'}` +
        `  ttlMs=${ttlMs}  modifiedDocs=${result.modifiedCount}`,
      );
    }
  } catch (err) {
    // Log but never propagate — stale-hold cleanup is best-effort.
    console.error('[credits] clearStaleHolds error:', err.message);
  }
}

/**
 * Force-clear ALL holds for a specific user regardless of age.
 * Used by the /credits/unlock endpoint so a user can self-recover from a
 * stuck lock without waiting for the TTL.
 * Returns the user's current credit balance.
 */
export async function forceUnlockHolds(userId) {
  const user = await User.findOneAndUpdate(
    { _id: userId },
    { $set: { holds: [] } },
    { new: true },
  );
  if (!user) throw new HttpError(404, 'User not found');
  console.log(`[credits] force-unlocked all holds  userId=${userId}  credits=${user.credits}`);
  return user.credits;
}

/**
 * Runs an AI task and charges 1 credit only if it succeeds.
 *
 * A "hold" is placed atomically before the task runs so parallel requests
 * cannot spend the same credit twice. The hold is ALWAYS released in a
 * finally block — on success, on error, and on timeout.
 *
 * @param {string} userId
 * @param {Function} task   async function that does the AI work and returns a value
 * @param {number}  ttlMs   how long this hold should be considered "active"
 *                          (use HOLD_TTL.generate / HOLD_TTL.rembg / HOLD_TTL.upscale)
 */
export async function withCredit(userId, task, ttlMs = HOLD_TTL.default) {
  // 1. Sweep the user's own stale holds before checking balance.
  //    This is the safety net for a previous crashed/timed-out request.
  await clearStaleHolds(userId, ttlMs);

  // 2. Atomically place a hold (requires credits > active holds).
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
        'Your remaining credits are in use. Wait for the current action to finish, ' +
        'or click "Unlock credits" if the previous request got stuck.',
        balance,
      );
    }
    throw new CreditError(402, 'You are out of credits', 0);
  }

  // 3. Run the task, track success/failure explicitly so the finally block
  //    knows what to do with the hold.
  let taskResult;
  let taskError;
  let succeeded = false;

  try {
    taskResult = await task();
    succeeded = true;
  } catch (err) {
    taskError = err;
  } finally {
    // 4. ALWAYS release the hold here — success, error, abort, or any other path.
    //    Each DB call is wrapped in its own try/catch so a transient MongoDB
    //    error inside finally cannot swallow the original taskError or leak holds.
    if (succeeded) {
      try {
        const user = await User.findOneAndUpdate(
          { _id: userId, credits: { $gt: 0 } },
          { $inc: { credits: -1 }, $pull: { holds: { id: holdId } } },
          { new: true },
        );
        if (!user) {
          // Edge case: credits drained between hold-check and deduction.
          taskError = new CreditError(402, 'You are out of credits', 0);
          succeeded = false;
          // Hold was already released by the update above even though it found no doc.
          // Run an explicit cleanup just in case the $pull didn't fire.
          await User.updateOne({ _id: userId }, { $pull: { holds: { id: holdId } } })
            .catch((e) => console.error('[credits] hold cleanup error (edge):', e.message));
        } else {
          taskResult = { result: taskResult, credits: user.credits };
        }
      } catch (finallyErr) {
        console.error('[credits] deduct+release error (will retry hold removal):', finallyErr.message);
        // Attempt a bare hold removal so at minimum the lock doesn't stay.
        await User.updateOne({ _id: userId }, { $pull: { holds: { id: holdId } } })
          .catch((e) => console.error('[credits] hold cleanup error (retry):', e.message));
        // Propagate the deduction error rather than the original success.
        taskError = new HttpError(500, 'Credit deduction failed after successful operation. Please contact support.');
        succeeded = false;
      }
    } else {
      // Task failed — release hold without touching credits.
      try {
        await User.updateOne({ _id: userId }, { $pull: { holds: { id: holdId } } });
      } catch (finallyErr) {
        // Log — TTL sweep will catch it next time.
        console.error('[credits] hold release error on failure (TTL will clean up):', finallyErr.message);
      }
    }
  }

  if (!succeeded) throw taskError;
  return taskResult;
}
