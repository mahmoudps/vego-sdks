import { describe, expect, it } from "vitest";
import { createHmac } from "node:crypto";

import { verifyWebhookSignature } from "../webhooks.js";

const SECRET = "s3cret-shared-with-engine";
const NOW = 1_715_432_100;
const BODY = JSON.stringify({
  id: "evt_abc123",
  kind: "device.location",
  payload: { lat: 24.7, lon: 46.6 },
});

function sign(ts: number, body: string | Uint8Array, secret = SECRET): string {
  const prefix = Buffer.from(`${ts}.`, "utf8");
  const bodyBuf = typeof body === "string" ? Buffer.from(body, "utf8") : Buffer.from(body);
  const mac = createHmac("sha256", secret).update(Buffer.concat([prefix, bodyBuf])).digest("hex");
  return `t=${ts}, v1=${mac}`;
}

describe("verifyWebhookSignature", () => {
  it("accepts a freshly-signed payload (happy path)", () => {
    const result = verifyWebhookSignature({
      secret: SECRET,
      signatureHeader: sign(NOW, BODY),
      body: BODY,
      now: () => NOW,
    });
    expect(result).toEqual({ valid: true });
  });

  it("rejects stale timestamps as timestamp_skew (replay protection)", () => {
    // 10 minutes ago — outside default 300s tolerance.
    const stale = NOW - 600;
    const result = verifyWebhookSignature({
      secret: SECRET,
      signatureHeader: sign(stale, BODY),
      body: BODY,
      now: () => NOW,
    });
    expect(result.valid).toBe(false);
    expect(result.reason).toBe("timestamp_skew");
  });

  it("rejects a signature computed with a different secret as bad_hmac", () => {
    const result = verifyWebhookSignature({
      secret: SECRET,
      signatureHeader: sign(NOW, BODY, "wrong-secret"),
      body: BODY,
      now: () => NOW,
    });
    expect(result.valid).toBe(false);
    expect(result.reason).toBe("bad_hmac");
  });

  it("returns malformed for garbage headers", () => {
    const result = verifyWebhookSignature({
      secret: SECRET,
      signatureHeader: "this is not a signature header",
      body: BODY,
      now: () => NOW,
    });
    expect(result.valid).toBe(false);
    expect(result.reason).toBe("malformed");
  });

  it("returns missing_v1 when the v1 token is absent", () => {
    const result = verifyWebhookSignature({
      secret: SECRET,
      signatureHeader: `t=${NOW}`,
      body: BODY,
      now: () => NOW,
    });
    expect(result.valid).toBe(false);
    expect(result.reason).toBe("missing_v1");
  });

  it("returns missing_t when the t token is absent", () => {
    const fakeHex = "0".repeat(64);
    const result = verifyWebhookSignature({
      secret: SECRET,
      signatureHeader: `v1=${fakeHex}`,
      body: BODY,
      now: () => NOW,
    });
    expect(result.valid).toBe(false);
    expect(result.reason).toBe("missing_t");
  });

  it("tolerates uppercase hex in v1 (lowercases for comparison)", () => {
    const header = sign(NOW, BODY).toUpperCase();
    const result = verifyWebhookSignature({
      secret: SECRET,
      signatureHeader: header,
      body: BODY,
      now: () => NOW,
    });
    expect(result.valid).toBe(true);
  });

  it("accepts a Uint8Array body and hashes it identically to the string form", () => {
    const bytes = new TextEncoder().encode(BODY);
    const result = verifyWebhookSignature({
      secret: SECRET,
      signatureHeader: sign(NOW, BODY),
      body: bytes,
      now: () => NOW,
    });
    expect(result).toEqual({ valid: true });
  });

  it("respects a custom tolerance", () => {
    const ts = NOW - 30;
    const tight = verifyWebhookSignature({
      secret: SECRET,
      signatureHeader: sign(ts, BODY),
      body: BODY,
      tolerance: 10,
      now: () => NOW,
    });
    expect(tight.reason).toBe("timestamp_skew");

    const loose = verifyWebhookSignature({
      secret: SECRET,
      signatureHeader: sign(ts, BODY),
      body: BODY,
      tolerance: 60,
      now: () => NOW,
    });
    expect(loose.valid).toBe(true);
  });
});
