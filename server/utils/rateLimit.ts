import type { NextFunction, Request, Response } from 'express';

interface Bucket {
  count: number;
  reset: number;
}

export interface RateLimitOptions {
  limit: number;
  windowMs: number;
}

/**
 * In-memory per-IP limit for the analysis API.
 * Uses the socket address so a client cannot spoof the limit by setting a forwarding header.
 */
export function rateLimit(options: RateLimitOptions) {
  const buckets = new Map<string, Bucket>();

  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    if (buckets.size > 5_000) {
      for (const [key, bucket] of buckets) {
        if (bucket.reset <= now) buckets.delete(key);
      }
    }

    const key = req.socket.remoteAddress || 'unknown';
    const current = buckets.get(key);
    if (!current || current.reset <= now) {
      buckets.set(key, { count: 1, reset: now + options.windowMs });
      next();
      return;
    }

    current.count += 1;
    if (current.count > options.limit) {
      const retryAfter = Math.max(1, Math.ceil((current.reset - now) / 1000));
      res.setHeader('Retry-After', String(retryAfter));
      res.status(429).json({
        error: {
          code: 'RATE_LIMITED',
          message: 'Too many requests. Please wait and try again.'
        }
      });
      return;
    }
    next();
  };
}
