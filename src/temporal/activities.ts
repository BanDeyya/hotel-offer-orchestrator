import { log } from '@temporalio/activity';
import { ApplicationFailure } from '@temporalio/common';
import { SUPPLIER_NAMES, type HotelOffer, type PriceRange, type SupplierHotel, type SupplierId } from '../domain/hotel';
import type { HotelRepository } from '../infra/hotelRepository';
import { fetchHotels, SupplierError } from '../infra/supplierClient';

export interface ActivityDeps {
  supplierUrls: Record<SupplierId, string>;
  supplierTimeoutMs: number;
  repository: Pick<HotelRepository, 'saveAndFilter'>;
}

// Activities are where all I/O happens. They are built from a factory so the
// dependencies can be swapped in tests (what Nest does with providers).
export function createActivities(deps: ActivityDeps) {
  return {
    async fetchSupplierHotels(supplier: SupplierId, city: string): Promise<SupplierHotel[]> {
      try {
        const { hotels, skippedRows } = await fetchHotels(deps.supplierUrls[supplier], city, deps.supplierTimeoutMs);
        if (skippedRows > 0) log.warn('skipped invalid supplier rows', { supplier, city, skippedRows });
        log.info('supplier responded', { supplier, city, count: hotels.length });
        return hotels;
      } catch (err) {
        log.warn('supplier call failed', { supplier: SUPPLIER_NAMES[supplier], city, error: (err as Error).message });
        // Tell Temporal not to waste retries on an error that cannot succeed.
        if (err instanceof SupplierError && !err.retryable) {
          throw ApplicationFailure.nonRetryable(err.message, 'SupplierRejected');
        }
        throw err; // anything else is retried by the policy in workflows.ts
      }
    },

    async saveAndFilterHotels(city: string, hotels: HotelOffer[], range: PriceRange): Promise<HotelOffer[]> {
      return deps.repository.saveAndFilter(city, hotels, range);
    },
  };
}

export type Activities = ReturnType<typeof createActivities>;
