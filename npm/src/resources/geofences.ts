/**
 * `/geofences/*` — operator-managed geofence catalogue (RFC §13.2).
 *
 * The ``polygon`` field is a GeoJSON ``Polygon`` (or ``MultiPolygon``)
 * verbatim — the engine validates it on write. Use the type as
 * ``Record<string, unknown>`` to avoid pinning a GeoJSON library.
 */

import type { VegoClient } from "../client.js";

export interface Geofence {
  id: string;
  name: string;
  /** GeoJSON ``Polygon`` or ``MultiPolygon``. */
  polygon: Record<string, unknown>;
  tags: Record<string, unknown>;
  enabled?: boolean;
  shape_meta?: Record<string, unknown>;
  rules?: Array<Record<string, unknown>>;
  created_at: string | null;
  updated_at?: string | null;
}

export interface GeofenceListResponse {
  data: Geofence[];
}

export interface GeofenceInput {
  name: string;
  polygon: Record<string, unknown>;
  tags?: Record<string, unknown>;
  enabled?: boolean;
  shape_meta?: Record<string, unknown>;
  rules?: Array<Record<string, unknown>>;
}

export interface GeofenceStatus {
  device_id: string;
  geofence_id: string;
  inside: boolean;
  signed_distance_m: number;
  distance_to_boundary_m: number;
  nearest_boundary_point: { lat: number; lng: number };
  last_lat?: number | null;
  last_lng?: number | null;
  speed_kmh?: number | null;
  event_type?: string | null;
  entered_at?: string | null;
  last_event_at?: string | null;
  device?: Record<string, unknown> | null;
  geofence?: Record<string, unknown> | null;
}

export interface GeofenceSimulateInput {
  device_id?: string | null;
  lat?: number | null;
  lng?: number | null;
  speed_kmh?: number | null;
  dwell_seconds?: number | null;
}

export interface GeofenceSimulateResult {
  geofence_id: string;
  device_id?: string | null;
  inside: boolean;
  signed_distance_m: number;
  distance_to_boundary_m: number;
  nearest_boundary_point: { lat: number; lng: number };
  matched_rules: Array<Record<string, unknown>>;
}

export class GeofencesResource {
  constructor(private readonly c: VegoClient) {}

  /** GET /api/v1/geofences — list every geofence on the tenant. */
  async list(): Promise<Geofence[]> {
    const res = await this.c.request<GeofenceListResponse>(
      "GET",
      "/api/v1/geofences",
    );
    return res.data;
  }

  /** GET /api/v1/geofences/{id} — one saved geofence. */
  get(id: string): Promise<Geofence> {
    return this.c.request(
      "GET",
      `/api/v1/geofences/${encodeURIComponent(id)}`,
    );
  }

  /** GET /api/v1/geofences/status — live device/zone measurements. */
  status(): Promise<GeofenceStatus[]> {
    return this.c.request("GET", "/api/v1/geofences/status");
  }

  /** GET /api/v1/geofences/{id}/status — live measurements for one zone. */
  statusFor(id: string): Promise<GeofenceStatus[]> {
    return this.c.request(
      "GET",
      `/api/v1/geofences/${encodeURIComponent(id)}/status`,
    );
  }

  /** POST /api/v1/geofences/{id}/simulate — dry-run a point or device
   * against the saved rules without dispatching commands. */
  simulate(id: string, body: GeofenceSimulateInput): Promise<GeofenceSimulateResult> {
    return this.c.request(
      "POST",
      `/api/v1/geofences/${encodeURIComponent(id)}/simulate`,
      { body },
    );
  }

  /** POST /api/v1/geofences — create a fence. ``polygon`` must be valid
   *  GeoJSON; the engine rejects degenerate shapes with 422. */
  create(body: GeofenceInput): Promise<Geofence> {
    return this.c.request("POST", "/api/v1/geofences", { body });
  }

  /** PATCH /api/v1/geofences/{id} — full replace (matches the engine's
   *  PATCH semantics, which actually accepts the full input shape). */
  update(id: string, body: GeofenceInput, opts: { ifMatch?: string } = {}): Promise<Geofence> {
    return this.c.request(
      "PATCH",
      `/api/v1/geofences/${encodeURIComponent(id)}`,
      { body, headers: opts.ifMatch ? { "If-Match": opts.ifMatch } : undefined },
    );
  }

  /** DELETE /api/v1/geofences/{id} — hard delete. Associated alarms
   *  retain their event history but lose the fence reference. */
  delete(id: string, opts: { ifMatch?: string } = {}): Promise<{ status: string }> {
    return this.c.request(
      "DELETE",
      `/api/v1/geofences/${encodeURIComponent(id)}`,
      { headers: opts.ifMatch ? { "If-Match": opts.ifMatch } : undefined },
    );
  }
}
