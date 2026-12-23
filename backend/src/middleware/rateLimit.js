import { HttpError } from './errors.js';

// Minimal in-memory rate limiter (per process).
// Use a shared store (Redis etc.) if you run multiple instances.
export function rateLimit({ windowMs, max }) {
  const hits = new Map();
  return (req, res, next) => {
    const now = Date.now();
    if (hits.size > 10_000) hits.clear(); // prevent unbounded growth
    const entry = hits.get(req.ip);
    if (!entry || now > entry.reset) {
      hits.set(req.ip, { count: 1, reset: now + windowMs });
    } else if (++entry.count > max) {
      res.set('Retry-After', String(Math.ceil((entry.reset - now) / 1000)));
      return next(new HttpError(429, 'Too many requests. Slow down a bit and try again.'));
    }
    next();
  };
}
