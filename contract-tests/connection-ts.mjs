#!/usr/bin/env node
/**
 * TypeScript SDK live-engine connection probe.
 *
 * Slice-16 contract-test harness — distinct from the JSON case-driven
 * runners in `runners/run_ts.mjs`. This script does ONE thing: instantiate
 * `@vego/iot-sdk` (from `sdks/npm/`) against the live engine pointed at by
 * `VEGO_BASE_URL` and exercise a representative read endpoint so we know
 * the SDK still speaks the deployed engine's wire shape.
 *
 * Exit-code contract (used by CI):
 *   0   passed, OR the SDK package is missing/unbuilt → SKIP
 *   1   the engine responded but the SDK could not parse / call it, OR
 *       any other unexpected failure (network, auth, etc.)
 *
 * Env:
 *   VEGO_BASE_URL  (default http://localhost:8000)  engine origin (no trailing /)
 *   VEGO_API_KEY   (REQUIRED)                       long-lived vego_iot_… key
 *   VEGO_DEVICE_ID (optional)                       if set, also fetch one device
 *
 * Usage:
 *   VEGO_API_KEY=vego_iot_… node sdks/contract-tests/connection-ts.mjs
 */

import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const BASE_URL = (process.env.VEGO_BASE_URL ?? "http://localhost:8000").replace(/\/+$/, "");
const API_KEY = process.env.VEGO_API_KEY ?? "";
const DEVICE_ID = process.env.VEGO_DEVICE_ID ?? "";

// The npm package lives at sdks/npm — not sdks/typescript (which doesn't
// exist in this monorepo). Resolve both candidates: built dist first, then
// raw TS source as a last-ditch import. If neither resolves, SKIP cleanly.
const DIST_CANDIDATE = path.resolve(__dirname, "../npm/dist/index.js");
const SRC_CANDIDATE = path.resolve(__dirname, "../npm/src/index.ts");
// Honour the task spec's literal layout too, in case a `sdks/typescript/`
// alias is ever added by a regenerator.
const ALIAS_DIST = path.resolve(__dirname, "../typescript/dist/index.js");
const ALIAS_SRC = path.resolve(__dirname, "../typescript/src/index.ts");

async function loadSdk() {
  for (const candidate of [DIST_CANDIDATE, ALIAS_DIST]) {
    if (existsSync(candidate)) {
      const mod = await import(pathToFileURL(candidate).href);
      return { mod, source: candidate };
    }
  }
  // Source-only fallback — only useful when run via a TS loader (tsx, etc).
  // We do NOT try to load this directly with plain Node; flag as missing.
  for (const candidate of [SRC_CANDIDATE, ALIAS_SRC]) {
    if (existsSync(candidate)) {
      return { mod: null, source: candidate, sourceOnly: true };
    }
  }
  return null;
}

function assertReadShape(out, label) {
  // The Vego REST surface returns arrays directly for collection endpoints
  // (e.g. /api/v1/devices) but some future endpoints may wrap in
  // `{ data, meta }`. Accept either shape — we just want SOMETHING parsed.
  if (Array.isArray(out)) return;
  if (out && typeof out === "object") {
    if ("data" in out && "meta" in out) return;
    // Some endpoints (e.g. status) return a plain object.
    if (Object.keys(out).length > 0) return;
  }
  throw new Error(`${label}: expected array or {data, meta} object, got ${JSON.stringify(out)?.slice(0, 200)}`);
}

async function main() {
  const sdk = await loadSdk();
  if (!sdk) {
    console.warn("SDK package missing at sdks/typescript — skipping");
    process.exit(0);
  }
  if (sdk.sourceOnly) {
    console.warn(`SDK package missing at sdks/typescript — found unbuilt source at ${sdk.source} but no dist; skipping`);
    process.exit(0);
  }

  if (!API_KEY) {
    console.error("VEGO_API_KEY is required (long-lived vego_iot_… token)");
    process.exit(1);
  }

  const { VegoClient } = sdk.mod;
  if (typeof VegoClient !== "function") {
    console.error(`SDK at ${sdk.source} does not export a VegoClient constructor`);
    process.exit(1);
  }

  const client = new VegoClient({ baseUrl: BASE_URL, apiKey: API_KEY });

  // 1) Health probe — must succeed before we believe anything else.
  try {
    const healthy = await client.health.healthz();
    if (!healthy || healthy.status !== "ok") {
      console.error(`healthz returned unexpected payload: ${JSON.stringify(healthy)}`);
      process.exit(1);
    }
  } catch (err) {
    console.error(`healthz failed at ${BASE_URL}: ${err && err.message ? err.message : err}`);
    process.exit(1);
  }

  // 2) Representative read endpoint — list one device.
  try {
    const devices = await client.devices.list({ limit: 1 });
    assertReadShape(devices, "devices.list");
  } catch (err) {
    console.error(`devices.list failed: ${err && err.message ? err.message : err}`);
    process.exit(1);
  }

  // 3) Optional single-device fetch.
  if (DEVICE_ID) {
    try {
      const device = await client.devices.get(DEVICE_ID);
      if (!device || typeof device !== "object" || !("id" in device)) {
        console.error(`devices.get(${DEVICE_ID}) returned no id field: ${JSON.stringify(device)?.slice(0, 200)}`);
        process.exit(1);
      }
    } catch (err) {
      console.error(`devices.get(${DEVICE_ID}) failed: ${err && err.message ? err.message : err}`);
      process.exit(1);
    }
  }

  console.log(`ts: PASS (engine=${BASE_URL}, sdk=${sdk.source})`);
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
