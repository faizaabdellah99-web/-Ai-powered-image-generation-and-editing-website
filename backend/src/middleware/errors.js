export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Express 5 forwards rejected promises automatically, so routes only need
// try/catch when they must guard against headers already being sent.
export function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);

  let status = err.status || err.statusCode || 500;
  let message = err.message;

  if (err.name === 'MulterError') {
    status = 400;
    message = err.code === 'LIMIT_FILE_SIZE' ? 'Image must be 10 MB or smaller' : 'Invalid upload';
  } else if (err.name === 'ValidationError') {
    status = 400;
  }

  if (status >= 500) console.error(err);

  // 429 — tell the client how long to wait before retrying.
  if (status === 429) res.set('Retry-After', '60');

  const body = { error: status === 500 ? 'Something went wrong' : message };

  // CreditError carries the real balance so the frontend can re-sync credits
  // without a separate /auth/me round-trip.
  if (typeof err.credits === 'number') body.credits = err.credits;

  res.status(status).json(body);
}
