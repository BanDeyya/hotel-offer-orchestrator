// Names both sides must agree on. A mismatch does not throw: the workflow just
// waits forever for a worker, so they live in one place.
export const TASK_QUEUE = 'hotel-search';
export const ALL_SUPPLIERS_FAILED = 'AllSuppliersFailed';
export const SEARCH_TIMEOUT_MS = 15_000;
