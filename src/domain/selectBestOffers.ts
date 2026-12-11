import type { HotelOffer, SupplierHotel } from './hotel';

export interface SupplierResult {
  supplier: string;
  hotels: SupplierHotel[];
}

// Suppliers do not share a hotel ID, so the name is the only join key (as the
// assignment asks). "Holtin", " holtin " and "HOLTIN" must count as one hotel.
const tidy = (name: string) => name.normalize('NFKC').trim().replace(/\s+/g, ' ');
// Lower-casing is only for matching; the traveller sees the tidied original.
const dedupeKey = (name: string) => tidy(name).toLowerCase();

// Cheaper wins. On equal price the higher commission wins because the platform
// earns more at no extra cost to the traveller. On a full tie the first one
// stays, so the same input always gives the same output (Temporal needs that).
function isBetter(candidate: HotelOffer, current: HotelOffer): boolean {
  if (candidate.price !== current.price) return candidate.price < current.price;
  return candidate.commissionPct > current.commissionPct;
}

/**
 * Pure function: no I/O, clock or randomness. That makes it safe to call inside
 * the workflow and trivial to unit test.
 */
export function selectBestOffers(results: SupplierResult[]): HotelOffer[] {
  // A Map gives one pass, O(n), instead of comparing every A row with every B row.
  const best = new Map<string, HotelOffer>();

  for (const { supplier, hotels } of results) {
    for (const hotel of hotels) {
      const key = dedupeKey(hotel.name);
      const offer: HotelOffer = {
        name: tidy(hotel.name),
        price: hotel.price,
        supplier,
        commissionPct: hotel.commissionPct,
      };
      const current = best.get(key);
      if (!current || isBetter(offer, current)) best.set(key, offer);
    }
  }

  return [...best.values()];
}
