import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fetchHotels } from '../src/infra/supplierClient';

const good = { hotelId: '1', name: 'X', price: 100, city: 'Delhi', commissionPct: 10 };
const replies: Record<string, [number, string]> = {
  '/ok': [200, JSON.stringify([good, { ...good, price: -1 }, { ...good, price: '100' }, null, { ...good, city: 'goa' }])],
  '/empty': [200, '[]'],
  '/500': [500, 'boom'],
  '/429': [429, 'slow down'],
  '/404': [404, 'nope'],
  '/object': [200, '{"hotels":[]}'],
  '/html': [200, '<html>'],
  '/allbad': [200, '[{"name":"X"}]'],
};

let server: Server;
let base: string;
beforeAll(async () => {
  server = createServer((req, res) => {
    const path = new URL(req.url!, 'http://x').pathname;
    if (path === '/hang') return; // never answers
    const [status, body] = replies[path]!;
    res.writeHead(status).end(body);
  });
  await new Promise<void>((resolve) => server.listen(0, resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => {
  server.closeAllConnections();
  server.close();
});

const call = (path: string) => fetchHotels(base + path, 'delhi', 300);

describe('fetchHotels', () => {
  it('keeps valid rows for the city and counts the rest', async () => {
    const { hotels, skippedRows } = await call('/ok');
    expect(hotels).toHaveLength(1);
    expect(skippedRows).toBe(4);
  });

  it('accepts an empty list', async () => {
    expect(await call('/empty')).toEqual({ hotels: [], skippedRows: 0 });
  });

  it.each([
    ['/500', true],
    ['/429', true],
    ['/html', true],
    ['/hang', true],
    ['/404', false],
    ['/object', false],
    ['/allbad', false],
  ])('%s fails with retryable=%s', async (path, retryable) => {
    await expect(call(path)).rejects.toMatchObject({ name: 'SupplierError', retryable });
  });

  it('treats a refused connection as retryable', async () => {
    await expect(fetchHotels('http://127.0.0.1:1/x', 'delhi', 300)).rejects.toMatchObject({ retryable: true });
  });
});
