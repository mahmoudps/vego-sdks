/**
 * `/maintenance/*` — operator-owned maintenance task ledger (RFC §13.2).
 *
 * Backed by the new ``maintenance_tasks`` table; older deployments may
 * still 404 — callers should `.catch()` the empty case if they need
 * graceful degradation.
 */

import type { VegoClient } from "../client.js";

export type MaintenanceStatus = "open" | "in_progress" | "closed";

export interface MaintenanceTask {
  id: string;
  device_id: string;
  status: MaintenanceStatus;
  reason: string;
  /** ISO timestamp — null if open-ended. */
  scheduled_for?: string | null;
  opened_at: string;
  closed_at?: string | null;
  /** Free-form audit notes appended by ``update``. */
  notes?: string | null;
  /** Operator email or sub that opened the task. */
  opened_by?: string | null;
}

export interface MaintenanceListResponse {
  data: MaintenanceTask[];
}

export interface MaintenanceCreate {
  device_id: string;
  reason: string;
  scheduled_for?: string | null;
}

export type MaintenancePatch = Partial<
  Pick<MaintenanceTask, "status" | "reason" | "scheduled_for" | "notes">
>;

export class MaintenanceResource {
  constructor(private readonly c: VegoClient) {}

  /** GET /api/v1/maintenance — list every task. Filter client-side; the
   *  endpoint does NOT yet accept query parameters. */
  async list(): Promise<MaintenanceTask[]> {
    const res = await this.c.request<MaintenanceListResponse>(
      "GET",
      "/api/v1/maintenance",
    );
    return res.data;
  }

  /** POST /api/v1/maintenance — open a new task. */
  create(body: MaintenanceCreate): Promise<MaintenanceTask> {
    return this.c.request("POST", "/api/v1/maintenance", { body });
  }

  /** PATCH /api/v1/maintenance/{id} — update status / reason / notes. */
  update(id: string, patch: MaintenancePatch): Promise<MaintenanceTask> {
    return this.c.request(
      "PATCH",
      `/api/v1/maintenance/${encodeURIComponent(id)}`,
      { body: patch },
    );
  }

  /** POST /api/v1/maintenance/{id}/close — transition to ``closed`` and
   *  stamp ``closed_at``. Idempotent. */
  close(id: string): Promise<MaintenanceTask> {
    return this.c.request(
      "POST",
      `/api/v1/maintenance/${encodeURIComponent(id)}/close`,
    );
  }
}
