/**
 * Webhook signature verifier.
 *
 * The engine signs outbound webhook payloads with an HMAC-SHA256 over a
 * timestamped envelope to defeat replay attacks. The signed string is:
 *
 *     "{unix_seconds}.{raw_body}"
 *
 * and the header carries both halves so the receiver can re-derive the
 * MAC with a shared secret:
 *
 *     X-Vego-Signature: t=1715432100, v1=ab12…ef
 *
 * Verification is timing-safe and tolerates clock-skew within
 * ``toleranceSeconds`` (default 5 minutes).
 *
 * Works in both Node 18+ and modern browsers — dispatches to the Web
 * Crypto API (``globalThis.crypto.subtle``) when available, otherwise
 * falls back to ``node:crypto``. No transitive dependencies.
 */

export interface WebhookSignedRequest {
  headers: Record<string, string>;
  rawBody: string | Uint8Array;
}

export type WebhookVerificationCode = "missing" | "stale" | "bad_signature";

export class WebhookVerificationError extends Error {
  public readonly code: WebhookVerificationCode;
  constructor(code: WebhookVerificationCode, message: string) {
    super(message);
    this.name = "WebhookVerificationError";
    this.code = code;
  }
}

export interface WebhookVerifyOptions {
  secret: string;
  /** Maximum age, in seconds, of the signed timestamp. Default 300 (5 min). */
  toleranceSeconds?: number;
  /** Injectable clock for deterministic tests. Returns seconds since epoch. */
  now?: () => number;
}

export interface VerifiedWebhookEvent {
  eventId: string;
  eventType: string;
  timestamp: number;
  body: any;
}

/**
 * Verify the signature on a Vego webhook delivery and return the parsed
 * canonical event. Throws ``WebhookVerificationError`` if the header is
 * missing, the timestamp is outside the tolerance window, or the HMAC
 * does not match. The body is always decoded as JSON — the engine emits
 * ``application/json``.
 */
export async function verifyWebhook(
  req: WebhookSignedRequest,
  opts: WebhookVerifyOptions,
): Promise<VerifiedWebhookEvent> {
  const header = pickHeader(req.headers, "x-vego-signature");
  if (!header) {
    throw new WebhookVerificationError("missing", "X-Vego-Signature header is missing");
  }

  const parts = header.split(",").map((s) => s.trim());
  let ts: number | null = null;
  let provided: string | null = null;
  for (const part of parts) {
    const eq = part.indexOf("=");
    if (eq < 0) continue;
    const k = part.slice(0, eq).trim().toLowerCase();
    const v = part.slice(eq + 1).trim();
    if (k === "t") ts = Number.parseInt(v, 10);
    else if (k === "v1") provided = v.toLowerCase();
  }

  if (ts === null || Number.isNaN(ts) || !provided) {
    throw new WebhookVerificationError(
      "missing",
      "X-Vego-Signature header is malformed (need t=… and v1=…)",
    );
  }

  const tolerance = opts.toleranceSeconds ?? 300;
  const now = (opts.now ?? defaultNow)();
  if (Math.abs(now - ts) > tolerance) {
    throw new WebhookVerificationError(
      "stale",
      `Webhook timestamp ${ts} outside ±${tolerance}s of ${now}`,
    );
  }

  const rawText = typeof req.rawBody === "string" ? req.rawBody : utf8Decode(req.rawBody);
  const signedPayload = `${ts}.${rawText}`;
  const expected = await hmacSha256Hex(opts.secret, signedPayload);

  if (!timingSafeEqualHex(expected, provided)) {
    throw new WebhookVerificationError(
      "bad_signature",
      "HMAC signature does not match expected value",
    );
  }

  let decoded: any;
  try {
    decoded = JSON.parse(rawText);
  } catch (err) {
    throw new WebhookVerificationError(
      "bad_signature",
      `Webhook body is not valid JSON: ${(err as Error).message}`,
    );
  }

  const eventId = typeof decoded?.id === "string" ? decoded.id : (decoded?.event_id ?? "");
  const eventType =
    typeof decoded?.kind === "string"
      ? decoded.kind
      : typeof decoded?.event_type === "string"
        ? decoded.event_type
        : (decoded?.type ?? "");

  return {
    eventId: String(eventId),
    eventType: String(eventType),
    timestamp: ts,
    body: decoded,
  };
}

// --- internal -----------------------------------------------------------

function pickHeader(headers: Record<string, string>, name: string): string | null {
  if (!headers) return null;
  const target = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === target) return v;
  }
  return null;
}

function defaultNow(): number {
  return Math.floor(Date.now() / 1000);
}

function utf8Decode(bytes: Uint8Array): string {
  return new TextDecoder("utf-8").decode(bytes);
}

function utf8Encode(s: string): Uint8Array {
  return new TextEncoder().encode(s);
}

function arrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const subtle = (globalThis as any).crypto?.subtle as SubtleCrypto | undefined;
  if (subtle) {
    const key = await subtle.importKey(
      "raw",
      arrayBuffer(utf8Encode(secret)),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    );
    const mac = await subtle.sign("HMAC", key, arrayBuffer(utf8Encode(message)));
    return bytesToHex(new Uint8Array(mac));
  }
  // Node fallback (no Web Crypto, e.g. older Node or sandboxed runtime).
  // Dynamic require avoids dragging node:crypto into bundlers that don't
  // shim it.
  const nodeCrypto = await loadNodeCrypto();
  return nodeCrypto.createHmac("sha256", secret).update(message).digest("hex");
}

async function loadNodeCrypto(): Promise<typeof import("node:crypto")> {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  return (await import("node:crypto")) as typeof import("node:crypto");
}

function bytesToHex(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i++) {
    s += bytes[i].toString(16).padStart(2, "0");
  }
  return s;
}

/** Constant-time comparison of two lower-case hex strings of equal length. */
function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}
