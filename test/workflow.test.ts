import { join } from 'node:path';
import { WorkflowFailedError } from '@temporalio/client';
import { ApplicationFailure } from '@temporalio/common';
import { TestWorkflowEnvironment } from '@temporalio/testing';
import { bundleWorkflowCode, Worker, type WorkflowBundle } from '@temporalio/worker';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { HotelOffer, SupplierId } from '../src/domain/hotel';
import { createActivities } from '../src/temporal/activities';
import { hotelSearchWorkflow } from '../src/temporal/workflows';

// A real Temporal test server and the real workflow and activities; only the
// network (a stub fetch) and Redis (an in-memory fake) are replaced.
let env: TestWorkflowEnvironment;
let bundle: WorkflowBundle;

beforeAll(async () => {
  env = await TestWorkflowEnvironment.createTimeSkipping();
  bundle = await bundleWorkflowCode({ workflowsPath: join(__dirname, '../src/temporal/workflows.ts') });
});
afterAll(async () => {
  await env?.teardown();
  vi.unstubAllGlobals();
});

type Reply = number | 'ok';
let run = 0;

/** script[supplier] = what each successive attempt returns; the last one repeats. */
async function search(script: Record<SupplierId, Reply[]>) {
  const attempts: Record<SupplierId, number> = { supplierA: 0, supplierB: 0 };
  vi.stubGlobal('fetch', async (url: URL) => {
    const id = url.hostname as 'suppliera' | 'supplierb';
    const key: SupplierId = id === 'suppliera' ? 'supplierA' : 'supplierB';
    const reply = script[key][Math.min(attempts[key]++, script[key].length - 1)]!;
    if (reply !== 'ok') return new Response('err', { status: reply });
    const price = key === 'supplierA' ? 200 : 100;
    return Response.json([{ hotelId: key, name: 'X', price, city: 'delhi', commissionPct: 10 }]);
  });
  const saveAndFilter = vi.fn(async (_city: string, hotels: HotelOffer[]) => hotels);
  const taskQueue = `test-${++run}`;
  const worker = await Worker.create({
    connection: env.nativeConnection,
    taskQueue,
    workflowBundle: bundle,
    activities: createActivities({
      supplierUrls: { supplierA: 'http://suppliera', supplierB: 'http://supplierb' },
      supplierTimeoutMs: 1000,
      repository: { saveAndFilter },
    }),
  });
  const result = worker.runUntil(
    env.client.workflow.execute(hotelSearchWorkflow, { taskQueue, workflowId: taskQueue, args: [{ city: 'delhi' }] }),
  );
  return { result, attempts, saveAndFilter };
}

describe('hotelSearchWorkflow', () => {
  it('merges both suppliers', async () => {
    const { result } = await search({ supplierA: ['ok'], supplierB: ['ok'] });
    expect(await result).toEqual({
      hotels: [{ name: 'X', price: 100, supplier: 'Supplier B', commissionPct: 10 }],
      failedSuppliers: [],
    });
  });

  it('retries a temporary failure and recovers', async () => {
    const { result, attempts } = await search({ supplierA: ['ok'], supplierB: [500, 'ok'] });
    expect((await result).failedSuppliers).toEqual([]);
    expect(attempts.supplierB).toBe(2);
  });

  it('carries on with one supplier after three failed attempts', async () => {
    const { result, attempts } = await search({ supplierA: ['ok'], supplierB: [500] });
    expect(await result).toMatchObject({ failedSuppliers: ['Supplier B'], hotels: [{ supplier: 'Supplier A' }] });
    expect(attempts.supplierB).toBe(3);
  });

  it('does not retry a 404', async () => {
    const { result, attempts } = await search({ supplierA: [404], supplierB: ['ok'] });
    expect((await result).failedSuppliers).toEqual(['Supplier A']);
    expect(attempts.supplierA).toBe(1);
  });

  it('fails, and leaves Redis alone, when both suppliers are down', async () => {
    const { result, saveAndFilter } = await search({ supplierA: [500], supplierB: [500] });
    const error = await result.catch((e) => e);
    expect(error).toBeInstanceOf(WorkflowFailedError);
    expect((error.cause as ApplicationFailure).type).toBe('AllSuppliersFailed');
    expect(saveAndFilter).not.toHaveBeenCalled();
  });
});
