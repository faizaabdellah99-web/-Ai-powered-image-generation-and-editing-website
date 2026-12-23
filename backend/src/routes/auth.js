import { Router } from 'express';
import bcrypt from 'bcryptjs';
import User from '../models/User.js';
import { requireAuth, signToken } from '../middleware/auth.js';
import { rateLimit } from '../middleware/rateLimit.js';
import { HttpError } from '../middleware/errors.js';

const router = Router();
const limiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 30 });
const publicUser = (u) => ({ id: String(u._id), name: u.name, email: u.email, credits: u.credits });
const str = (v) => (typeof v === 'string' ? v : ''); // blocks query-operator injection

router.post('/register', limiter, async (req, res) => {
  const name = str(req.body?.name).trim();
  const email = str(req.body?.email).trim().toLowerCase();
  const password = str(req.body?.password);
  if (!name || name.length > 60) throw new HttpError(400, 'Enter your name (up to 60 characters).');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, "That doesn't look like a valid email.");
  // bcrypt truncates past 72 bytes.
  if (password.length < 8 || Buffer.byteLength(password) > 72) {
    throw new HttpError(400, 'Use a password between 8 and 72 characters.');
  }
  if (await User.findOne({ email })) throw new HttpError(409, 'An account with that email already exists.');

  let user;
  try {
    user = await User.create({ name, email, passwordHash: await bcrypt.hash(password, 12) });
  } catch (err) {
    if (err.code === 11000) throw new HttpError(409, 'An account with that email already exists.');
    throw err;
  }
  res.status(201).json({ token: signToken(user._id), user: publicUser(user) });
});

router.post('/login', limiter, async (req, res) => {
  const email = str(req.body?.email).trim().toLowerCase();
  const user = await User.findOne({ email }).select('+passwordHash');
  if (!user || !(await bcrypt.compare(str(req.body?.password), user.passwordHash))) {
    throw new HttpError(401, 'Email or password is incorrect.');
  }
  res.json({ token: signToken(user._id), user: publicUser(user) });
});

router.get('/me', requireAuth, (req, res) => res.json({ user: publicUser(req.user) }));

export default router;
