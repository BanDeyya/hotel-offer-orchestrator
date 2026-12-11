import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type { HotelOffer } from '../src/domain/hotel';
import { HotelRepository } from '../src/infra/hotelRepository';
import { createRedis } from '../src/infra/redis';

// Needs a real Redis, because BYSCORE and MULTI are exactly what we must prove:
//   REDIS_TEST_URL=redis://localhost:6379/15 npm test
const url = process.env.REDIS_TEST_URL;

describe.skipIf(!url)('HotelRepository (real Redis)', () => {
  const redis = url ? createRedis(url) : undefined!;
  const repo = url ? new HotelRepository(redis, 60) : undefined!;
  const offer = (name: string, price: number): HotelOffer => ({ name, price, supplier: 'Supplier A', commissionPct: 1 });
  const all = [offer('C', 300), offer('A', 100), offer('B', 200)];
  const names = (hotels: HotelOffer[]) => hotels.map((h) => h.name);

  beforeEach(() => redis.del('hotels:test'));
  afterAll(async () => {
    await redis.del('hotels:test');
    redis.disconnect();
  });

  it('returns everything cheapest first, with a TTL', async () => {
    expect(names(await repo.saveAndFilter('test', all, {}))).toEqual(['A', 'B', 'C']);
    expect(await redis.ttl('hotels:test')).toBeGreaterThan(0);
  });

  it('filters with inclusive bounds', async () => {
    expect(names(await repo.saveAndFilter('test', all, { minPrice: 100, maxPrice: 200 }))).toEqual(['A', 'B']);
    expect(names(await repo.saveAndFilter('test', all, { minPrice: 200 }))).toEqual(['B', 'C']);
    expect(names(await repo.saveAndFilter('test', all, { maxPrice: 0 }))).toEqual([]);
    // The filter limits the reply only; the full list stays saved.
    expect(await redis.zcard('hotels:test')).toBe(3);
  });

  it('replaces old data, including with an empty list', async () => {
    await repo.saveAndFilter('test', all, {});
    expect(await repo.saveAndFilter('test', [], {})).toEqual([]);
    expect(await redis.exists('hotels:test')).toBe(0);
  });

  it('gives each concurrent caller its own result', async () => {
    const results = await Promise.all(
      Array.from({ length: 50 }, (_, i) => repo.saveAndFilter('test', [offer(`h${i}`, i + 1)], {})),
    );
    results.forEach((r, i) => expect(names(r)).toEqual([`h${i}`]));
  });
});
