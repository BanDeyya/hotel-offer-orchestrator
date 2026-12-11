import { WorkflowFailedError } from '@temporalio/client';
import { ApplicationFailure, RetryState, TimeoutFailure, TimeoutType } from '@temporalio/common';
import pino from 'pino';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp, type AppDeps } from '../src/api/app';
import { checkHealth } from '../src/api/health';
import { toAppError } from '../src/api/hotelSearchService';
import { ALL_SUPPLIERS_FAILED } from '../src/temporal/shared';

const ok = async () => 'ok';
const fail = async () => {
  throw new Error('down');
};

function build(overrides: Partial<AppDeps> = {}) {
  const searchHotels = vi.fn(async () => ({ hotels: [], failedSuppliers: [] as string[] }));
  const app = createApp({
    searchHotels,
    healthChecks: { suppliers: { A: ok, B: ok }, infrastructure: { redis: ok } },
    enableMockControls: true,
    logger: pino({ level: 'silent' }),
    ...overrides,
  });
  return { app, searchHotels };
}

describe('GET /api/hotels', () => {
  it('normalises the city and converts prices to numbers', async () => {
    const { app, searchHotels } = build();
    await request(app).get('/api/hotels?city=%20New%20%20DELHI%20&minPrice=0&maxPrice=5000.50').expect(200);
    expect(searchHotels).toHaveBeenCalledWith({ city: 'new delhi', minPrice: 0, maxPrice: 5000.5 });
  });

  it('allows one bound only, and equal bounds', async () => {
    const { app } = build();
    await request(app).get('/api/hotels?city=delhi&minPrice=1').expect(200);
    await request(app).get('/api/hotels?city=delhi&maxPrice=1').expect(200);
    await request(app).get('/api/hotels?city=delhi&minPrice=5&maxPrice=5').expect(200);
  });

  it.each([
    '',
    '?city=',
    '?city=%20%20',
    '?city=delhi&city=goa',
    '?city=delhi:*',
    `?city=${'a'.repeat(51)}`,
    '?city=delhi&minPrice=',
    '?city=delhi&minPrice=-1',
    '?city=delhi&minPrice=abc',
    '?city=delhi&maxPrice=1e9',
    '?city=delhi&maxPrice=Infinity',
    '?city=delhi&minPrice=10&maxPrice=5',
  ])('rejects "%s" with 400 and never starts a workflow', async (qs) => {
    const { app, searchHotels } = build();
    const res = await request(app).get(`/api/hotels${qs}`).expect(400);
    expect(res.body.error.code).toBe('INVALID_REQUEST');
    expect(searchHotels).not.toHaveBeenCalled();
  });

  it('accepts city names in other scripts', async () => {
    const { app } = build();
    await request(app).get(`/api/hotels?city=${encodeURIComponent('दिल्ली')}`).expect(200);
  });

  it('flags a partial list in a header and keeps the body an array', async () => {
    const { app } = build({ searchHotels: async () => ({ hotels: [], failedSuppliers: ['Supplier A'] }) });
    const res = await request(app).get('/api/hotels?city=delhi').expect(200);
    expect(res.headers['x-degraded-suppliers']).toBe('Supplier A');
    expect(res.body).toEqual([]);
  });

  it('hides internal error details', async () => {
    const { app } = build({
      searchHotels: async () => {
        throw new Error('redis password is wrong');
      },
    });
    const res = await request(app).get('/api/hotels?city=delhi').expect(500);
    expect(JSON.stringify(res.body)).not.toContain('password');
  });
});

describe('toAppError', () => {
  const failed = (cause: Error) => new WorkflowFailedError('failed', cause, RetryState.NON_RETRYABLE_FAILURE);

  it('maps Temporal failures to HTTP statuses', () => {
    expect(toAppError(failed(ApplicationFailure.nonRetryable('x', ALL_SUPPLIERS_FAILED))).status).toBe(503);
    expect(toAppError(failed(new TimeoutFailure('t', undefined, TimeoutType.START_TO_CLOSE))).status).toBe(504);
    expect(toAppError(new Error('ECONNREFUSED')).code).toBe('SEARCH_UNAVAILABLE');
  });
});

describe('mock suppliers', () => {
  it('filters by city and returns [] for an unknown one', async () => {
    const { app } = build();
    const delhi = await request(app).get('/supplierA/hotels?city=DELHI').expect(200);
    expect(delhi.body.every((h: { city: string }) => h.city === 'delhi')).toBe(true);
    await request(app).get('/supplierB/hotels?city=atlantis').expect(200, []);
  });

  it('can be switched down and up again', async () => {
    const { app } = build();
    await request(app).put('/mock/suppliers/supplierA').send({ down: true }).expect(200);
    await request(app).get('/supplierA/hotels').expect(503);
    await request(app).get('/supplierB/hotels').expect(200);
    await request(app).put('/mock/suppliers/supplierA').send({ down: false }).expect(200);
    await request(app).get('/supplierA/hotels').expect(200);
  });

  it('rejects bad control requests', async () => {
    const { app } = build();
    await request(app).put('/mock/suppliers/supplierC').send({ down: true }).expect(404);
    await request(app).put('/mock/suppliers/supplierA').send({ down: 'yes' }).expect(400);
    await request(app).put('/mock/suppliers/supplierA').expect(400);
    await request(app).put('/mock/suppliers/supplierA').set('Content-Type', 'application/json').send('{bad').expect(400);
  });

  it('has no control route unless enabled', async () => {
    const { app } = build({ enableMockControls: false });
    await request(app).put('/mock/suppliers/supplierA').send({ down: true }).expect(404);
  });
});

describe('health', () => {
  const report = (a: () => Promise<unknown>, b: () => Promise<unknown>, redis = ok) =>
    checkHealth({ suppliers: { A: a, B: b }, infrastructure: { redis } }, 100);

  it('reports each supplier and an overall status', async () => {
    expect((await report(ok, ok)).status).toBe('ok');
    expect(await report(fail, ok)).toMatchObject({ status: 'degraded', suppliers: { A: 'down', B: 'up' } });
    expect((await report(fail, fail)).status).toBe('down');
    expect((await report(ok, ok, fail)).status).toBe('down');
  });

  it('treats a hanging check as down instead of waiting', async () => {
    expect((await report(() => new Promise(() => {}), ok)).suppliers.A).toBe('down');
  });

  it('answers 200 when degraded, 503 when down, and stays live', async () => {
    const degraded = build({ healthChecks: { suppliers: { A: fail, B: ok }, infrastructure: {} } });
    await request(degraded.app).get('/health').expect(200);
    const down = build({ healthChecks: { suppliers: { A: fail, B: fail }, infrastructure: {} } });
    await request(down.app).get('/health').expect(503);
    await request(down.app).get('/health/live').expect(200);
  });
});
