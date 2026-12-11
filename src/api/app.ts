import { randomUUID } from 'node:crypto';
import express, { type Express } from 'express';
import type { Logger } from 'pino';
import pinoHttp from 'pino-http';
import type { HealthChecks } from './health';
import type { SearchHotels } from './hotelSearchService';
import { errorHandler, notFound } from './middleware/errorHandler';
import { healthRoutes } from './routes/health';
import { hotelRoutes } from './routes/hotels';
import { supplierRoutes } from './routes/suppliers';

export interface AppDeps {
  searchHotels: SearchHotels;
  healthChecks: HealthChecks;
  enableMockControls: boolean;
  logger: Logger;
}

// Builds the app without opening a port or any connection, so tests can pass
// fakes. (Roughly what AppModule + TestingModule give you in Nest.)
export function createApp(deps: AppDeps): Express {
  const app = express();
  app.disable('x-powered-by'); // do not advertise the framework

  // Order matters: Express runs middleware top to bottom.
  app.use(
    pinoHttp({
      logger: deps.logger,
      // One ID per request, returned to the client, to find its log lines later.
      genReqId: (req, res) => {
        const given = req.headers['x-request-id'];
        const id = typeof given === 'string' && /^[\w-]{1,64}$/.test(given) ? given : randomUUID();
        res.setHeader('X-Request-Id', id);
        return id;
      },
    }),
  );
  app.use('/api', hotelRoutes(deps.searchHotels));
  app.use(supplierRoutes(deps.enableMockControls));
  app.use(healthRoutes(deps.healthChecks));
  app.use(notFound); // reached only if nothing above answered
  app.use(errorHandler); // must be last

  return app;
}
