import path from 'node:path';
import express from 'express';
import { assertLiveConfig, env } from './config/env';
import { projectRoutes } from './routes/project.routes';
import { errorHandler } from './utils/errorHandler';
import { rateLimit } from './utils/rateLimit';

function readGenerationCap(): number {
  const raw = process.env.GENERATION_RATE_LIMIT?.trim();
  if (!raw) return 12;
  if (!/^\d+$/.test(raw)) return 12;
  const value = Number(raw);
  if (value < 1 || value > 600) return 12;
  return value;
}

export function createApp(): express.Express {
  const app = express();
  app.disable('x-powered-by');
  // Enable only behind a host that overwrites X-Forwarded-For (one proxy hop).
  if (process.env.TRUST_PROXY === '1' || process.env.TRUST_PROXY === 'true') {
    app.set('trust proxy', 1);
  }
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    next();
  });
  app.use(express.json({ limit: '256kb' }));

  app.get('/health', (_req, res) => {
    res.json({
      status: 'ok',
      mode: env.mockMode ? 'mock' : 'live',
      model: env.mockMode ? null : env.model
    });
  });

  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  app.use('/api/project', rateLimit({ limit: 60, windowMs: 60_000 }));
  // Review and analyse are the calls that can spend several Gemini requests.
  // A separate cap stops one address from exhausting a public quota.
  const generationCap = readGenerationCap();
  const generationLimiter = rateLimit({ limit: generationCap, windowMs: 60_000 });
  app.use('/api/project', (req, res, next) => {
    if (req.method === 'POST' && (req.path === '/review' || req.path === '/analyse')) {
      generationLimiter(req, res, next);
      return;
    }
    next();
  });
  app.use('/api/project', projectRoutes);

  // React dashboard, built by Vite into dist/public.
  app.use(express.static(path.join(__dirname, 'public')));

  app.use((req, res) => {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: `No route ${req.method} ${req.path}` } });
  });
  app.use(errorHandler);
  return app;
}

if (require.main === module) {
  try {
    assertLiveConfig();
    const app = createApp();
    app.listen(env.port, '0.0.0.0', () => {
      console.log(`[briefready] listening on http://0.0.0.0:${env.port} (${env.mockMode ? 'mock' : `live: ${env.model}`} mode)`);
    });
  } catch (error) {
    console.error('[briefready] startup failed:', error instanceof Error ? error.message : error);
    process.exit(1);
  }
}
