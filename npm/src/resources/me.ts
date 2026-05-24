/**
 * `/me/*` — self-service operator endpoints (RFC §13.2).
 *
 * Every method here is authenticated but NOT admin-only. Each operator
 * owns their identity, audit trail, data export and deletion.
 */

import type { VegoClient } from "../client.js";

/** Caller's principal — claims + activity tag from `GET /me`. */
export interface MeOut {
  sub: string;
  type: string;
  role?: string | null;
  scopes: string[];
  name?: string | null;
  email?: string | null;
  /** ISO timestamp of server clock when the request was answered. */
  now: string;
}

/** One audit row in the operator's own trail. */
export interface AuditRow {
  id: string | null;
  time: string | null;
  actor_id: string | null;
  action: string;
  target_type: string;
  target_id: string;
  payload: Record<string, unknown>;
}

export interface AuditPage {
  data: AuditRow[];
  meta: { total: number; limit: number };
}

/** Inline JSON dump of the operator's audit trail (capped at 10k rows). */
export interface DataExport {
  data: AuditRow[];
  meta: { total: number; truncated: boolean };
  /** RFC tag of the future async-export workflow; ``null`` if not truncated. */
  async_tracker: string | null;
}

/** Response to `POST /me/delete` — scheduled, not executed. */
export interface DeleteAck {
  status: string;
  retires_at?: string | null;
  [k: string]: unknown;
}

export class MeResource {
  constructor(private readonly c: VegoClient) {}

  /** GET /api/v1/me — echo claims + role badge for the profile card. */
  get(): Promise<MeOut> {
    return this.c.request("GET", "/api/v1/me");
  }

  /** GET /api/v1/me/audit — audit rows where ``actor_id == me``. Capped
   *  at 200 rows per page (engine-side hard limit). */
  audit(params: { limit?: number } = {}): Promise<AuditPage> {
    return this.c.request("GET", "/api/v1/me/audit", {
      query: params as Record<string, unknown>,
    });
  }

  /** POST /api/v1/me/data-export — synchronous JSON dump of the
   *  operator's audit trail. ``truncated`` is true when the history
   *  exceeds 10k rows; follow ``async_tracker`` for the async flow. */
  dataExport(): Promise<DataExport> {
    return this.c.request("POST", "/api/v1/me/data-export");
  }

  /** POST /api/v1/me/delete — schedule a 30-day soft-delete. Does NOT
   *  actually drop the row; a future job rewrites the operator's email
   *  to ``deleted+<id>@vego.sa`` after the grace period. */
  delete(reason?: string): Promise<DeleteAck> {
    const body = reason !== undefined ? { reason } : undefined;
    return this.c.request("POST", "/api/v1/me/delete", { body });
  }
}
