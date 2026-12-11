import express, { Router } from 'express';
import { z } from 'zod';
import { SUPPLIER_IDS, SUPPLIER_NAMES, type SupplierId } from '../../domain/hotel';
import { MOCK_HOTELS } from '../../mocks/data';
import { AppError } from '../errors';

const downSchema = z.object({ down: z.boolean('must be true or false') });

// Stand-ins for two external companies, hosted here because the assignment asks
// for mock endpoints within the service.
export function supplierRoutes(enableControls: boolean): Router {
  const router = Router();
  const down = new Set<SupplierId>(); // in memory: resets on restart, fine for a mock

  for (const id of SUPPLIER_IDS) {
    router.get(`/${id}/hotels`, (req, res) => {
      if (down.has(id)) throw new AppError(503, 'SUPPLIER_DOWN', `${SUPPLIER_NAMES[id]} is down (simulated)`);
      const city = typeof req.query.city === 'string' ? req.query.city.trim().toLowerCase() : undefined;
      res.json(city ? MOCK_HOTELS[id].filter((h) => h.city === city) : MOCK_HOTELS[id]);
    });
  }

  // Lets Postman simulate an outage without restarting containers. Registered
  // only when enabled, so a normal deployment simply returns 404.
  if (enableControls) {
    router.put('/mock/suppliers/:id', express.json(), (req, res) => {
      const id = SUPPLIER_IDS.find((s) => s === req.params.id);
      if (!id) throw new AppError(404, 'UNKNOWN_SUPPLIER', 'Use supplierA or supplierB');
      const body = downSchema.parse(req.body ?? {});
      if (body.down) down.add(id);
      else down.delete(id);
      res.json({ supplier: id, down: body.down });
    });
  }

  return router;
}
