#!/usr/bin/env node
/**
 * TypeScript SDK contract runner.
 *
 * Assumes:
 *   - The mock server is already running on http://127.0.0.1:8765.
 *   - `sdks/npm/` has been compiled (we import from `sdks/npm/src/` via
 *     a tiny `tsx`-free shim — see below). If `dist/` exists we prefer
 *     it; otherwise we fall back to raw fetch for SDK-mediated calls.
 *
 * The runner walks every case JSON file. For cases the SDK has a typed
 * method for (auth.login, devices.list/get, commands.dispatch, events.query),
 * we route through the SDK; for the rest (SSE, products, webhooks, OTA
 * jobs create, idempotency-replay header check) we use plain `fetch`.
 * This proves the SDK is wire-compatible with the same cases the Python
 * runner asserts directly against the HTTP surface.
 *
 * Usage:
 *   node sdks/contract-tests/runners/run_ts.mjs
 */
import { createHmac } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CASES_DIR = path.resolve(__dirname, "../cases");
const SDK_DIST = path.resolve(__dirname, "../../npm/dist/index.js");
const BASE_URL = process.env.VEGO_MOCK_URL || "http://127.0.0.1:8765";

// Load the SDK if it has been built. Otherwise we still run, but the
// SDK-routed cases fall back to fetch — the case still asserts against
// the same wire contract.
let VegoClient = null;
try {
  const mod = await import(pathToFileURL(SDK_DIST).href);
  VegoClient = mod.VegoClient;
} catch {
  // No dist build — that's OK in CI where we run the wire-level checks.
}

// ---------------------------------------------------------------------------
// Matcher — mirrors run_python.py:matches().
// ---------------------------------------------------------------------------

function matches(actual, spec) {
  if (spec === "*") {
    if (actual === null || actual === undefined) return [false, "expected non-empty, got null"];
    if ((typeof actual === "string" || Array.isArray(actual)) && actual.length === 0) {
      return [false, "expected non-empty, got empty"];
    }
    if (typeof actual === "object" && !Array.isArray(actual) && Object.keys(actual).length === 0) {
      return [false, "expected non-empty, got empty object"];
    }
    return [true, ""];
  }
  if (spec && typeof spec === "object" && !Array.isArray(spec)) {
    if (!actual || typeof actual !== "object" || Array.isArray(actual)) {
      return [false, `expected object, got ${typeof actual}`];
    }
    for (const [k, v] of Object.entries(spec)) {
      if (!(k in actual)) return [false, `missing key '${k}'`];
      const [ok, why] = matches(actual[k], v);
      if (!ok) return [false, `key '${k}': ${why}`];
    }
    return [true, ""];
  }
  if (Array.isArray(spec)) {
    if (!Array.isArray(actual) || actual.length !== spec.length) {
      return [false, "array length mismatch"];
    }
    for (let i = 0; i < spec.length; i++) {
      const [ok, why] = matches(actual[i], spec[i]);
      if (!ok) return [false, `index ${i}: ${why}`];
    }
    return [true, ""];
  }
  return actual === spec ? [true, ""] : [false, `expected ${JSON.stringify(spec)}, got ${JSON.stringify(actual)}`];
}

// ---------------------------------------------------------------------------
// SDK-routed helpers — exercise the typed surface where possible.
// ---------------------------------------------------------------------------

function sdkClient() {
  if (!VegoClient) return null;
  return new VegoClient({ baseUrl: BASE_URL });
}

