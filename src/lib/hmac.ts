import crypto from "node:crypto";

const DEFAULT_DEV_WEBHOOK_SECRET = "relay-room-local-dev-hmac-secret-2026";
export const DEFAULT_REPLAY_TOLERANCE_SEC = 300;

export function getWebhookSigningSecret(): string {
  return process.env.WEBHOOK_SIGNING_SECRET?.trim() || DEFAULT_DEV_WEBHOOK_SECRET;
}

export interface SignedWebhookHeaders {
  timestampSec: number;
  signatureHeader: string;
  hexDigest: string;
}

/**
 * Signs `<timestamp>.<rawBody>` using HMAC-SHA256.
 * Header format: `t=<unix_seconds>,v1=<64_char_hex>`.
 */
export function signWebhookPayload(
  rawBody: string,
  secret: string = getWebhookSigningSecret(),
  timestampSec: number = Math.floor(Date.now() / 1000)
): SignedWebhookHeaders {
  const signedContent = `${timestampSec}.${rawBody}`;
  const hexDigest = crypto
    .createHmac("sha256", secret)
    .update(signedContent, "utf8")
    .digest("hex");

  return {
    timestampSec,
    hexDigest,
    signatureHeader: `t=${timestampSec},v1=${hexDigest}`,
  };
}

export type VerifySignatureResult =
  | { valid: true; timestampSec: number }
  | { valid: false; reason: string };

/**
 * Constant-time HMAC-SHA256 verification with replay-window timestamp enforcement.
 */
export function verifyWebhookSignature(params: {
  rawBody: string;
  signatureHeader: string | null | undefined;
  timestampHeader?: string | null;
  secret?: string;
  nowSec?: number;
  toleranceSec?: number;
}): VerifySignatureResult {
  const header = params.signatureHeader?.trim();
  if (!header) {
    return { valid: false, reason: "Missing X-Webhook-Signature header." };
  }

  let parsedTimestamp: number | null = null;
  let receivedHex: string | null = null;

  for (const part of header.split(",")) {
    const [k, v] = part.trim().split("=", 2);
    if (k === "t" && v && /^\d+$/.test(v)) {
      parsedTimestamp = Number.parseInt(v, 10);
    } else if (k === "v1" && v && /^[0-9a-f]{64}$/i.test(v)) {
      receivedHex = v.toLowerCase();
    }
  }

  if (parsedTimestamp === null || !receivedHex) {
    return { valid: false, reason: "Malformed X-Webhook-Signature format." };
  }

  if (params.timestampHeader) {
    const tsHeaderNum = Number.parseInt(params.timestampHeader.trim(), 10);
    if (!Number.isFinite(tsHeaderNum) || tsHeaderNum !== parsedTimestamp) {
      return { valid: false, reason: "X-Webhook-Timestamp does not match signature timestamp." };
    }
  }

  const nowSec = params.nowSec ?? Math.floor(Date.now() / 1000);
  const toleranceSec = params.toleranceSec ?? DEFAULT_REPLAY_TOLERANCE_SEC;
  const skew = Math.abs(nowSec - parsedTimestamp);
  if (skew > toleranceSec) {
    return {
      valid: false,
      reason: `Webhook timestamp outside replay tolerance (${skew}s > ${toleranceSec}s).`,
    };
  }

  const secret = params.secret ?? getWebhookSigningSecret();
  const expected = signWebhookPayload(params.rawBody, secret, parsedTimestamp).hexDigest;
  const expectedBuf = Buffer.from(expected, "hex");
  const receivedBuf = Buffer.from(receivedHex, "hex");

  if (expectedBuf.length !== receivedBuf.length) {
    return { valid: false, reason: "Invalid HMAC signature length." };
  }

  const matches = crypto.timingSafeEqual(expectedBuf, receivedBuf);
  if (!matches) {
    return { valid: false, reason: "HMAC-SHA256 signature verification failed." };
  }

  return { valid: true, timestampSec: parsedTimestamp };
}
