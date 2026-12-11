import path from 'node:path';
import express from 'express';
import { assertLiveConfig, env } from './config/env';
import { projectRoutes } from './routes/project.routes';
import { errorHandler } from './utils/errorHandler';
import { rateLimit } from './utils/rateLimit';

export function createApp(): express.Express {
  const app = express();
  app.disable('x-powered-by');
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
    app.listen(env.port, () => {
      console.log(`[briefready] listening on http://localhost:${env.port} (${env.mockMode ? 'mock' : `live: ${env.model}`} mode)`);
    });
  } catch (error) {
    console.error('[briefready] startup failed:', error instanceof Error ? error.message : error);
    process.exit(1);
  }
}
