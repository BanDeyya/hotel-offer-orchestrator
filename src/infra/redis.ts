import Redis from 'ioredis';
import { logger } from '../logger';

export function createRedis(url: string): Redis {
  // Fail a command quickly when Redis is down. The default (20 retries) would
  // keep requests hanging; retrying is Temporal's job in this app.
  const redis = new Redis(url, { maxRetriesPerRequest: 1, commandTimeout: 1000 });
  // Without an 'error' listener ioredis prints "Unhandled error event" noise.
  redis.on('error', (err) => logger.warn({ err: err.message }, 'redis connection error'));
  return redis;
}
