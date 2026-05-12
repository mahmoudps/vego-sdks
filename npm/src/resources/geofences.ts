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
  created_at: string | null;
}

export interface GeofenceListResponse {
  data: Geofence[];
}

export interface GeofenceInput {
  name: string;
  polygon: Record<string, unknown>;
  tags?: Record<string, unknown>;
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

  /** POST /api/v1/geofences — create a fence. ``polygon`` must be valid
   *  GeoJSON; the engine rejects degenerate shapes with 422. */
  create(body: GeofenceInput): Promise<Geofence> {
    return this.c.request("POST", "/api/v1/geofences", { body });
  }

  /** PATCH /api/v1/geofences/{id} — full replace (matches the engine's
   *  PATCH semantics, which actually accepts the full input shape). */
  update(id: string, body: GeofenceInput): Promise<Geofence> {
    return this.c.request(
      "PATCH",
      `/api/v1/geofences/${encodeURIComponent(id)}`,
      { body },
    );
  }

  /** DELETE /api/v1/geofences/{id} — hard delete. Associated alarms
   *  retain their event history but lose the fence reference. */
  delete(id: string): Promise<{ status: string }> {
    return this.c.request(
      "DELETE",
      `/api/v1/geofences/${encodeURIComponent(id)}`,
    );
  }
}
