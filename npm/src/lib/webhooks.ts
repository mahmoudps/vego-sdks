// Webhook signature verifier — RFC-VEGO-IOT-001 §14.

/**
 * Verify the HMAC-SHA256 signature on an inbound Vego webhook.
 *
 * The header format is Stripe-style:
 *
 *     X-Vego-Signature: t=<unix-seconds>, v1=<lowercase-hex-hmac>
 *
 * where the MAC is computed over the bytes of `"{t}.{raw_body}"`. The
 * timestamp serves as replay protection — requests outside the tolerance
 * window (default 300s) are rejected even if the MAC is otherwise valid.
 *
 * This function is pure: no I/O, no logging, no exceptions. Callers
 * receive a tagged result object and branch on `reason`.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

export interface VerifyOptions {
  /** Shared secret. Encoded as UTF-8 before being passed to HMAC. */
  secret: string;
  /** Raw value of the "X-Vego-Signature" header. */
  signatureHeader: string;
  /** Raw request body — bytes-on-the-wire, NOT a JSON-parsed object. */
  body: string | Uint8Array;
  /** Replay window, in seconds. Defaults to 300 (5 minutes). */
  tolerance?: number;
  /** Injectable clock returning Unix seconds. Defaults to `Date.now() / 1000`. */
  now?: () => number;
}

export type VerifyReason =
  | "missing_t"
  | "missing_v1"
  | "timestamp_skew"
  | "bad_hmac"
  | "malformed";

export interface VerifyResult {
  valid: boolean;
  reason?: VerifyReason;
}

const HEX_RE = /^[0-9a-f]+$/;

/**
 * Verify the signature header against the raw body. Never throws —
 * returns `{ valid: false, reason }` on every failure mode so callers
 * can map directly to HTTP status codes.
 */
export function verifyWebhookSignature(opts: VerifyOptions): VerifyResult {
  // Type-level checks. We do not trust callers to enforce non-emptiness.
  if (typeof opts.signatureHeader !== "string" || opts.signatureHeader.length === 0) {
    return { valid: false, reason: "malformed" };
  }
  if (typeof opts.secret !== "string") {
    return { valid: false, reason: "malformed" };
  }

  // --- parse header ----------------------------------------------------
  let tsRaw: string | undefined;
  let v1Raw: string | undefined;
  for (const part of opts.signatureHeader.split(",")) {
    const trimmed = part.trim();
    if (trimmed.length === 0) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) {
      // Tokens without a key=value separator are malformed.
      return { valid: false, reason: "malformed" };
    }
    const key = trimmed.slice(0, eq).trim().toLowerCase();
    const value = trimmed.slice(eq + 1).trim();
    if (key === "t") {
      if (tsRaw !== undefined) {
        return { valid: false, reason: "malformed" };
      }
      tsRaw = value;
    } else if (key === "v1") {
      if (v1Raw !== undefined) {
        return { valid: false, reason: "malformed" };
      }
      v1Raw = value.toLowerCase();
    }
    // Unknown keys are tolerated for forward-compat (e.g. future "v2=").
  }

  if (tsRaw === undefined) {
    return { valid: false, reason: "missing_t" };
  }
  if (v1Raw === undefined || v1Raw.length === 0) {
    return { valid: false, reason: "missing_v1" };
  }

  const ts = Number.parseInt(tsRaw, 10);
  // Require the parse to consume the whole field — reject "12abc" etc.
  if (!Number.isFinite(ts) || String(ts) !== tsRaw) {
    return { valid: false, reason: "malformed" };
  }

  // HMAC-SHA256 hex digest is 64 lowercase hex chars.
  if (v1Raw.length !== 64 || !HEX_RE.test(v1Raw)) {
    return { valid: false, reason: "malformed" };
  }

  // --- replay window --------------------------------------------------
  const tolerance = opts.tolerance ?? 300;
  const now = (opts.now ?? defaultNow)();
  if (!Number.isFinite(now)) {
    return { valid: false, reason: "malformed" };
  }
  if (Math.abs(now - ts) > tolerance) {
    return { valid: false, reason: "timestamp_skew" };
  }

  // --- recompute HMAC -------------------------------------------------
  const bodyBytes =
    typeof opts.body === "string" ? Buffer.from(opts.body, "utf8") : Buffer.from(opts.body);
  const prefix = Buffer.from(`${ts}.`, "utf8");
  const signed = Buffer.concat([prefix, bodyBytes]);

  let expectedHex: string;
  try {
    expectedHex = createHmac("sha256", opts.secret).update(signed).digest("hex");
  } catch {
    return { valid: false, reason: "malformed" };
  }

  // Constant-time compare on raw bytes — Buffer lengths are guaranteed
  // equal (both 32 bytes from SHA-256), so timingSafeEqual is safe.
  const expectedBuf = Buffer.from(expectedHex, "hex");
  const providedBuf = Buffer.from(v1Raw, "hex");
  if (expectedBuf.length !== providedBuf.length) {
    // Defensive — should never happen given the regex check above.
    return { valid: false, reason: "bad_hmac" };
  }
  if (!timingSafeEqual(expectedBuf, providedBuf)) {
    return { valid: false, reason: "bad_hmac" };
  }
  return { valid: true };
}

function defaultNow(): number {
  return Math.floor(Date.now() / 1000);
}
