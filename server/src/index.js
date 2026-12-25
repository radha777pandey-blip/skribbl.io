import http from 'node:http';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { createSocketServer } from './socket/index.js';
import { logger } from './utils/logger.js';

const HOST = '0.0.0.0';
let serverReady = false;
let shutdownReason = null;

const app = createApp({
  getReadiness: () => ({
    ready: serverReady,
    reason: shutdownReason ?? (serverReady ? 'ok' : 'starting'),
  }),
});

const httpServer = http.createServer(app);

// Keep-alive timeouts above Render's reverse-proxy timeout prevent intermittent 502 drops.
httpServer.keepAliveTimeout = 120000;
httpServer.headersTimeout = 121000;

const io = createSocketServer(httpServer);

httpServer.on('error', (err) => {
  serverReady = false;
  logger.error('HTTP server failed to start', {
    code: err.code,
    message: err.message,
    host: HOST,
    port: env.port,
  });
  process.exit(1);
});

httpServer.listen(env.port, HOST, () => {
  serverReady = true;
  logger.info(`Server listening on http://${HOST}:${env.port}`, {
    env: env.nodeEnv,
    allowedOrigins: env.clientOrigins,
  });
});

let shuttingDown = false;
const shutdown = (signal) => {
  if (shuttingDown) return;
  shuttingDown = true;
  serverReady = false;
  shutdownReason = 'shutting_down';
  logger.info(`Received ${signal}, shutting down gracefully...`);

  const forceTimer = setTimeout(() => {
    logger.warn('Forced shutdown after timeout');
    process.exit(0);
  }, 10000);
  forceTimer.unref();

  io.close(() => {
    httpServer.close(() => {
      clearTimeout(forceTimer);
      process.exit(0);
    });
  });
};

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

process.on('uncaughtException', (err) => {
  logger.error('Uncaught exception', { error: err?.message, stack: err?.stack });
  shutdown('uncaughtException');
});

process.on('unhandledRejection', (reason) => {
  logger.error('Unhandled promise rejection', {
    error: reason instanceof Error ? reason.message : String(reason),
  });
});
