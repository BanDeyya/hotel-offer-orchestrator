import { randomUUID } from 'node:crypto';
import { type Client, WorkflowFailedError } from '@temporalio/client';
import { ApplicationFailure, TimeoutFailure } from '@temporalio/common';
import type { HotelSearchInput, HotelSearchResult } from '../domain/hotel';
import { ALL_SUPPLIERS_FAILED, SEARCH_TIMEOUT_MS, TASK_QUEUE } from '../temporal/shared';
import type { hotelSearchWorkflow } from '../temporal/workflows';
import { AppError } from './errors';

const START_TIMEOUT_MS = 3000;

export type SearchHotels = (input: HotelSearchInput) => Promise<HotelSearchResult>;

// The only place the API knows about Temporal. Temporal failures are translated
// into HTTP errors here, so routes stay free of infrastructure details.
export function createHotelSearch(client: Client): SearchHotels {
  return async (input) => {
    try {
      // Two deadlines. Starting should be instant, so an unreachable Temporal
      // fails in seconds. Waiting for the result gets the full search budget;
      // the execution timeout covers "server is up but no worker is running".
      const handle = await client.withDeadline(Date.now() + START_TIMEOUT_MS, () =>
        client.workflow.start<typeof hotelSearchWorkflow>('hotelSearchWorkflow', {
          taskQueue: TASK_QUEUE,
          workflowId: `hotel-search-${input.city}-${randomUUID()}`,
          args: [input],
          workflowExecutionTimeout: SEARCH_TIMEOUT_MS,
        }),
      );
      return await client.withDeadline(Date.now() + SEARCH_TIMEOUT_MS + 1000, () => handle.result());
    } catch (err) {
      throw toAppError(err);
    }
  };
}

export function toAppError(err: unknown): AppError {
  if (err instanceof WorkflowFailedError) {
    if (err.cause instanceof ApplicationFailure && err.cause.type === ALL_SUPPLIERS_FAILED) {
      return new AppError(503, 'SUPPLIERS_UNAVAILABLE', 'No supplier is responding. Please try again.');
    }
    if (err.cause instanceof TimeoutFailure) {
      return new AppError(504, 'SEARCH_TIMEOUT', 'The search took too long. Please try again.');
    }
  }
  // Keep the real reason for the logs; the client only gets a safe message.
  const appError = new AppError(503, 'SEARCH_UNAVAILABLE', 'Hotel search is temporarily unavailable.');
  appError.cause = err;
  return appError;
}
