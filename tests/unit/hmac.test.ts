import { describe, expect, it } from "vitest";
import { signWebhookPayload, verifyWebhookSignature } from "@/lib/hmac";
import { MemoryRelayStore } from "@/lib/store";
import { processWebhookSink } from "@/lib/webhookSink";

describe("HMAC-SHA256 webhook signing & constant-time verification", () => {
  const secret = "unit-test-super-secret-key-2026";
  const body = JSON.stringify({ eventId: "evt_01", amountCents: 24500 });
  const nowSec = 1_750_000_000;

  it("accepts a freshly signed payload with matching timestamp", () => {
    const signed = signWebhookPayload(body, secret, nowSec);
    const result = verifyWebhookSignature({
      rawBody: body,
      signatureHeader: signed.signatureHeader,
      timestampHeader: String(signed.timestampSec),
      secret,
      nowSec: nowSec + 15,
    });

    expect(result).toEqual({ valid: true, timestampSec: nowSec });
  });

  it("rejects tampered payload bodies", () => {
    const signed = signWebhookPayload(body, secret, nowSec);
    const tamperedBody = JSON.stringify({ eventId: "evt_01", amountCents: 999999 });
    const result = verifyWebhookSignature({
      rawBody: tamperedBody,
      signatureHeader: signed.signatureHeader,
      timestampHeader: String(signed.timestampSec),
      secret,
      nowSec: nowSec + 5,
    });

    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.reason).toContain("verification failed");
    }
  });

  it("rejects expired timestamps outside the 300s replay tolerance window", () => {
    const signed = signWebhookPayload(body, secret, nowSec - 400);
    const result = verifyWebhookSignature({
      rawBody: body,
      signatureHeader: signed.signatureHeader,
      timestampHeader: String(signed.timestampSec),
      secret,
      nowSec,
    });

    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.reason).toContain("replay tolerance");
    }
  });

  it("rejects mismatched timestamp header and wrong signing secrets", () => {
    const signed = signWebhookPayload(body, secret, nowSec);

    const badTs = verifyWebhookSignature({
      rawBody: body,
      signatureHeader: signed.signatureHeader,
      timestampHeader: String(nowSec + 1),
      secret,
      nowSec,
    });
    expect(badTs.valid).toBe(false);

    const wrongSecret = verifyWebhookSignature({
      rawBody: body,
      signatureHeader: signed.signatureHeader,
      timestampHeader: String(signed.timestampSec),
      secret: "different-secret",
      nowSec,
    });
    expect(wrongSecret.valid).toBe(false);
  });

  it("returns 401 on invalid signature, 503 under Chaos Mode, and 200 when healthy in webhookSink", async () => {
    const store = new MemoryRelayStore();
    const signed = signWebhookPayload(body, secret, nowSec);

    const invalid = await processWebhookSink({
      rawBody: body,
      signatureHeader: "t=1750000000,v1=" + "0".repeat(64),
      timestampHeader: String(nowSec),
      store,
      secret,
      nowSec,
    });
    expect(invalid.status).toBe(401);

    await store.setChaosMode(true);
    const chaos = await processWebhookSink({
      rawBody: body,
      signatureHeader: signed.signatureHeader,
      timestampHeader: String(signed.timestampSec),
      store,
      secret,
      nowSec,
    });
    expect(chaos.status).toBe(503);
    expect(chaos.body.verifiedSignature).toBe(true);

    await store.setChaosMode(false);
    const ok = await processWebhookSink({
      rawBody: body,
      signatureHeader: signed.signatureHeader,
      timestampHeader: String(signed.timestampSec),
      store,
      secret,
      nowSec,
    });
    expect(ok.status).toBe(200);
    expect(ok.body.ok).toBe(true);
  });
});
