import { HttpError } from './errors.js';

// Minimal in-memory rate limiter (per process).
// Use a shared store (Redis, etc.) if you run multiple instances.
export function rateLimit({ windowMs, max }) {
  const hits = new Map();
  return (req, res, next) => {
    const now = Date.now();
    // Prevent unbounded memory growth under heavy traffic.
    if (hits.size > 10_000) hits.clear();
    const entry = hits.get(req.ip);
    if (!entry || now > entry.reset) {
      hits.set(req.ip, { count: 1, reset: now + windowMs });
    } else if (++entry.count > max) {
      // Use next(err) instead of throw so Express catches it reliably
      // regardless of whether the middleware runs synchronously or not.
      res.set('Retry-After', String(Math.ceil((entry.reset - now) / 1000)));
      return next(new HttpError(429, 'Too many requests — please wait a moment and try again.'));
    }
    next();
  };
}
