export type CheckStatus = 'up' | 'down';

/** Each check resolves when the dependency is fine and rejects when it is not. */
export interface HealthChecks {
  suppliers: Record<string, () => Promise<unknown>>;
  infrastructure: Record<string, () => Promise<unknown>>;
}

export interface HealthReport {
  status: 'ok' | 'degraded' | 'down';
  suppliers: Record<string, CheckStatus>;
  infrastructure: Record<string, CheckStatus>;
}

// A health endpoint that hangs is useless, so every check gets a time limit.
async function probe(check: () => Promise<unknown>, timeoutMs: number): Promise<CheckStatus> {
  let timer: NodeJS.Timeout | undefined;
  try {
    await Promise.race([
      check(),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('health check timed out')), timeoutMs);
      }),
    ]);
    return 'up';
  } catch {
    return 'down';
  } finally {
    clearTimeout(timer);
  }
}

async function probeAll(checks: Record<string, () => Promise<unknown>>, timeoutMs: number) {
  const entries = await Promise.all(
    Object.entries(checks).map(async ([name, check]) => [name, await probe(check, timeoutMs)] as const),
  );
  return Object.fromEntries(entries);
}

export async function checkHealth(checks: HealthChecks, timeoutMs = 2500): Promise<HealthReport> {
  const [suppliers, infrastructure] = await Promise.all([
    probeAll(checks.suppliers, timeoutMs),
    probeAll(checks.infrastructure, timeoutMs),
  ]);
  const supplierStates = Object.values(suppliers);
  const infraStates = Object.values(infrastructure);

  // One supplier down: searches still work (degraded). Both suppliers, Redis or
  // Temporal down: they cannot work at all.
  let status: HealthReport['status'] = 'ok';
  if (supplierStates.includes('down')) status = 'degraded';
  if (supplierStates.every((s) => s === 'down') || infraStates.includes('down')) status = 'down';

  return { status, suppliers, infrastructure };
}
