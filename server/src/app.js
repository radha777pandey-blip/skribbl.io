import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import express from 'express';
import { env } from './config/env.js';
import healthRoutes from './routes/health.routes.js';
import { logger } from './utils/logger.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const clientDistPath = path.resolve(__dirname, '../../client/dist');
const clientIndexHtml = path.join(clientDistPath, 'index.html');

export const createApp = () => {
  const app = express();

  app.use(
    cors({
      origin: env.clientOrigins,
      credentials: true,
    })
  );
  app.use(express.json());

  // API routes
  app.use('/api', healthRoutes);

  // Serve React production build when available
  if (fs.existsSync(clientIndexHtml)) {
    app.use(express.static(clientDistPath));

    app.use((req, res, next) => {
      if (
        req.method === 'GET' &&
        !req.path.startsWith('/api') &&
        !req.path.startsWith('/socket.io')
      ) {
        return res.sendFile(clientIndexHtml);
      }
      return next();
    });

    logger.info('Serving static client build', { path: clientDistPath });
  } else {
    app.get('/', (_req, res) => {
      res.status(200).json({
        message:
          'skribbl-clone server is running. Build the client (npm run build) to serve the frontend here.',
      });
    });
  }

  return app;
};
