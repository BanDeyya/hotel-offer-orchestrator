import type { ErrorRequestHandler, RequestHandler } from 'express';
import { ZodError } from 'zod';
import { AppError } from '../errors';

export const notFound: RequestHandler = (_req, res) => {
  res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Route not found' } });
};

// Express knows this is an error handler only because it has FOUR arguments, so
// `next` must stay even when unused. (Nest equivalent: an ExceptionFilter.)
export const errorHandler: ErrorRequestHandler = (err, req, res, next) => {
  if (res.headersSent) return next(err);

  if (err instanceof ZodError) {
    const message = err.issues.map((i) => `${i.path.join('.') || 'request'} ${i.message}`).join('; ');
    res.status(400).json({ error: { code: 'INVALID_REQUEST', message } });
    return;
  }
  if (err instanceof AppError) {
    if (err.status >= 500) req.log.warn({ err }, err.message);
    res.status(err.status).json({ error: { code: err.code, message: err.message } });
    return;
  }
  // express.json() marks bad input with a 4xx status.
  if (typeof err?.status === 'number' && err.status >= 400 && err.status < 500) {
    res.status(err.status).json({ error: { code: 'INVALID_REQUEST', message: 'Request body could not be read' } });
    return;
  }
  // Unknown error: log everything, reveal nothing.
  req.log.error({ err }, 'unhandled error');
  res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Something went wrong' } });
};
