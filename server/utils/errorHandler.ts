import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env';

export class AppError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class ValidationError extends AppError {
  constructor(message: string) {
    super(400, 'VALIDATION_ERROR', message);
  }
}

export class NotFoundError extends AppError {
  constructor(message: string) {
    super(404, 'NOT_FOUND', message);
  }
}

export class ConflictError extends AppError {
  constructor(message: string) {
    super(409, 'CONFLICT', message);
  }
}

export class GeminiRequestError extends AppError {
  constructor(message: string, public readonly upstreamStatus?: number) {
    super(502, 'GEMINI_ERROR', message);
  }
}

export class QuotaExceededError extends AppError {
  constructor(message = 'Gemini free-tier quota or rate limit reached. Wait and retry, or check your usage at https://aistudio.google.com/app/apikey.') {
    super(429, 'QUOTA_EXCEEDED', message);
  }
}

// Express 4 does not forward rejected promises, so route handlers use this.
export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>
) {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

function redact(text: string): string {
  try {
    const key = env.apiKey;
    if (key) return text.split(key).join('[redacted]');
  } catch {
    // Invalid configuration should not hide the original failure.
  }
  return text;
}

function isInvalidJson(err: unknown): boolean {
  if (!(err instanceof SyntaxError)) return false;
  const typed = err as SyntaxError & { type?: string; status?: number };
  return typed.type === 'entity.parse.failed' || typed.status === 400;
}

function isTooLarge(err: unknown): boolean {
  const typed = err as { type?: string; status?: number };
  return typed?.type === 'entity.too.large' || typed?.status === 413;
}

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      error: { code: err.code, message: redact(err.message) }
    });
    return;
  }

  if (isInvalidJson(err)) {
    res.status(400).json({
      error: { code: 'VALIDATION_ERROR', message: 'Request body must be valid JSON.' }
    });
    return;
  }

  if (isTooLarge(err)) {
    res.status(413).json({
      error: { code: 'PAYLOAD_TOO_LARGE', message: 'Request body is too large.' }
    });
    return;
  }

  const detail = err instanceof Error ? err.stack ?? err.message : 'Unexpected error';
  console.error('[briefready] unexpected error:', redact(detail));
  res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Unexpected server error.' } });
}
