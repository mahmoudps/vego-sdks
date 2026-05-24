/**
 * Unit tests for the new resource modules. Each resource is exercised
 * against a stub VegoClient that records every ``request(method, path,
 * opts)`` call so we can assert HTTP shape without spinning up the
 * engine. 30+ assertions covering every method.
 */

import { describe, expect, it, vi, beforeEach } from "vitest";

import { MeResource } from "../me.js";
import { MaintenanceResource } from "../maintenance.js";
import { NotificationsResource } from "../notifications.js";
import { OperatorsResource } from "../operators.js";
import { ReportsResource } from "../reports.js";
import { TenantsResource } from "../tenants.js";
import { ProductsResource } from "../products.js";
import { OtaCampaignsResource } from "../ota-campaigns.js";
import { GeofencesResource } from "../geofences.js";
import { AuditResource } from "../audit.js";
import { VegoClient } from "../../client.js";

/** Record of every (method, path, opts) tuple seen during a test. */
interface Call {
  method: string;
  path: string;
  opts: Record<string, unknown> | undefined;
}

/** Minimal stub matching the ``VegoClient.request`` signature. */
function makeStub(responses: unknown[] = [{}]) {
  const calls: Call[] = [];
  let idx = 0;
  const request = vi.fn(
    async (method: string, path: string, opts?: Record<string, unknown>) => {
      calls.push({ method, path, opts });
      const r = responses[idx] ?? responses[responses.length - 1];
      idx += 1;
      return r;
    },
  );
  // Cast through unknown — we only access `request`.
  const client = { request } as unknown as import("../../client.js").VegoClient;
  return { client, calls, request };
}

describe("MeResource", () => {
  let stub: ReturnType<typeof makeStub>;
  beforeEach(() => {
    stub = makeStub([
      { sub: "u1", type: "user", scopes: [], now: "2026-01-01T00:00:00Z" },
      { data: [], meta: { total: 0, limit: 200 } },
      { data: [], meta: { total: 0, truncated: false }, async_tracker: null },
      { status: "scheduled" },
    ]);
  });

  it("get() hits GET /me", async () => {
    const me = new MeResource(stub.client);
    const out = await me.get();
    expect(out).toEqual(expect.objectContaining({ sub: "u1" }));
    expect(stub.calls[0]).toEqual({ method: "GET", path: "/api/v1/me", opts: undefined });
  });

  it("audit() passes limit through the query", async () => {
    const me = new MeResource(stub.client);
    await me.get();
    await me.audit({ limit: 50 });
    expect(stub.calls[1].method).toBe("GET");
    expect(stub.calls[1].path).toBe("/api/v1/me/audit");
    expect(stub.calls[1].opts).toEqual({ query: { limit: 50 } });
  });

  it("dataExport() is POST with no body", async () => {
    const me = new MeResource(stub.client);
    await me.get();
    await me.audit();
    await me.dataExport();
    expect(stub.calls[2]).toEqual({
      method: "POST",
      path: "/api/v1/me/data-export",
      opts: undefined,
    });
  });

  it("delete() forwards the reason, omits body when absent", async () => {
    const a = makeStub([{}, {}]);
    const me = new MeResource(a.client);
    await me.delete("leaving");
    await me.delete();
    expect(a.calls[0].opts).toEqual({ body: { reason: "leaving" } });
    expect(a.calls[1].opts).toEqual({ body: undefined });
  });
});

describe("MaintenanceResource", () => {
  it("covers list / create / update / close", async () => {
    const stub = makeStub([
      { data: [{ id: "t1" }] },
      { id: "t2" },
      { id: "t1" },
      { id: "t1" },
    ]);
    const m = new MaintenanceResource(stub.client);
    expect(await m.list()).toEqual([{ id: "t1" }]);
    expect(stub.calls[0]).toEqual({ method: "GET", path: "/api/v1/maintenance", opts: undefined });

    await m.create({ device_id: "d1", reason: "swap" });
    expect(stub.calls[1].method).toBe("POST");
    expect(stub.calls[1].opts).toEqual({ body: { device_id: "d1", reason: "swap" } });

    await m.update("t1", { status: "closed" });
    expect(stub.calls[2]).toEqual({
      method: "PATCH",
      path: "/api/v1/maintenance/t1",
      opts: { body: { status: "closed" } },
    });

    await m.close("t1");
    expect(stub.calls[3]).toEqual({
      method: "POST",
      path: "/api/v1/maintenance/t1/close",
      opts: undefined,
    });
  });
});

