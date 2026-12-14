import { describe, expect, it } from "vitest";
import { MemoryRelayStore } from "@/lib/store";
import { hashCanonicalPayload } from "@/lib/validation";

describe("Idempotency-Key ACID transaction & Transactional Outbox concurrency", () => {
  it("creates exactly 1 transaction and 1 outbox event across 20 parallel requests with the same Idempotency-Key", async () => {
    const store = new MemoryRelayStore();
    const sharedKey = "idem-parallel-race-20x";

    const payloadA = {
      customerId: "cust_race_01",
      amountCents: 42000,
      currency: "USD",
      description: "Race condition verification",
    };
    // Reordered keys must produce identical canonical SHA-256 hash
    const payloadReordered = {
      description: "Race condition verification",
      currency: "USD",
      amountCents: 42000,
      customerId: "cust_race_01",
    };
    const hashA = hashCanonicalPayload(payloadA);
    expect(hashCanonicalPayload(payloadReordered)).toBe(hashA);

    const outcomes = await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        store.processIdempotentTransaction({
          idempotencyKey: sharedKey,
          requestHash: i % 2 === 0 ? hashA : hashCanonicalPayload(payloadReordered),
          ...payloadA,
        })
      )
    );

    const created = outcomes.filter((o) => o.kind === "created");
    const replayed = outcomes.filter((o) => o.kind === "replayed");
    const conflicts = outcomes.filter((o) => o.kind === "conflict");

    expect(created).toHaveLength(1);
    expect(replayed).toHaveLength(19);
    expect(conflicts).toHaveLength(0);

    const canonicalTxId = created[0]!.body.transaction.id;
    const canonicalOutboxId = created[0]!.body.outboxEventId;

    for (const r of replayed) {
      expect(r.status).toBe(201);
      expect(r.replayed).toBe(true);
      expect((r.body.transaction as { id: string }).id).toBe(canonicalTxId);
      expect(r.body.outboxEventId).toBe(canonicalOutboxId);
    }

    const metrics = await store.getMetrics();
    expect(metrics.counters.uniqueTransactions).toBe(1);
    expect(metrics.counters.idempotentReplays).toBe(19);
    expect(metrics.queue.total).toBe(1);
    expect(metrics.queue.pending).toBe(1);
  });

  it("rejects Idempotency-Key reuse with mutated payload using 409 Conflict without creating duplicates", async () => {
    const store = new MemoryRelayStore();
    const key = "idem-conflict-check";

    const firstPayload = {
      customerId: "cust_02",
      amountCents: 10000,
      currency: "USD",
      description: "Original invoice",
    };
    const mutatedPayload = {
      customerId: "cust_02",
      amountCents: 99900,
      currency: "USD",
      description: "Mutated invoice",
    };

    const first = await store.processIdempotentTransaction({
      idempotencyKey: key,
      requestHash: hashCanonicalPayload(firstPayload),
      ...firstPayload,
    });
    expect(first.kind).toBe("created");

    const second = await store.processIdempotentTransaction({
      idempotencyKey: key,
      requestHash: hashCanonicalPayload(mutatedPayload),
      ...mutatedPayload,
    });
    expect(second.kind).toBe("conflict");
    expect(second.status).toBe(409);
    if (second.kind === "conflict") {
      expect(second.body.code).toBe("IDEMPOTENCY_PAYLOAD_MISMATCH");
    }

    const metrics = await store.getMetrics();
    expect(metrics.counters.uniqueTransactions).toBe(1);
    expect(metrics.counters.payloadConflicts).toBe(1);
    expect(metrics.queue.total).toBe(1);
  });
});
