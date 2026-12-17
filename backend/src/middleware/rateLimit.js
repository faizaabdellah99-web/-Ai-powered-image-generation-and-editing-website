import { HttpError } from './errors.js';

// Minimal in-memory limiter (per process). Use a shared store if you run several instances.
export function rateLimit({ windowMs, max }) {
  const hits = new Map();
  return (req, res, next) => {
    const now = Date.now();
    if (hits.size > 10_000) hits.clear();
    const entry = hits.get(req.ip);
    if (!entry || now > entry.reset) hits.set(req.ip, { count: 1, reset: now + windowMs });
    else if (++entry.count > max) throw new HttpError(429, 'Too many attempts, try again later');
    next();
  };
}
