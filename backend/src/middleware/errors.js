export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Express 5 forwards rejected promises here, so routes don't need try/catch.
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
  res.status(status).json({ error: status === 500 ? 'Something went wrong' : message });
}