async function viaSDK(caseObj) {
  const c = sdkClient();
  if (!c) return null;
  const id = caseObj.id;
  try {
    if (id === "auth-login-happy-path") {
      const out = await c.auth.login("admin@vego.sa", "test");
      return { status: 200, body: out, headers: new Headers() };
    }
    if (id === "list-devices") {
      const out = await c.devices.list();
      return { status: 200, body: out, headers: new Headers() };
    }
    if (id === "get-device-by-id") {
      const out = await c.devices.get("11111111-1111-4111-8111-111111111111");
      return { status: 200, body: out, headers: new Headers() };
    }
    if (id === "device-twin-desired-patch") {
      const out = await c.devices.patchTwinDesired(
        "11111111-1111-4111-8111-111111111111",
        { headlight: "off" },
        { ifMatch: '"mock-twin-v3"' },
      );
      return { status: 200, body: out, headers: new Headers() };
    }
    if (id === "send-command-happy-path") {
      const ack = await c.commands.dispatch(
        "11111111-1111-4111-8111-111111111111",
        { name: "unlock", idempotency_key: "11111111-aaaa-4aaa-8aaa-aaaaaaaaaaaa", user_id: 42 },
      );
      return { status: 200, body: ack, headers: new Headers() };
    }
    return null;
  } catch (err) {
    return { status: err?.status ?? 500, body: err?.body ?? null, headers: new Headers(), error: err };
  }
}

// ---------------------------------------------------------------------------
// Generic raw fetch path — used for any case the SDK helper above doesn't
// cover, plus all error-path cases (SDKs throw, we need the raw status).
// ---------------------------------------------------------------------------

async function viaFetch(caseObj) {
  const req = caseObj.request;
  if (req.mode === "sse") return runSse(caseObj);

  const url = BASE_URL + req.path;
  const init = {
    method: req.method,
    headers: { Accept: "application/json", ...(req.headers || {}) },
  };
  if (req.body !== undefined) {
    init.headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(req.body);
  }
  const res = await fetch(url, init);
  let body;
  const ct = res.headers.get("content-type") || "";
  if (ct.includes("json")) body = await res.json();
  else body = await res.text();
  return { status: res.status, body, headers: res.headers };
}

async function runSse(caseObj) {
  // Node's fetch returns a ReadableStream — we read it line-by-line.
  const req = caseObj.request;
  const ctrl = new AbortController();
  const deadline = Date.now() + (req.max_seconds ?? 12) * 1000;
  const timer = setTimeout(() => ctrl.abort(), (req.max_seconds ?? 12) * 1000 + 1000);
  try {
    const res = await fetch(BASE_URL + req.path, { headers: req.headers || {}, signal: ctrl.signal });
    if (res.status !== caseObj.expect.status) {
      return { status: res.status, body: null, headers: res.headers };
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = "";
    const events = [];
    let terminal = null;
    while (Date.now() < deadline) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      let idx;
      while ((idx = buf.indexOf("\n\n")) !== -1) {
        const chunk = buf.slice(0, idx);
        buf = buf.slice(idx + 2);
        const evtLine = chunk.split("\n").find((l) => l.startsWith("event:"));
        const evt = evtLine ? evtLine.slice(6).trim() : null;
        if (evt) {
          events.push(evt);
          if (evt === caseObj.expect.sse_terminal_event) {
            terminal = evt;
            break;
          }
        }
      }
      if (terminal) break;
    }
    return {
      status: res.status,
      body: null,
      headers: res.headers,
      sse: { events, terminal },
    };
  } finally {
    clearTimeout(timer);
  }
}

// ---------------------------------------------------------------------------
// Validator — same shape as run_python.py:run_case, ported to JS.
// ---------------------------------------------------------------------------