describe("NotificationsResource", () => {
  it("list/ack/persistentAck/dismiss/myAcks/unacked all map to the right routes", async () => {
    const stub = makeStub([
      { data: [], meta: { total: 0, unread: 0 } },
      { status: "acked", id: "n1" },
      { status: "created", ack: {} },
      { status: "created", ack: {} },
      { data: [], meta: { count: 0 } },
      { data: [], meta: { total: 0, acked: 0, unacked: 0 } },
    ]);
    const n = new NotificationsResource(stub.client);

    await n.list({ kind: "alarm", unread_only: true, limit: 50 });
    expect(stub.calls[0].opts).toEqual({
      query: { kind: "alarm", unread_only: true, limit: 50 },
    });

    await n.ack("evt-1");
    expect(stub.calls[1].path).toBe("/api/v1/notifications/evt-1/ack");

    await n.persistentAck({ event_id: "evt-1", kind: "alarm" });
    expect(stub.calls[2]).toEqual({
      method: "POST",
      path: "/api/v1/notifications/persistent-ack",
      opts: { body: { event_id: "evt-1", kind: "alarm" } },
    });

    await n.dismiss("evt-2");
    expect(stub.calls[3].path).toBe("/api/v1/notifications/evt-2/dismiss");

    await n.myAcks({ limit: 10 });
    expect(stub.calls[4].path).toBe("/api/v1/notifications/my-acks");

    await n.unacked({ kind: "insight" });
    expect(stub.calls[5].opts).toEqual({ query: { kind: "insight" } });
  });
});

describe("OperatorsResource", () => {
  it("covers list / invite / patch / delete", async () => {
    const stub = makeStub([
      { data: [{ id: "o1" }] },
      { id: "o2" },
      { id: "o1" },
      { status: "deleted" },
    ]);
    const o = new OperatorsResource(stub.client);
    expect(await o.list()).toEqual([{ id: "o1" }]);
    await o.invite({ email: "a@b.com", role: "viewer" });
    expect(stub.calls[1].opts).toEqual({ body: { email: "a@b.com", role: "viewer" } });
    await o.patch("o1", { role: "admin" });
    expect(stub.calls[2].method).toBe("PATCH");
    expect(stub.calls[2].path).toBe("/api/v1/operators/o1");
    await o.delete("o1");
    expect(stub.calls[3].method).toBe("DELETE");
  });
});

describe("ReportsResource", () => {
  it("list/runJson/runCsv pass query params and accept headers", async () => {
    const stub = makeStub([
      { data: [{ id: "r1", title: "", description: "", params: [] }] },
      { data: [], total: 0 },
      new Blob(["a,b,c"]),
    ]);
    const r = new ReportsResource(stub.client);
    expect(await r.list()).toEqual([
      { id: "r1", title: "", description: "", params: [] },
    ]);

    await r.runJson("device_health", { since: "2025-01-01" });
    expect(stub.calls[1].path).toBe("/api/v1/reports/device_health.json");
    expect(stub.calls[1].opts).toEqual({ query: { since: "2025-01-01" } });

    await r.runCsv("device_health", { since: "2025-01-01" });
    expect(stub.calls[2].path).toBe("/api/v1/reports/device_health.csv");
    expect(stub.calls[2].opts).toEqual({
      query: { since: "2025-01-01" },
      headers: { Accept: "text/csv" },
    });
  });
});

describe("TenantsResource", () => {
  it("covers list / get / patch", async () => {
    const stub = makeStub([
      { data: [{ slug: "default" }] },
      { slug: "default" },
      { slug: "default", quota: { devices: 1000 } },
    ]);
    const t = new TenantsResource(stub.client);
    expect(await t.list()).toEqual([{ slug: "default" }]);
    await t.get("default");
    expect(stub.calls[1].path).toBe("/api/v1/tenants/default");
    await t.patch("default", { quota: { devices: 1000 } });
    expect(stub.calls[2].method).toBe("PATCH");
    expect(stub.calls[2].opts).toEqual({ body: { quota: { devices: 1000 } } });
  });
});

describe("ProductsResource", () => {
  it("covers list / get / doc + docUrl helper", async () => {
    const stub = makeStub([
      { data: [], meta: { total: 0, products: 0, bindings: 0, companies: 0 } },
      { slug: "scooter-x1" },
      new Blob([new Uint8Array([1, 2, 3])]),
    ]);
    const p = new ProductsResource(stub.client);
    await p.list({ company: "vego" });
    expect(stub.calls[0].opts).toEqual({ query: { company: "vego" } });
    await p.get("scooter-x1");
    expect(stub.calls[1].path).toBe("/api/v1/products/scooter-x1");
    await p.doc("scooter-x1", "datasheet.pdf");
    expect(stub.calls[2].path).toBe("/api/v1/products/scooter-x1/docs/datasheet.pdf");
    expect(stub.calls[2].opts).toEqual({
      headers: { Accept: "application/octet-stream" },
    });
    expect(p.docUrl("https://x/", "s/", "f g.pdf")).toBe(
      "https://x/api/v1/products/s%2F/docs/f%20g.pdf",
    );
  });
});

