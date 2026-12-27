export class AppError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.statusCode = statusCode;
  }
}

export function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);

  if (err?.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({ error: 'File exceeds the 20 MB upload size limit.' });
  }

  const status = err.statusCode || 500;
  const exposeMessage =
    Boolean(err?.expose) || status < 500 || process.env.NODE_ENV !== 'production';
  const message = exposeMessage
    ? err.message || 'Unexpected server error'
    : 'An internal server error occurred.';

  if (status >= 500) {
    console.error('[ExamAI Error]', err?.message || err);
  }

  res.status(status).json({ error: message });
}
