import { describe, expect, it } from "vitest";
import { createHmac } from "node:crypto";

import { verifyWebhook, WebhookVerificationError } from "../webhook.js";

const SECRET = "s3cret-shared-with-engine";

function sign(ts: number, body: string, secret = SECRET): string {
  const mac = createHmac("sha256", secret).update(`${ts}.${body}`).digest("hex");
  return `t=${ts}, v1=${mac}`;
}

describe("verifyWebhook", () => {
  const now = 1_715_432_100;
  const body = JSON.stringify({
    id: "evt_abc123",
    kind: "device.location",
    payload: { lat: 24.7, lon: 46.6 },
  });

  it("accepts a freshly-signed payload and returns the parsed event", async () => {
    const ts = now;
    const verified = await verifyWebhook(
      { headers: { "X-Vego-Signature": sign(ts, body) }, rawBody: body },
      { secret: SECRET, now: () => now },
    );
    expect(verified.eventId).toBe("evt_abc123");
    expect(verified.eventType).toBe("device.location");
    expect(verified.timestamp).toBe(ts);
    expect(verified.body.payload.lat).toBe(24.7);
  });

  it("rejects requests without the signature header (code = missing)", async () => {
    await expect(
      verifyWebhook({ headers: {}, rawBody: body }, { secret: SECRET, now: () => now }),
    ).rejects.toMatchObject({ code: "missing" });
  });

  it("rejects malformed signature headers", async () => {
    await expect(
      verifyWebhook(
        { headers: { "x-vego-signature": "garbage" }, rawBody: body },
        { secret: SECRET, now: () => now },
      ),
    ).rejects.toBeInstanceOf(WebhookVerificationError);
  });

  it("rejects stale timestamps outside the tolerance window", async () => {
    const ts = now - 600; // 10 minutes ago, tolerance is default 300s
    await expect(
      verifyWebhook(
        { headers: { "x-vego-signature": sign(ts, body) }, rawBody: body },
        { secret: SECRET, now: () => now },
      ),
    ).rejects.toMatchObject({ code: "stale" });
  });

  it("rejects a payload whose HMAC was computed with a different secret", async () => {
    const ts = now;
    await expect(
      verifyWebhook(
        { headers: { "x-vego-signature": sign(ts, body, "other-secret") }, rawBody: body },
        { secret: SECRET, now: () => now },
      ),
    ).rejects.toMatchObject({ code: "bad_signature" });
  });

  it("accepts a Uint8Array body and lowercases hex consistently", async () => {
    const ts = now;
    const bytes = new TextEncoder().encode(body);
    const sigHeader = sign(ts, body).toUpperCase();
    const verified = await verifyWebhook(
      { headers: { "X-Vego-Signature": sigHeader }, rawBody: bytes },
      { secret: SECRET, now: () => now },
    );
    expect(verified.eventId).toBe("evt_abc123");
  });
});
