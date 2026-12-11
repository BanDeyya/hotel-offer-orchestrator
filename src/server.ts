import { Client, Connection } from '@temporalio/client';
import { createApp } from './api/app';
import { createHotelSearch } from './api/hotelSearchService';
import { config } from './config';
import { SUPPLIER_NAMES } from './domain/hotel';
import { createRedis } from './infra/redis';
import { fetchHotels } from './infra/supplierClient';
import { assertWorkerPolling } from './infra/workerHealth';
import { logger } from './logger';

// The composition root: the one place that creates real connections.
// (Nest does this for you in main.ts and its module graph.)
const redis = createRedis(config.REDIS_URL); // the API uses Redis only for /health
// lazy(): the API can start before Temporal is ready and reports it in /health.
const connection = Connection.lazy({ address: config.TEMPORAL_ADDRESS });

// 'delhi' is just a city the probe asks for; any valid answer means "up".
const supplierProbe = (url: string) => () => fetchHotels(url, 'delhi', config.SUPPLIER_TIMEOUT_MS);

const app = createApp({
  searchHotels: createHotelSearch(new Client({ connection })),
  healthChecks: {
    suppliers: {
      [SUPPLIER_NAMES.supplierA]: supplierProbe(config.SUPPLIER_A_URL),
      [SUPPLIER_NAMES.supplierB]: supplierProbe(config.SUPPLIER_B_URL),
    },
    infrastructure: {
      redis: () => redis.ping(),
      temporal: () => connection.withDeadline(Date.now() + 2000, () => connection.healthService.check({})),
      worker: () => assertWorkerPolling(connection),
    },
  },
  enableMockControls: config.ENABLE_MOCK_CONTROLS,
  logger,
});

const server = app.listen(config.PORT, (error) => {
  if (error) {
    logger.fatal({ err: error }, 'could not start server');
    process.exit(1);
  }
  logger.info({ port: config.PORT }, 'api listening');
});

// Docker sends SIGTERM on stop: finish in-flight requests, then close connections.
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, () => {
    logger.info({ signal }, 'shutting down');
    server.close(() => {
      redis.disconnect();
      void connection.close().finally(() => process.exit(0));
    });
    server.closeIdleConnections();
    // Safety net; unref() so this timer alone does not keep the process alive.
    setTimeout(() => process.exit(1), 10_000).unref();
  });
}
