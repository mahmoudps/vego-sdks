/**
 * `/ota/campaigns/*` — wave-based OTA rollout orchestration (RFC §30).
 *
 * A campaign targets a device cohort (``target_filter``) with a firmware
 * image and stages the rollout in waves driven by ``rollout_policy``.
 * State transitions: ``draft → running ⇄ paused → completed | aborted``.
 * ``rollback`` swaps the firmware back to the previous image on every
 * completed device.
 */

import type { VegoClient } from "../client.js";

export type OtaCampaignStatus =
  | "draft"
  | "running"
  | "paused"
  | "completed"
  | "aborted"
  | "rolled_back";

export interface OtaCampaign {
  id: string;
  name: string;
  firmware_image_id: string;
  target_filter: Record<string, unknown>;
  rollout_policy: Record<string, unknown>;
  status: OtaCampaignStatus;
  devices_total: number;
  devices_completed: number;
  devices_failed: number;
  started_at: string | null;
  completed_at: string | null;
  paused_at: string | null;
  rolled_back_at: string | null;
  created_at: string | null;
}

export interface OtaCampaignDevice {
  id: string;
  device_id: string;
  status: string;
  wave: number;
  started_at: string | null;
  downloaded_at: string | null;
  installed_at: string | null;
  failed_at: string | null;
  error_code: string | null;
  error_message: string | null;
  retry_count: number;
}

export interface OtaCampaignListResponse {
  data: OtaCampaign[];
}

export interface OtaCampaignDeviceListResponse {
  data: OtaCampaignDevice[];
}

export interface OtaCampaignCreate {
  name: string;
  firmware_image_id: string;
  target_filter?: Record<string, unknown>;
  rollout_policy?: Record<string, unknown>;
}

export class OtaCampaignsResource {
  constructor(private readonly c: VegoClient) {}

  /** GET /api/v1/ota/campaigns — list, optionally filtered by status. */
  async list(
    params: { status_filter?: OtaCampaignStatus | string } = {},
  ): Promise<OtaCampaign[]> {
    const res = await this.c.request<OtaCampaignListResponse>(
      "GET",
      "/api/v1/ota/campaigns",
      { query: params as Record<string, unknown> },
    );
    return res.data;
  }

  /** POST /api/v1/ota/campaigns — draft a new campaign. ``status`` is
   *  ``draft`` until ``start`` is called. */
  create(body: OtaCampaignCreate): Promise<OtaCampaign> {
    return this.c.request("POST", "/api/v1/ota/campaigns", { body });
  }

  /** GET /api/v1/ota/campaigns/{id} — one campaign. */
  get(id: string): Promise<OtaCampaign> {
    return this.c.request(
      "GET",
      `/api/v1/ota/campaigns/${encodeURIComponent(id)}`,
    );
  }

  /** GET /api/v1/ota/campaigns/{id}/devices — per-device rollout state. */
  async devices(id: string): Promise<OtaCampaignDevice[]> {
    const res = await this.c.request<OtaCampaignDeviceListResponse>(
      "GET",
      `/api/v1/ota/campaigns/${encodeURIComponent(id)}/devices`,
    );
    return res.data;
  }

  /** POST .../start — kick off the first wave. */
  start(id: string): Promise<OtaCampaign> {
    return this._lifecycle(id, "start");
  }

  /** POST .../pause — stop launching new waves, in-flight ones finish. */
  pause(id: string): Promise<OtaCampaign> {
    return this._lifecycle(id, "pause");
  }

  /** POST .../resume — resume a paused campaign from the next wave. */
  resume(id: string): Promise<OtaCampaign> {
    return this._lifecycle(id, "resume");
  }

  /** POST .../abort — terminal stop; in-flight installs are cancelled
   *  best-effort. */
  abort(id: string): Promise<OtaCampaign> {
    return this._lifecycle(id, "abort");
  }

  /** POST .../rollback — install the previous firmware on every device
   *  the campaign already touched. */
  rollback(id: string): Promise<OtaCampaign> {
    return this._lifecycle(id, "rollback");
  }

  private _lifecycle(id: string, action: string): Promise<OtaCampaign> {
    return this.c.request(
      "POST",
      `/api/v1/ota/campaigns/${encodeURIComponent(id)}/${action}`,
    );
  }
}
