import pino from 'pino';
import { config } from './config';

// JSON logs: one object per line, so CloudWatch or any log tool can filter by field.
export const logger = pino({ level: config.LOG_LEVEL });