describe("OtaCampaignsResource", () => {
  it("covers list/create/get/devices + every lifecycle action", async () => {
    const stub = makeStub([
      { data: [{ id: "c1" }] },
      { id: "c2" },
      { id: "c1" },
      { data: [] },
      { id: "c1", status: "running" },
      { id: "c1", status: "paused" },
      { id: "c1", status: "running" },
      { id: "c1", status: "aborted" },
      { id: "c1", status: "rolled_back" },
    ]);
    const o = new OtaCampaignsResource(stub.client);
    expect(await o.list({ status_filter: "running" })).toEqual([{ id: "c1" }]);
    expect(stub.calls[0].opts).toEqual({ query: { status_filter: "running" } });

    await o.create({ name: "x", firmware_image_id: "fw1" });
    expect(stub.calls[1].opts).toEqual({
      body: { name: "x", firmware_image_id: "fw1" },
    });
    await o.get("c1");
    await o.devices("c1");
    expect(stub.calls[3].path).toBe("/api/v1/ota/campaigns/c1/devices");

    await o.start("c1");
    await o.pause("c1");
    await o.resume("c1");
    await o.abort("c1");
    await o.rollback("c1");
    expect(stub.calls.slice(-5).map((c) => c.path)).toEqual([
      "/api/v1/ota/campaigns/c1/start",
      "/api/v1/ota/campaigns/c1/pause",
      "/api/v1/ota/campaigns/c1/resume",
      "/api/v1/ota/campaigns/c1/abort",
      "/api/v1/ota/campaigns/c1/rollback",
    ]);
    expect(stub.calls.slice(-5).every((c) => c.method === "POST")).toBe(true);
  });
});

describe("GeofencesResource", () => {
  it("covers list / get / status / simulate / create / update / delete", async () => {
    const stub = makeStub([
      { data: [{ id: "g1" }] },
      { id: "g1" },
      [{ device_id: "d1", geofence_id: "g1", inside: true }],
      [{ device_id: "d1", geofence_id: "g1", inside: true }],
      { geofence_id: "g1", inside: true, matched_rules: [] },
      { id: "g2" },
      { id: "g1" },
      { status: "deleted" },
    ]);
    const g = new GeofencesResource(stub.client);
    expect(await g.list()).toEqual([{ id: "g1" }]);
    await g.get("g1");
    expect(stub.calls[1].path).toBe("/api/v1/geofences/g1");
    await g.status();
    expect(stub.calls[2].path).toBe("/api/v1/geofences/status");
    await g.statusFor("g1");
    expect(stub.calls[3].path).toBe("/api/v1/geofences/g1/status");
    await g.simulate("g1", { lat: 24.7, lng: 46.6 });
    expect(stub.calls[4]).toEqual({
      method: "POST",
      path: "/api/v1/geofences/g1/simulate",
      opts: { body: { lat: 24.7, lng: 46.6 } },
    });
    await g.create({ name: "n", polygon: {}, tags: { color: "red" } });
    expect(stub.calls[5].opts).toEqual({
      body: { name: "n", polygon: {}, tags: { color: "red" } },
    });
    await g.update("g1", { name: "n2", polygon: {} }, { ifMatch: '"abc"' });
    expect(stub.calls[6]).toEqual({
      method: "PATCH",
      path: "/api/v1/geofences/g1",
      opts: { body: { name: "n2", polygon: {} }, headers: { "If-Match": '"abc"' } },
    });
    await g.delete("g1", { ifMatch: '"abc"' });
    expect(stub.calls[7]).toEqual({
      method: "DELETE",
      path: "/api/v1/geofences/g1",
      opts: { headers: { "If-Match": '"abc"' } },
    });
  });
});

describe("VegoClient resource surface", () => {
  it("exposes every typed panel resource on the top-level client", () => {
    const client = new VegoClient({
      baseUrl: "https://example.invalid",
      apiKey: "vego_iot_test",
      fetch: vi.fn() as unknown as typeof fetch,
    });

    expect(client.me).toBeInstanceOf(MeResource);
    expect(client.audit).toBeInstanceOf(AuditResource);
    expect(client.maintenance).toBeInstanceOf(MaintenanceResource);
    expect(client.notifications).toBeInstanceOf(NotificationsResource);
    expect(client.operators).toBeInstanceOf(OperatorsResource);
    expect(client.reports).toBeInstanceOf(ReportsResource);
    expect(client.tenants).toBeInstanceOf(TenantsResource);
    expect(client.products).toBeInstanceOf(ProductsResource);
    expect(client.otaCampaigns).toBeInstanceOf(OtaCampaignsResource);
    expect(client.geofences).toBeInstanceOf(GeofencesResource);
  });
});

describe("AuditResource", () => {
  it("list() forwards limit through the query", async () => {
    const stub = makeStub([{ data: [], meta: { total: 0, limit: 200 } }]);
    const a = new AuditResource(stub.client);
    await a.list({ limit: 100 });
    expect(stub.calls[0]).toEqual({
      method: "GET",
      path: "/api/v1/audit",
      opts: { query: { limit: 100 } },
    });
  });
});
