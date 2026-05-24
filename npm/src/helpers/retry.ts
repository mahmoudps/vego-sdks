/**
 * Jittered exponential backoff for transient SDK failures.
 *
 * Defaults to 5 attempts, 500 ms base, 30 s cap, full-jitter — the AWS
 * Architecture Blog "full jitter" recipe. Retries on network errors and
 * any error carrying a ``status`` ≥ 500 (so ``VegoError`` from the
 * client and standard ``fetch`` failures both qualify). Override
 * ``retryOn`` for finer control.
 *
 * The clock and PRNG are injectable so unit tests can pin both — the
 * real defaults use ``Math.random`` and ``setTimeout``.
 */

export type JitterMode = "full" | "equal" | "none";

export interface RetryPolicy {
  /** Max total attempts (incl. the initial call). Default 5. */
  maxAttempts?: number;
  /** Initial delay in ms. Default 500. */
  baseMs?: number;
  /** Hard ceiling for any single delay in ms. Default 30 000. */
  capMs?: number;
  /** Jitter strategy. Default "full". */
  jitter?: JitterMode;
  /** Predicate: decide whether ``err`` is worth retrying. */
  retryOn?: (err: unknown) => boolean;
  /** Test-only: deterministic PRNG returning a number in [0, 1). */
  random?: () => number;
  /** Test-only: scheduled-sleep injector. Default uses ``setTimeout``. */
  sleep?: (ms: number) => Promise<void>;
}

export async function withRetry<T>(
  fn: () => Promise<T>,
  policy: RetryPolicy = {},
): Promise<T> {
  const maxAttempts = policy.maxAttempts ?? 5;
  const baseMs = policy.baseMs ?? 500;
  const capMs = policy.capMs ?? 30_000;
  const jitter: JitterMode = policy.jitter ?? "full";
  const retryOn = policy.retryOn ?? defaultRetryOn;
  const random = policy.random ?? Math.random;
  const sleep = policy.sleep ?? defaultSleep;

  let attempt = 0;
  // eslint-disable-next-line no-constant-condition
  while (true) {
    attempt += 1;
    try {
      return await fn();
    } catch (err) {
      const lastAttempt = attempt >= maxAttempts;
      if (lastAttempt || !retryOn(err)) {
        throw err;
      }
      const delay = computeBackoff(attempt, baseMs, capMs, jitter, random);
      await sleep(delay);
    }
  }
}

/** Pure helper — exported for tests. */
export function computeBackoff(
  attempt: number,
  baseMs: number,
  capMs: number,
  jitter: JitterMode,
  random: () => number,
): number {
  // Exponential growth: base * 2^(attempt - 1), then clamp.
  const raw = Math.min(capMs, baseMs * Math.pow(2, attempt - 1));
  switch (jitter) {
    case "none":
      return raw;
    case "equal":
      return raw / 2 + random() * (raw / 2);
    case "full":
    default:
      return random() * raw;
  }
}

/** Default retryability: network errors and 5xx HTTP failures. */
export function defaultRetryOn(err: unknown): boolean {
  if (!err) return false;
  if (typeof err === "object") {
    const e = err as { status?: number; code?: string; name?: string };
    if (typeof e.status === "number" && e.status >= 500) return true;
    if (e.code === "ECONNRESET" || e.code === "ETIMEDOUT" || e.code === "ENOTFOUND") return true;
    if (e.name === "AbortError" || e.name === "TimeoutError" || e.name === "FetchError") return true;
    if (e.name === "TypeError" && err instanceof TypeError && /fetch/i.test(String((err as Error).message))) {
      // Browsers throw `TypeError: Failed to fetch` on network blips.
      return true;
    }
  }
  return false;
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}
