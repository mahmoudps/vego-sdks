/**
 * `/audit` — admin-wide audit log (RFC §13.2).
 *
 * The endpoint is admin-scope. Operators wanting their own trail should
 * use ``MeResource.audit()`` instead, which scopes by ``actor_id``.
 */

import type { VegoClient } from "../client.js";
import type { AuditRow } from "./me.js";

export type { AuditRow } from "./me.js";

export interface AuditResponse {
  data: AuditRow[];
  meta: { total: number; limit: number };
}

export class AuditResource {
  constructor(private readonly c: VegoClient) {}

  /** GET /api/v1/audit — admin audit log. Engine caps ``limit`` at
   *  1000 (default 200). */
  list(params: { limit?: number } = {}): Promise<AuditResponse> {
    return this.c.request("GET", "/api/v1/audit", {
      query: params as Record<string, unknown>,
    });
  }
}
