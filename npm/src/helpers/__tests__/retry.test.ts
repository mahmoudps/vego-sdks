import { describe, expect, it, vi } from "vitest";

import { computeBackoff, defaultRetryOn, withRetry } from "../retry.js";

describe("withRetry", () => {
  it("returns the value on the first successful attempt without sleeping", async () => {
    const fn = vi.fn(async () => "ok");
    const sleep = vi.fn(async (_ms: number) => {});
    const out = await withRetry(fn, { sleep, random: () => 0.5 });
    expect(out).toBe("ok");
    expect(fn).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it("retries 5xx errors with jittered backoff and eventually resolves", async () => {
    let calls = 0;
    const fn = vi.fn(async () => {
      calls += 1;
      if (calls < 3) {
        const err = new Error("boom") as Error & { status: number };
        err.status = 502;
        throw err;
      }
      return "recovered";
    });
    const sleep = vi.fn(async (_ms: number) => {});
    const out = await withRetry(fn, {
      sleep,
      random: () => 0.5, // deterministic full-jitter pick
      baseMs: 100,
      capMs: 10_000,
    });
    expect(out).toBe("recovered");
    expect(fn).toHaveBeenCalledTimes(3);
    // attempt 1 fails -> sleep(50ms); attempt 2 fails -> sleep(100ms); attempt 3 succeeds.
    expect(sleep).toHaveBeenCalledTimes(2);
    expect(sleep.mock.calls[0][0]).toBeCloseTo(50, 1);
    expect(sleep.mock.calls[1][0]).toBeCloseTo(100, 1);
  });

  it("does not retry errors that fail the retryOn predicate", async () => {
    const err = new Error("400 bad request") as Error & { status: number };
    err.status = 400;
    const fn = vi.fn(async () => {
      throw err;
    });
    const sleep = vi.fn(async (_ms: number) => {});
    await expect(withRetry(fn, { sleep })).rejects.toBe(err);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it("gives up after maxAttempts and rethrows the last error", async () => {
    const err = new Error("upstream down") as Error & { status: number };
    err.status = 503;
    const fn = vi.fn(async () => {
      throw err;
    });
    const sleep = vi.fn(async (_ms: number) => {});
    await expect(
      withRetry(fn, { sleep, maxAttempts: 3, random: () => 0, baseMs: 1 }),
    ).rejects.toBe(err);
    expect(fn).toHaveBeenCalledTimes(3);
    expect(sleep).toHaveBeenCalledTimes(2); // sleep happens between attempts only
  });
});

describe("computeBackoff", () => {
  it("scales exponentially under 'none' jitter and clamps at cap", () => {
    expect(computeBackoff(1, 100, 10_000, "none", () => 0.5)).toBe(100);
    expect(computeBackoff(4, 100, 10_000, "none", () => 0.5)).toBe(800);
    expect(computeBackoff(10, 100, 1_000, "none", () => 0.5)).toBe(1_000);
  });

  it("full jitter never exceeds the raw exponential value", () => {
    for (let attempt = 1; attempt <= 6; attempt++) {
      const upper = Math.min(10_000, 100 * Math.pow(2, attempt - 1));
      const v = computeBackoff(attempt, 100, 10_000, "full", () => 0.999);
      expect(v).toBeLessThanOrEqual(upper);
      expect(v).toBeGreaterThanOrEqual(0);
    }
  });

  it("equal jitter returns at least half the raw exponential", () => {
    const v = computeBackoff(3, 100, 10_000, "equal", () => 0); // worst case rand
    // raw = 400, equal = 200 + 0 = 200
    expect(v).toBeCloseTo(200, 5);
  });
});

describe("defaultRetryOn", () => {
  it("retries 5xx and known network codes but not 4xx", () => {
    expect(defaultRetryOn({ status: 503 })).toBe(true);
    expect(defaultRetryOn({ status: 404 })).toBe(false);
    expect(defaultRetryOn({ code: "ECONNRESET" })).toBe(true);
    expect(defaultRetryOn({ code: "EAGAIN" })).toBe(false);
    expect(defaultRetryOn(null)).toBe(false);
  });
});
