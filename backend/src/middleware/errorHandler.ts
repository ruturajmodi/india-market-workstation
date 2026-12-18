import { NextFunction, Request, Response } from 'express';

export function errorHandler(
  err: Error,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  const message = err.message || 'Internal server error';
  const statusCode = message.includes('not configured') || message.includes('disabled') ? 503 : 500;

  res.status(statusCode).json({
    ok: false,
    error: statusCode === 503 ? 'PROVIDER_UNAVAILABLE' : 'INTERNAL_ERROR',
    message,
    timestamp: new Date().toISOString(),
  });
}
