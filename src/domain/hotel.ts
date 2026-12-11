// Pure types and constants only. The workflow sandbox imports this file, so it
// must never import Node APIs or libraries that do I/O.
export const SUPPLIER_IDS = ['supplierA', 'supplierB'] as const;
export type SupplierId = (typeof SUPPLIER_IDS)[number];

export const SUPPLIER_NAMES: Record<SupplierId, string> = {
  supplierA: 'Supplier A',
  supplierB: 'Supplier B',
};

/** One row as a supplier returns it. */
export interface SupplierHotel {
  hotelId: string;
  name: string;
  price: number;
  city: string;
  commissionPct: number;
}

/** One row as our API returns it (the format given in the assignment). */
export interface HotelOffer {
  name: string;
  price: number;
  supplier: string;
  commissionPct: number;
}

export interface PriceRange {
  minPrice?: number;
  maxPrice?: number;
}

export interface HotelSearchInput extends PriceRange {
  city: string;
}

export interface HotelSearchResult {
  hotels: HotelOffer[];
  /** Suppliers that failed even after retries, so the caller knows the list is partial. */
  failedSuppliers: string[];
}
