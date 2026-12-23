import http from 'node:http';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { createSocketServer } from './socket/index.js';
import { logger } from './utils/logger.js';

const app = createApp();
const httpServer = http.createServer(app);
createSocketServer(httpServer);

httpServer.listen(env.port, () => {
  logger.info(`Server listening on http://localhost:${env.port}`, {
    env: env.nodeEnv,
    allowedOrigins: env.clientOrigins,
  });
});

const shutdown = (signal) => {
  logger.info(`Received ${signal}, shutting down gracefully...`);
  httpServer.close(() => {
    process.exit(0);
  });
};

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
