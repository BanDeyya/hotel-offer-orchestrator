import { DefaultLogger, NativeConnection, Runtime, Worker } from '@temporalio/worker';
import { config } from './config';
import { HotelRepository } from './infra/hotelRepository';
import { createRedis } from './infra/redis';
import { logger } from './logger';
import { createActivities } from './temporal/activities';
import { TASK_QUEUE } from './temporal/shared';

// A separate process from the API: each can be scaled or restarted on its own,
// and slow activities cannot block incoming HTTP requests.
async function main(): Promise<void> {
  // Send the SDK's activity and workflow logs through pino, so the worker writes
  // the same JSON lines as the API. Must run before any connection is made.
  Runtime.install({
    logger: new DefaultLogger('INFO', ({ level, message, meta }) => {
      logger[level.toLowerCase() as Lowercase<typeof level>](meta ?? {}, message);
    }),
  });
  const redis = createRedis(config.REDIS_URL);
  const connection = await NativeConnection.connect({ address: config.TEMPORAL_ADDRESS });

  try {
    const worker = await Worker.create({
      connection,
      taskQueue: TASK_QUEUE,
      workflowsPath: require.resolve('./temporal/workflows'),
      activities: createActivities({
        supplierUrls: { supplierA: config.SUPPLIER_A_URL, supplierB: config.SUPPLIER_B_URL },
        supplierTimeoutMs: config.SUPPLIER_TIMEOUT_MS,
        repository: new HotelRepository(redis, config.HOTELS_TTL_SECONDS),
      }),
    });
    logger.info({ taskQueue: TASK_QUEUE }, 'worker started');
    // Resolves after SIGINT/SIGTERM, once running activities have finished.
    await worker.run();
  } finally {
    await connection.close();
    redis.disconnect();
  }
}

main().catch((err) => {
  logger.fatal({ err }, 'worker crashed');
  process.exit(1); // let Docker restart it
});
