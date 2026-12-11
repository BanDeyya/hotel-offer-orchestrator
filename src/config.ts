import { z } from 'zod';

// Read and validate the environment once, at startup. A typo then crashes the
// process immediately with a clear message instead of failing on some request.
// (Nest equivalent: ConfigModule with a validation schema.)
const schema = z.object({
  PORT: z.coerce.number().int().positive().default(3000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'silent']).default('info'),
  REDIS_URL: z.url().default('redis://localhost:6379'),
  TEMPORAL_ADDRESS: z.string().min(1).default('localhost:7233'),
  SUPPLIER_A_URL: z.url().default('http://localhost:3000/supplierA/hotels'),
  SUPPLIER_B_URL: z.url().default('http://localhost:3000/supplierB/hotels'),
  // Capped below the 3s activity timeout (see workflows.ts), so the HTTP error wins.
  SUPPLIER_TIMEOUT_MS: z.coerce.number().int().positive().max(2500).default(2000),
  HOTELS_TTL_SECONDS: z.coerce.number().int().positive().default(300),
  // Off by default: a switch that can take a supplier down must be opted into.
  // Not z.coerce.boolean(), which would read the string "false" as true.
  ENABLE_MOCK_CONTROLS: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),
});

export const config = schema.parse(process.env);
export type Config = typeof config;