function validate(caseObj, resp) {
  const expect = caseObj.expect;
  if (resp.status !== expect.status) {
    return [false, `status ${resp.status} != ${expect.status}`];
  }
  if (expect.content_type) {
    const ct = resp.headers.get?.("content-type") || resp.headers["content-type"] || "";
    if (!ct.includes(expect.content_type)) {
      return [false, `content-type '${ct}' missing '${expect.content_type}'`];
    }
  }
  if (expect.header_has) {
    for (const [k, v] of Object.entries(expect.header_has)) {
      const got = resp.headers.get?.(k) ?? resp.headers[k.toLowerCase()];
      if (got !== v) return [false, `header ${k}: expected ${v}, got ${got}`];
    }
  }
  if (expect.body_is_array) {
    if (!Array.isArray(resp.body)) return [false, `expected array body`];
    if (expect.body_length !== undefined && resp.body.length !== expect.body_length) {
      return [false, `body length ${resp.body.length} != ${expect.body_length}`];
    }
    if (expect.body_array_item_has) {
      for (let i = 0; i < resp.body.length; i++) {
        const [ok, why] = matches(resp.body[i], expect.body_array_item_has);
        if (!ok) return [false, `item ${i}: ${why}`];
      }
    }
  }
  if (expect.body_has) {
    const [ok, why] = matches(resp.body, expect.body_has);
    if (!ok) return [false, why];
  }
  if (expect.body_array_at) {
    const ba = expect.body_array_at;
    let nested = resp.body;
    for (const part of (ba.path || "").split(".").filter(Boolean)) {
      if (!nested || typeof nested !== "object" || !(part in nested)) {
        return [false, `body_array_at path '${ba.path}': missing '${part}'`];
      }
      nested = nested[part];
    }
    if (!Array.isArray(nested)) return [false, `body_array_at '${ba.path}' not list`];
    if (ba.min_length !== undefined && nested.length < ba.min_length) {
      return [false, `body_array_at length ${nested.length} < ${ba.min_length}`];
    }
    if (ba.item_has) {
      const [ok, why] = matches(nested[0], ba.item_has);
      if (!ok) return [false, `body_array_at[0]: ${why}`];
    }
  }
  if (expect.signature_check) {
    const sc = expect.signature_check;
    const reqBody = caseObj.request.body || {};
    const secret = reqBody[sc.secret_from_request_body];
    const signature = resp.body?.[sc.signature_field];
    const signedBody = resp.body?.[sc.signed_body_field];
    if (!secret || !signature || !signedBody) {
      return [false, "signature_check: missing fields"];
    }
    const parts = Object.fromEntries(signature.split(",").map((p) => p.trim().split("=", 2)));
    const expected = createHmac("sha256", secret).update(`${parts.t}.${signedBody}`).digest("hex");
    if (expected !== parts.v1) return [false, `HMAC mismatch (got ${parts.v1}, want ${expected})`];
  }
  if (expect.sse_min_events !== undefined) {
    if (!resp.sse) return [false, "no sse data captured"];
    if (resp.sse.events.length < expect.sse_min_events) {
      return [false, `sse events ${resp.sse.events.length} < ${expect.sse_min_events}`];
    }
    if (expect.sse_terminal_event && resp.sse.terminal !== expect.sse_terminal_event) {
      return [false, `sse terminal '${resp.sse.terminal}' != '${expect.sse_terminal_event}'`];
    }
  }
  return [true, ""];
}

// ---------------------------------------------------------------------------
// Driver.
// ---------------------------------------------------------------------------

async function main() {
  const files = (await readdir(CASES_DIR)).filter((f) => f.endsWith(".json")).sort();
  let failed = 0;
  for (const f of files) {
    const caseObj = JSON.parse(await readFile(path.join(CASES_DIR, f), "utf8"));
    // SDK path for cases the SDK has a method for; fetch for the rest.
    let resp = await viaSDK(caseObj);
    if (!resp) resp = await viaFetch(caseObj);
    const [ok, why] = validate(caseObj, resp);
    console.log(`[${ok ? "PASS" : "FAIL"}] ${caseObj.id.padEnd(40)}  ${caseObj.title}`);
    if (!ok) {
      console.log(`        reason: ${why}`);
      failed++;
    }
    if (ok && caseObj.follow_up) {
      const fuResp = await viaFetch({ request: caseObj.follow_up.request, expect: caseObj.follow_up.expect });
      const [fok, fwhy] = validate({ expect: caseObj.follow_up.expect }, fuResp);
      if (!fok) {
        console.log(`        follow_up: ${fwhy}`);
        failed++;
      }
    }
  }
  if (failed > 0) {
    console.error(`\n${failed} case(s) failed.`);
    process.exit(1);
  }
  console.log(`\nAll ${files.length} cases passed.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(2);
});
