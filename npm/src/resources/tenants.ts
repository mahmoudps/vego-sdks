/**
 * `/tenants/*` — admin tenant management (RFC §16).
 *
 * The engine ships in single-tenant mode until RFC-005 lands. List
 * returns one row in that case (the default tenant); the API surface
 * exists today so callers can prepare for multi-tenant.
 */

import type { VegoClient } from "../client.js";

export interface Tenant {
  id: string;
  slug: string;
  name: string;
  /** Soft quotas — typed ``Record<string, number>`` because the engine
   *  may add new dimensions without an SDK bump. Known keys: ``devices``,
   *  ``api_keys``, ``operators``. */
  quota: Record<string, number>;
  /** Live counter snapshot, refreshed on every GET. */
  usage: Record<string, number>;
  note?: string;
}

export interface TenantListResponse {
  data: Tenant[];
}

export interface TenantQuotaPatch {
  quota: Record<string, number>;
}

export class TenantsResource {
  constructor(private readonly c: VegoClient) {}

  /** GET /api/v1/tenants — every tenant the caller is allowed to see. */
  async list(): Promise<Tenant[]> {
    const res = await this.c.request<TenantListResponse>(
      "GET",
      "/api/v1/tenants",
    );
    return res.data;
  }

  /** GET /api/v1/tenants/{slug} — tenant detail. */
  get(slug: string): Promise<Tenant> {
    return this.c.request(
      "GET",
      `/api/v1/tenants/${encodeURIComponent(slug)}`,
    );
  }

  /** PATCH /api/v1/tenants/{slug} — adjust quotas. Only the ``quota``
   *  bag is mutable; the rest is read-only metadata. */
  patch(slug: string, body: TenantQuotaPatch): Promise<Tenant> {
    return this.c.request(
      "PATCH",
      `/api/v1/tenants/${encodeURIComponent(slug)}`,
      { body },
    );
  }
}
