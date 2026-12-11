import { Router } from 'express';
import { checkHealth, type HealthChecks } from '../health';

export function healthRoutes(checks: HealthChecks): Router {
  const router = Router();

  // Liveness: "is this process able to answer?". Docker uses this one, because
  // restarting our container cannot fix a supplier outage.
  router.get('/health/live', (_req, res) => {
    res.json({ status: 'ok' });
  });

  router.get('/health', async (_req, res) => {
    const report = await checkHealth(checks);
    res.status(report.status === 'down' ? 503 : 200).json(report);
  });

  return router;
}
