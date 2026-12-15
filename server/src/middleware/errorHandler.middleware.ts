import type { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import { AppError, ValidationError } from '../utils/errors.js';
import { logger } from '../utils/logger.js';

export function errorHandler(
  err: Error,
  req: Request,
  res: Response,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  _next: NextFunction
): void {
  logger.error(`API Error on [${req.method}] ${req.path}: ${err.message}`, {
    stack: err.stack,
    ip: req.ip,
  });

  // Zod validation errors → 400 with clean field-level messages
  if (err instanceof ZodError) {
    const formatted = err.issues.map((i) => ({
      field: i.path.join('.'),
      message: i.message,
    }));
    const firstMessage = formatted.map((f) => `${f.field ? f.field + ': ' : ''}${f.message}`).join('; ');
    res.status(400).json({
      status: 'error',
      message: firstMessage || 'Validation failed.',
      errors: formatted,
    });
    return;
  }

  if (err instanceof ValidationError) {
    res.status(err.statusCode).json({
      status: 'error',
      message: err.message,
      errors: err.errors,
    });
    return;
  }

  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      status: 'error',
      message: err.message,
    });
    return;
  }

  // Fallback for unhandled unexpected errors
  res.status(500).json({
    status: 'error',
    message: process.env.NODE_ENV === 'production' ? 'Internal server error' : err.message,
  });
}
