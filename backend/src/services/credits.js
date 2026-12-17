import crypto from 'node:crypto';
import User from '../models/User.js';
import { HttpError } from '../middleware/errors.js';

const HOLD_TTL_MS = 5 * 60 * 1000; // must exceed the AI request timeout

/**
 * Runs an AI task and charges 1 credit only if it succeeds.
 * A "hold" is placed atomically first, so parallel requests can't spend the same credit twice.
 */
export async function withCredit(userId, task) {
  await User.updateOne({ _id: userId }, { $pull: { holds: { at: { $lt: new Date(Date.now() - HOLD_TTL_MS) } } } });

  const holdId = crypto.randomUUID();
  const held = await User.findOneAndUpdate(
    { _id: userId, $expr: { $gt: ['$credits', { $size: '$holds' }] } },
    { $push: { holds: { id: holdId, at: new Date() } } },
    { new: true }
  );
  if (!held) {
    const user = await User.findById(userId);
    if (user?.credits > 0) throw new HttpError(409, 'Your remaining credits are in use. Wait for the current action to finish.');
    throw new HttpError(402, 'You are out of credits');
  }

  try {
    const result = await task();
    const user = await User.findOneAndUpdate(
      { _id: userId, credits: { $gt: 0 } },
      { $inc: { credits: -1 }, $pull: { holds: { id: holdId } } },
      { new: true }
    );
    if (!user) throw new HttpError(402, 'You are out of credits');
    return { result, credits: user.credits };
  } catch (err) {
    await User.updateOne({ _id: userId }, { $pull: { holds: { id: holdId } } });
    throw err;
  }
}
