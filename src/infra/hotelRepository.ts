import type Redis from 'ioredis';
import type { HotelOffer, PriceRange } from '../domain/hotel';

const keyFor = (city: string) => `hotels:${city}`;

export class HotelRepository {
  constructor(
    private readonly redis: Redis,
    private readonly ttlSeconds: number,
  ) {}

  /**
   * Replaces the city's list and returns the rows inside the price range.
   *
   * A sorted set scored by price lets Redis do the range filter itself, in
   * O(log N + M), and returns rows already ordered cheapest first.
   *
   * Everything runs in one MULTI transaction: no other client can run between
   * the write and the read. Without it, a concurrent search for the same city
   * could overwrite the key and this request would return someone else's data.
   * Replacing the whole key also makes a retry harmless (idempotent).
   */
  async saveAndFilter(city: string, hotels: HotelOffer[], range: PriceRange): Promise<HotelOffer[]> {
    const key = keyFor(city);
    const tx = this.redis.multi().del(key);

    if (hotels.length > 0) {
      // ZADD takes score, member pairs. Members stay unique because names are deduped.
      tx.zadd(key, ...hotels.flatMap((h) => [h.price, JSON.stringify(h)]));
      // TTL stops cities that are never searched again from staying in memory.
      tx.expire(key, this.ttlSeconds);
    }
    // Both bounds are inclusive; -inf / +inf mean "no limit on that side".
    tx.zrange(key, range.minPrice ?? '-inf', range.maxPrice ?? '+inf', 'BYSCORE');

    const replies = await tx.exec();
    if (!replies) throw new Error('Redis transaction was aborted');
    // exec() does not throw for a failed command inside MULTI, so check each one.
    for (const [err] of replies) if (err) throw err;

    const members = replies[replies.length - 1]![1] as string[];
    return members.map((m) => JSON.parse(m) as HotelOffer);
  }
}
