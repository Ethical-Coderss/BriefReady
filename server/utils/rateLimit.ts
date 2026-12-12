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
 * Uses req.ip. That is the socket address until the app enables trust proxy.
 */
export function rateLimit(options: RateLimitOptions) {
  const buckets = new Map<string, Bucket>();

  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    // req.ip is the socket address unless TRUST_PROXY is enabled on the app.
    // With trust proxy on, Express takes the client from X-Forwarded-For.
    const key = req.ip || req.socket.remoteAddress || 'unknown';
    if (!buckets.has(key) && buckets.size >= 5_000) {
      for (const [key, bucket] of buckets) {
        if (bucket.reset <= now) buckets.delete(key);
      }
      // Bound memory if many distinct source addresses are active at once.
      if (buckets.size >= 5_000) {
        const oldest = buckets.keys().next().value as string | undefined;
        if (oldest) buckets.delete(oldest);
      }
    }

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
