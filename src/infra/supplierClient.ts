import { z } from 'zod';
import type { SupplierHotel } from '../domain/hotel';

// A supplier is outside our control, so its response is untrusted input.
const rowSchema = z.object({
  hotelId: z.string().min(1),
  name: z.string().trim().min(1),
  price: z.number().positive(), // zod rejects NaN and Infinity as well
  city: z.string().trim().min(1),
  commissionPct: z.number().min(0).max(100),
});

export class SupplierError extends Error {
  constructor(
    message: string,
    /** false = asking again cannot help (our request or their contract is wrong). */
    readonly retryable: boolean,
  ) {
    super(message);
    this.name = 'SupplierError';
  }
}

export interface SupplierResponse {
  hotels: SupplierHotel[];
  skippedRows: number;
}

/** One HTTP attempt, no retries: Temporal owns retries, and /health wants none. */
export async function fetchHotels(baseUrl: string, city: string, timeoutMs: number): Promise<SupplierResponse> {
  const url = new URL(baseUrl);
  url.searchParams.set('city', city); // encodes the value, unlike string concatenation

  let body: unknown;
  try {
    // fetch has no default timeout worth relying on; a hung supplier must not hang us.
    const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) {
      // 4xx will fail the same way again, except "timeout" and "too many requests".
      const retryable = res.status >= 500 || res.status === 408 || res.status === 429;
      throw new SupplierError(`supplier responded ${res.status}`, retryable);
    }
    body = await res.json();
  } catch (err) {
    if (err instanceof SupplierError) throw err;
    // Network error, timeout or truncated JSON: usually temporary.
    throw new SupplierError(`supplier request failed: ${(err as Error).message}`, true);
  }

  if (!Array.isArray(body)) throw new SupplierError('supplier response is not an array', false);

  // Drop bad rows one by one: one broken hotel should not hide all the good ones.
  const hotels = body.flatMap((row) => {
    const parsed = rowSchema.safeParse(row);
    return parsed.success && parsed.data.city.toLowerCase() === city ? [parsed.data] : [];
  });
  // But if nothing survives, something is wrong: report it, do not show "no hotels".
  if (body.length > 0 && hotels.length === 0) throw new SupplierError('supplier returned no usable rows', false);

  return { hotels, skippedRows: body.length - hotels.length };
}
