import type { Connection } from '@temporalio/client';
import { TASK_QUEUE } from '../temporal/shared';

// An idle worker re-polls about once a minute, so anything older means it is gone.
const STALE_AFTER_MS = 70_000;

// Temporal being up does not mean anyone is doing the work: with no worker, every
// search times out. Temporal records who polled the task queue and when.
export async function assertWorkerPolling(connection: Connection): Promise<void> {
  const { pollers } = await connection.withDeadline(Date.now() + 2000, () =>
    connection.workflowService.describeTaskQueue({
      namespace: 'default',
      taskQueue: { name: TASK_QUEUE },
      taskQueueType: 1, // workflow task queue
    }),
  );
  const recent = (pollers ?? []).some(
    (p) => Date.now() - Number(p.lastAccessTime?.seconds ?? 0) * 1000 < STALE_AFTER_MS,
  );
  if (!recent) throw new Error('no worker is polling the task queue');
}
