"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/index.ts
var index_exports = {};
__export(index_exports, {
  VegoClient: () => VegoClient2,
  VegoError: () => VegoError,
  openStream: () => openStream
});
module.exports = __toCommonJS(index_exports);

// src/types.ts
var VegoError = class extends Error {
  status;
  detail;
  body;
  constructor(status, detail, body) {
    super(`Vego API error ${status}: ${detail}`);
    this.status = status;
    this.detail = detail;
    this.body = body;
  }
};

// src/client.ts
var VegoClient = class {
  baseUrl;
  _token;
  timeoutMs;
  _fetch;
  onResponse;
  auth;
  devices;
  commands;
  events;
  vendors;
  health;
  ota;
  simulators;
  status;
  admin;
  constructor(opts) {
    if (!opts.baseUrl) throw new Error("VegoClient: baseUrl is required");
    if (opts.token && opts.apiKey) {
      throw new Error("VegoClient: pass either `token` (JWT) or `apiKey`, not both");
    }
    this.baseUrl = opts.baseUrl.replace(/\/+$/, "");
    this._token = opts.token ?? opts.apiKey;
    this.timeoutMs = opts.timeoutMs ?? 15e3;
    this._fetch = opts.fetch ?? fetch.bind(globalThis);
    this.onResponse = opts.onResponse;
    this.auth = new AuthResource(this);
    this.devices = new DevicesResource(this);
    this.commands = new CommandsResource(this);
    this.events = new EventsResource(this);
    this.vendors = new VendorsResource(this);
    this.health = new HealthResource(this);
    this.ota = new OtaResource(this);
    this.simulators = new SimulatorsResource(this);
    this.status = new StatusResource(this);
    this.admin = new AdminResource(this);
  }
  /** Currently-set JWT, if any. Returned untouched (no escaping). */
  get token() {
    return this._token;
  }
  setToken(token) {
    this._token = token;
  }
  /** Low-level request helper — exposed so callers can hit not-yet-typed
   * endpoints without dropping out of the SDK.
   *
   * Pass ``bodyRaw: true`` to send ``body`` as-is (e.g. a FormData for
   * multipart uploads); otherwise the body is JSON-stringified and
   * ``Content-Type: application/json`` is forced. */
  async request(method, path, opts = {}) {
    const url = new URL(this.baseUrl + path);
    if (opts.query) {
      for (const [k, v] of Object.entries(opts.query)) {
        if (v === void 0 || v === null) continue;
        url.searchParams.set(k, String(v));
      }
    }
    const headers = {
      "Accept": "application/json",
      ...opts.headers ?? {}
    };
    if (this._token) headers["Authorization"] = `Bearer ${this._token}`;
    if (opts.body !== void 0 && !opts.bodyRaw) {
      headers["Content-Type"] = "application/json";
    }
    let bodyToSend;
    if (opts.body !== void 0) {
      bodyToSend = opts.bodyRaw ? opts.body : JSON.stringify(opts.body);
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), this.timeoutMs);
    let res;
    try {
      res = await this._fetch(url.toString(), {
        method,
        headers,
        body: bodyToSend,
        signal: ctrl.signal
      });
    } finally {
      clearTimeout(timer);
    }
    this.onResponse?.({ method, url: url.toString() }, res);
    if (res.status === 204) return void 0;
    const ct = res.headers.get("content-type") ?? "";
    const data = ct.includes("json") ? await res.json() : await res.text();
    if (!res.ok) {
      const detail = isObject(data) && typeof data.detail === "string" ? data.detail : res.statusText;
      throw new VegoError(res.status, detail, data);
    }
    return data;
  }
};
var AuthResource = class {
  constructor(c) {
    this.c = c;
  }
  c;
  /** POST /api/v1/auth/login — accepts email + password, returns a JWT.
   * Also persists the token on the client so subsequent calls are
   * authenticated; pass ``{ persist: false }`` to opt out. */
  async login(email, password, opts = {}) {
    const out = await this.c.request("POST", "/api/v1/auth/login", {
      body: { email, password }
    });
    if (opts.persist !== false) this.c.setToken(out.access_token);
    return out;
  }
  async me() {
    return this.c.request("GET", "/api/v1/auth/me");
  }
  logout() {
    this.c.setToken(void 0);
  }
};
var DevicesResource = class {
  constructor(c) {
    this.c = c;
  }
  c;
  list(query = {}) {
    return this.c.request("GET", "/api/v1/devices", { query });
  }
  get(id) {
    return this.c.request("GET", `/api/v1/devices/${encodeURIComponent(id)}`);
  }
  update(id, patch) {
    return this.c.request("PATCH", `/api/v1/devices/${encodeURIComponent(id)}`, { body: patch });
  }
  /** Soft-delete the device (preserves event history). Admin scope only. */
  delete(id) {
    return this.c.request("DELETE", `/api/v1/devices/${encodeURIComponent(id)}`);
  }
  /** Recent transport sessions for the device (TCP / MQTT / BLE handshakes). */
  sessions(id) {
    return this.c.request("GET", `/api/v1/devices/${encodeURIComponent(id)}/sessions`);
  }
};
var CommandsResource = class {
  constructor(c) {
    this.c = c;
  }
  c;
  /** POST /api/v1/commands — dispatch a canonical command. The SDK
   * synthesises an idempotency_key when the caller omits it so retries
   * are safe. */
  async dispatch(device_id, command, opts = {}) {
    const body = {
      device_id,
      command: {
        idempotency_key: command.idempotency_key ?? crypto.randomUUID(),
        ...command
      },
      transport: opts.transport
    };
    return this.c.request("POST", "/api/v1/commands", { body });
  }
  /** GET /api/v1/canonical/schemas — JSON-Schema definitions for every
   * command + category mapping. Used by the SPA's CommandConsole to
   * render dynamic forms. */
  schemas() {
    return this.c.request("GET", "/api/v1/canonical/schemas");
  }
};
var EventsResource = class {
  constructor(c) {
    this.c = c;
  }
  c;
  query(q = {}) {
    return this.c.request("GET", "/api/v1/events", { query: q });
  }
};
var VendorsResource = class {
  constructor(c) {
    this.c = c;
  }
  c;
  list() {
    return this.c.request("GET", "/api/v1/vendors");
  }
  /** GET /api/v1/vendors/{name}/catalog — vendor-specific vocabulary
   * (voice IDs, parameter names, alarms…) so clients can render typed
   * pickers without hard-coding each vendor's vocabulary. */
  catalog(name) {
    return this.c.request("GET", `/api/v1/vendors/${encodeURIComponent(name)}/catalog`);
  }
};
var HealthResource = class {
  constructor(c) {
    this.c = c;
  }
  c;
  healthz() {
    return this.c.request("GET", "/api/v1/healthz");
  }
  readyz() {
    return this.c.request("GET", "/api/v1/readyz");
  }
};
var StatusResource = class {
  constructor(c) {
    this.c = c;
  }
  c;
  /** GET /api/v1/status — engine subsystems + adapters + protocols. */
  get() {
    return this.c.request("GET", "/api/v1/status");
  }
};
var OtaResource = class {
  constructor(c) {
    this.c = c;
  }
  c;
  list() {
    return this.c.request("GET", "/api/v1/ota/firmware");
  }
  /** Upload a firmware image. The browser builds the multipart body from
   * a `File`/`Blob`; Node callers pass a `Buffer` (which the global
   * ``Blob`` polyfill on Node 18+ converts cleanly). */
  async upload(opts) {
    const fd = new FormData();
    fd.set("vendor", opts.vendor);
    fd.set("hardware_type", opts.hardwareType);
    fd.set("version", opts.version);
    if (opts.notes) fd.set("notes", opts.notes);
    const blob = opts.file instanceof Blob ? opts.file : new Blob([opts.file], { type: "application/octet-stream" });
    fd.set("file", blob, opts.filename ?? `${opts.vendor}-${opts.version}.bin`);
    return this.c.request("POST", "/api/v1/ota/firmware", {
      body: fd,
      // Let fetch set the multipart boundary itself; force-skip JSON shape.
      bodyRaw: true
    });
  }
  jobs() {
    return this.c.request("GET", "/api/v1/ota/jobs");
  }
};
var SimulatorsResource = class {
  constructor(c) {
    this.c = c;
  }
  c;
  list() {
    return this.c.request("GET", "/api/v1/simulators");
  }
  spawn(req) {
    return this.c.request("POST", "/api/v1/simulators/spawn", { body: req });
  }
  stop(id) {
    return this.c.request("DELETE", `/api/v1/simulators/${encodeURIComponent(id)}`);
  }
};
var AdminResource = class {
  constructor(c) {
    this.c = c;
  }
  c;
  apiKeys = {
    /** Mint a new API key. Either pass ``role`` (one of the curated
     * preset names from ``apiKeys.roles()``) to get a vetted scope
     * bundle, or pass ``scopes`` directly for hand-picked permissions.
     * Both can be combined — the union is granted, with no duplicates.
     *
     * The full ``vego_iot_…`` token is returned ONLY at creation time;
     * persist it immediately, the server only keeps SHA-256(token) + a
     * 4-char prefix afterwards. */
    create: (body) => this.c.request("POST", "/api/v1/admin/api-keys", { body }),
    list: () => this.c.request("GET", "/api/v1/admin/api-keys"),
    /** Revoke a key. Cache is invalidated immediately — the next request
     * with the revoked key returns 401 within milliseconds. */
    revoke: (id) => this.c.request("DELETE", `/api/v1/admin/api-keys/${encodeURIComponent(id)}`),
    /** GET /api/v1/admin/api-keys/scopes — flat catalogue of grantable
     * scope strings (`events:read`, `commands:write`, `admin:*`, …). */
    scopes: () => this.c.request("GET", "/api/v1/admin/api-keys/scopes"),
    /** GET /api/v1/admin/api-keys/roles — curated role presets the SPA
     * uses for its "New API Key" picker. Use these to render the same
     * picker in your own admin UI. */
    roles: () => this.c.request("GET", "/api/v1/admin/api-keys/roles"),
    /** GET /api/v1/admin/api-keys/permissions — scopes grouped by
     * resource (devices / events / commands / OTA / admin). Drives the
     * grouped fine-tuning view in the SPA. */
    permissions: () => this.c.request("GET", "/api/v1/admin/api-keys/permissions")
  };
  webhooks = {
    create: (body) => this.c.request("POST", "/api/v1/admin/webhooks", { body }),
    list: () => this.c.request("GET", "/api/v1/admin/webhooks"),
    update: (id, patch) => this.c.request("PATCH", `/api/v1/admin/webhooks/${encodeURIComponent(id)}`, { body: patch }),
    delete: (id) => this.c.request("DELETE", `/api/v1/admin/webhooks/${encodeURIComponent(id)}`),
    /** Recent webhook delivery attempts. Pass ``since`` to scope a
     * window; pass ``min_attempt=2`` to surface retries only. */
    deliveries: (query = {}) => this.c.request("GET", "/api/v1/admin/webhooks/deliveries", { query })
  };
  services = {
    /** Force the MQTT bridge to drop + reconnect (use after a broker
     * password rotation). */
    mqttReconnect: () => this.c.request("POST", "/api/v1/admin/services/mqtt/reconnect"),
    /** Re-discover vendor adapters via entry points + local-register
     * fallback. Picks up newly-installed plug-ins without restarting
     * the container. */
    pluginsReload: () => this.c.request("POST", "/api/v1/admin/services/plugins/reload"),
    /** Drop all in-memory caches (API-key cache, schema cache, …). */
    cacheClear: () => this.c.request("POST", "/api/v1/admin/services/cache/clear"),
    /** Flush queued webhook deliveries immediately. */
    webhooksFlush: () => this.c.request("POST", "/api/v1/admin/services/webhooks/flush")
  };
};
function isObject(x) {
  return !!x && typeof x === "object" && !Array.isArray(x);
}

