import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import express from 'express';
import { env } from './config/env.js';
import { createHealthRouter } from './routes/health.routes.js';
import { logger } from './utils/logger.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const clientDistPath = path.resolve(__dirname, '../../client/dist');
const clientIndexHtml = path.join(clientDistPath, 'index.html');

export const createApp = ({ getReadiness } = {}) => {
  const app = express();
  const hasClientBuild = fs.existsSync(clientIndexHtml);

  const resolvedReadiness = () => {
    if (env.isProduction && !hasClientBuild) {
      return { ready: false, reason: 'frontend_missing' };
    }
    return typeof getReadiness === 'function'
      ? getReadiness()
      : { ready: true, reason: 'ok' };
  };

  app.use(
    cors({
      origin: env.clientOrigins,
      credentials: true,
    })
  );
  app.use(express.json());

  // Readiness & health endpoints (preserve /api/health and expose /health)
  const healthRouter = createHealthRouter(resolvedReadiness);
  app.use(healthRouter);
  app.use('/api', healthRouter);

  // Serve React production build when available
  if (hasClientBuild) {
    app.use(express.static(clientDistPath));

    app.use((req, res, next) => {
      if (
        req.method === 'GET' &&
        !req.path.startsWith('/api') &&
        !req.path.startsWith('/socket.io') &&
        req.path !== '/health'
      ) {
        return res.sendFile(clientIndexHtml, (err) => {
          if (err) {
            logger.error('Failed to serve React index.html', { error: err.message });
            if (!res.headersSent) {
              res.status(500).json({ error: 'Unable to load application.' });
            }
          }
        });
      }
      return next();
    });

    logger.info('Serving static client build', { path: clientDistPath });
  } else {
    logger.warn('React production build not found', { expectedPath: clientIndexHtml });
    app.get('/', (_req, res) => {
      res.status(env.isProduction ? 503 : 200).json({
        message:
          'skribbl-clone server is running. Build the client (npm run build) to serve the frontend here.',
      });
    });
  }

  app.use((err, _req, res, _next) => {
    logger.error('Unhandled Express error', { error: err?.message || 'Unknown error' });
    if (res.headersSent) return;
    res.status(500).json({ error: 'Internal server error.' });
  });

  return app;
};
