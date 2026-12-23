export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);

  let status = err.status || err.statusCode || 500;
  let message = err.message;

  if (err.name === 'MulterError') {
    status = 400;
    message = err.code === 'LIMIT_FILE_SIZE' ? 'That image is over 10 MB. Try a smaller file.' : "Couldn't upload that file.";
  } else if (err.name === 'ValidationError') {
    status = 400;
  }

  if (status >= 500) console.error(err);
  if (status === 429) res.set('Retry-After', '60');

  const body = { error: status === 500 ? 'Something went wrong on our end. Try again.' : message };
  // Pass balance back on credit errors so the UI stays in sync.
  if (typeof err.credits === 'number') body.credits = err.credits;

  res.status(status).json(body);
}
