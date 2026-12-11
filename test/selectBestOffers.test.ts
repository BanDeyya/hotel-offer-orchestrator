import { describe, expect, it } from 'vitest';
import { selectBestOffers } from '../src/domain/selectBestOffers';

const hotel = (name: string, price: number, commissionPct = 10) => ({
  hotelId: name,
  name,
  price,
  city: 'delhi',
  commissionPct,
});
const run = (a: ReturnType<typeof hotel>[], b: ReturnType<typeof hotel>[]) =>
  selectBestOffers([
    { supplier: 'Supplier A', hotels: a },
    { supplier: 'Supplier B', hotels: b },
  ]);

describe('selectBestOffers', () => {
  it('keeps the cheaper offer whichever supplier has it', () => {
    expect(run([hotel('X', 100), hotel('Y', 300)], [hotel('X', 200), hotel('Y', 250)])).toEqual([
      { name: 'X', price: 100, supplier: 'Supplier A', commissionPct: 10 },
      { name: 'Y', price: 250, supplier: 'Supplier B', commissionPct: 10 },
    ]);
  });

  it('keeps hotels that only one supplier has', () => {
    expect(run([hotel('X', 1)], [hotel('Y', 2)]).map((h) => h.name)).toEqual(['X', 'Y']);
  });

  it('matches names that differ in case or spacing', () => {
    const result = run([hotel('Ibis Aerocity', 200)], [hotel('  ibis   AEROCITY ', 100)]);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ name: 'ibis AEROCITY', price: 100 });
  });

  it('breaks a price tie by higher commission, then by first seen', () => {
    expect(run([hotel('X', 100, 5)], [hotel('X', 100, 9)])[0]!.supplier).toBe('Supplier B');
    expect(run([hotel('X', 100, 9)], [hotel('X', 100, 9)])[0]!.supplier).toBe('Supplier A');
  });

  it('dedupes repeats inside a single supplier list', () => {
    expect(run([hotel('X', 300), hotel('X', 100)], [])).toHaveLength(1);
  });

  it('handles empty input', () => {
    expect(run([], [])).toEqual([]);
    expect(selectBestOffers([])).toEqual([]);
  });
});
