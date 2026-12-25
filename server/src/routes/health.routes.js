import { Router } from 'express';

export const createHealthRouter = (getReadiness) => {
  const router = Router();

  router.get('/health', (_req, res) => {
    const state =
      typeof getReadiness === 'function'
        ? getReadiness()
        : { ready: true, reason: 'ok' };

    if (!state.ready) {
      return res.status(503).json({
        status: state.reason || 'not_ready',
        service: 'skribbl-clone-server',
        timestamp: new Date().toISOString(),
      });
    }

    return res.status(200).json({
      status: 'ok',
      service: 'skribbl-clone-server',
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
    });
  });

  return router;
};

export default createHealthRouter();