// src/ws.ts
function openStream(baseUrl, token, opts = {}) {
  const url = buildWsUrl(baseUrl, token, opts);
  const WSCtor = opts.WebSocketImpl ?? globalThis.WebSocket;
  if (!WSCtor) {
    throw new Error("openStream: no WebSocket implementation available \u2014 pass WebSocketImpl in Node < 22");
  }
  const initialBackoff = opts.backoffMs ?? 1e3;
  const maxAttempts = opts.maxAttempts ?? Number.POSITIVE_INFINITY;
  let ws = null;
  let attempt = 0;
  let closed = false;
  let resolveNext = null;
  const buffer = [];
  const connect = () => {
    if (closed) return;
    attempt++;
    ws = new WSCtor(url);
    ws.onopen = () => {
      attempt = 0;
      opts.onConnect?.();
    };
    ws.onmessage = (e) => {
      try {
        const ev = JSON.parse(typeof e.data === "string" ? e.data : new TextDecoder().decode(e.data));
        if (resolveNext) {
          const r = resolveNext;
          resolveNext = null;
          r({ value: ev, done: false });
        } else {
          buffer.push(ev);
          if (buffer.length > 1e4) buffer.splice(0, buffer.length - 1e4);
        }
      } catch {
      }
    };
    ws.onclose = (e) => {
      opts.onDisconnect?.(`code=${e.code} reason=${e.reason || "\u2014"}`);
      if (closed) return;
      if (attempt >= maxAttempts) {
        closed = true;
        if (resolveNext) {
          resolveNext({ value: void 0, done: true });
          resolveNext = null;
        }
        return;
      }
      const delay = Math.min(3e4, initialBackoff * 2 ** (attempt - 1));
      setTimeout(connect, delay);
    };
    ws.onerror = () => {
    };
  };
  connect();
  const iterator = {
    next() {
      if (buffer.length) {
        return Promise.resolve({ value: buffer.shift(), done: false });
      }
      if (closed) return Promise.resolve({ value: void 0, done: true });
      return new Promise((r) => {
        resolveNext = r;
      });
    },
    return() {
      closed = true;
      try {
        ws?.close();
      } catch {
      }
      return Promise.resolve({ value: void 0, done: true });
    }
  };
  return {
    [Symbol.asyncIterator]: () => iterator,
    close() {
      closed = true;
      try {
        ws?.close();
      } catch {
      }
      if (resolveNext) {
        resolveNext({ value: void 0, done: true });
        resolveNext = null;
      }
    },
    get connected() {
      return ws?.readyState === 1;
    }
  };
}
function buildWsUrl(baseUrl, token, opts) {
  const wsBase = baseUrl.replace(/^http/, "ws").replace(/\/+$/, "");
  const url = new URL(wsBase + "/ws");
  url.searchParams.set("token", token);
  if (opts.device_id) url.searchParams.set("device_id", opts.device_id);
  if (opts.kinds && opts.kinds.length) {
    url.searchParams.set("kinds", opts.kinds.join(","));
  }
  return url.toString();
}

// src/index.ts
var VegoClient2 = class extends VegoClient {
  /** Open a long-lived event stream over the engine's WS endpoint. The
   * returned iterable yields canonical events forever (or until you
   * call ``.close()``); auto-reconnects with exponential backoff. */
  stream(opts = {}) {
    if (!this.token) {
      throw new Error("VegoClient.stream: not authenticated \u2014 call auth.login first");
    }
    return openStream(this.baseUrl, this.token, opts);
  }
};
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  VegoClient,
  VegoError,
  openStream
});
