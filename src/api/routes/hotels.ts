import { Router } from 'express';
import type { SearchHotels } from '../hotelSearchService';
import { hotelQuerySchema } from '../validation';

// A Router is Express's version of a Nest controller. Dependencies come in as
// arguments, which is manual dependency injection.
export function hotelRoutes(searchHotels: SearchHotels): Router {
  const router = Router();

  // Express 5 forwards a rejected promise to the error handler on its own, so no
  // try/catch is needed here (Express 4 would have left the request hanging).
  router.get('/hotels', async (req, res) => {
    const query = hotelQuerySchema.parse(req.query);
    const { hotels, failedSuppliers } = await searchHotels(query);

    // The assignment fixes the body as a plain array, so "this list is partial"
    // travels in a header instead of changing the response shape.
    if (failedSuppliers.length > 0) res.set('X-Degraded-Suppliers', failedSuppliers.join(', '));
    res.json(hotels);
  });

  return router;
}
