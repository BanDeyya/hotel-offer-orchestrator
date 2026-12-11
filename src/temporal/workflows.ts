// WORKFLOW CODE MUST BE DETERMINISTIC. After a crash Temporal re-runs this
// function and feeds it the recorded activity results, so it must take the same
// path again: no HTTP, Redis, files or env here. Only activities do that.
import { ApplicationFailure, isCancellation, log, proxyActivities } from '@temporalio/workflow';
import { SUPPLIER_IDS, SUPPLIER_NAMES, type HotelSearchInput, type HotelSearchResult } from '../domain/hotel';
import { selectBestOffers, type SupplierResult } from '../domain/selectBestOffers';
import type { Activities } from './activities'; // type only: no activity code in the sandbox
import { ALL_SUPPLIERS_FAILED } from './shared';

// A traveller is waiting, so retries are few and fast.
const { fetchSupplierHotels } = proxyActivities<Activities>({
  startToCloseTimeout: '3s', // one attempt
  scheduleToCloseTimeout: '8s', // all attempts and the waits between them
  retry: { initialInterval: '200ms', backoffCoefficient: 2, maximumAttempts: 3 },
});

const { saveAndFilterHotels } = proxyActivities<Activities>({
  startToCloseTimeout: '3s',
  scheduleToCloseTimeout: '5s',
  retry: { initialInterval: '100ms', maximumAttempts: 3 },
});

export async function hotelSearchWorkflow(input: HotelSearchInput): Promise<HotelSearchResult> {
  const { city, minPrice, maxPrice } = input;

  // Both calls start together, so we wait for the slower one, not the sum.
  // allSettled, not all: one dead supplier must not throw away the other's hotels.
  const settled = await Promise.allSettled(SUPPLIER_IDS.map((id) => fetchSupplierHotels(id, city)));

  const succeeded: SupplierResult[] = [];
  const failedSuppliers: string[] = [];
  settled.forEach((outcome, i) => {
    const supplier = SUPPLIER_NAMES[SUPPLIER_IDS[i]!];
    if (outcome.status === 'fulfilled') {
      succeeded.push({ supplier, hotels: outcome.value });
    } else {
      // allSettled would swallow a cancelled workflow; pass that on.
      if (isCancellation(outcome.reason)) throw outcome.reason;
      failedSuppliers.push(supplier);
      log.warn('continuing without supplier', { supplier, city });
    }
  });

  // "Both are down" is an error, not an empty list. Failing here also keeps the
  // previous Redis data from being overwritten with nothing.
  if (succeeded.length === 0) {
    throw ApplicationFailure.nonRetryable('all suppliers failed', ALL_SUPPLIERS_FAILED);
  }

  const hotels = await saveAndFilterHotels(city, selectBestOffers(succeeded), { minPrice, maxPrice });
  return { hotels, failedSuppliers };
}
