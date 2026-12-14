import { describe, expect, it } from "vitest";
import { MemoryRelayStore } from "@/lib/store";

describe("Atomic Token Bucket rate limiter under parallel bursts & refill", () => {
  it("enforces exact capacity under 20 parallel requests and refills over elapsed time", async () => {
    const store = new MemoryRelayStore({
      bucketConfig: { capacity: 8, refillRatePerSec: 2 },
    });
    const t0 = new Date("2026-12-15T00:00:00.000Z");

    // Fire 20 simultaneous requests at t0
    const burstResults = await Promise.all(
      Array.from({ length: 20 }, () => store.consumeToken("global_api", t0))
    );

    const allowed = burstResults.filter((r) => r.allowed);
    const rejected = burstResults.filter((r) => !r.allowed);

    expect(allowed).toHaveLength(8);
    expect(rejected).toHaveLength(12);

    // Remaining counts on accepted responses must span 7 down to 0 without race duplicates
    expect(allowed.map((r) => r.remaining).sort((a, b) => a - b)).toEqual([
      0, 1, 2, 3, 4, 5, 6, 7,
    ]);

    for (const denied of rejected) {
      expect(denied.remaining).toBe(0);
      expect(denied.retryAfterSec).toBeGreaterThanOrEqual(1);
    }

    const metricsAfterBurst = await store.getMetrics(t0);
    expect(metricsAfterBurst.counters.rateLimited429).toBe(12);
    expect(metricsAfterBurst.bucket.tokens).toBe(0);

    // Advance 2.5 seconds -> 2.5 * 2 = 5 tokens refilled
    const t1 = new Date(t0.getTime() + 2_500);
    const afterRefill = await Promise.all(
      Array.from({ length: 6 }, () => store.consumeToken("global_api", t1))
    );
    expect(afterRefill.filter((r) => r.allowed)).toHaveLength(5);
    expect(afterRefill.filter((r) => !r.allowed)).toHaveLength(1);

    // Advance 60 seconds -> tokens capped strictly at capacity (8)
    const t2 = new Date(t1.getTime() + 60_000);
    const metricsLater = await store.getMetrics(t2);
    expect(metricsLater.bucket.tokens).toBe(8);
  });
});
