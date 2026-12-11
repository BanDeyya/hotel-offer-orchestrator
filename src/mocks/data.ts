import type { SupplierHotel, SupplierId } from '../domain/hotel';

const row = (hotelId: string, name: string, price: number, city: string, commissionPct: number): SupplierHotel => ({
  hotelId,
  name,
  price,
  city,
  commissionPct,
});

// Hardcoded (the assignment allows it) so results are predictable and testable.
// Each overlap exercises one rule of selectBestOffers.
export const MOCK_HOTELS: Record<SupplierId, SupplierHotel[]> = {
  supplierA: [
    row('a1', 'Holtin', 6000, 'delhi', 10), // B is cheaper
    row('a2', 'Radison', 5900, 'delhi', 13), // A is cheaper
    row('a3', 'Lemon Tree', 4200, 'delhi', 12), // same price, B pays more commission
    row('a4', 'Ibis Aerocity', 3900, 'delhi', 9), // B spells it differently
    row('a5', 'Taj Palace', 11500, 'delhi', 15), // only A
    row('a6', 'Sea View', 7200, 'mumbai', 11),
  ],
  supplierB: [
    row('b1', 'Holtin', 5340, 'delhi', 20),
    row('b2', 'Radison', 6100, 'delhi', 11),
    row('b3', 'Lemon Tree', 4200, 'delhi', 18),
    row('b4', '  ibis  aerocity ', 4100, 'delhi', 14),
    row('b5', 'The Oberoi', 12800, 'delhi', 16), // only B
    row('b6', 'Sea View', 6900, 'mumbai', 14),
  ],
};
