/**
 * `/reports/*` — fleet / commercial reports (RFC §13.2).
 *
 * Every report exposes two formats:
 *   - ``.json`` returns ``{ data: T[] }`` for programmatic use.
 *   - ``.csv`` returns the raw CSV as a ``Blob`` so callers can save it
 *     or pipe it to a download anchor.
 *
 * In Node the global ``Blob`` (Node 18+) works the same way as in
 * browsers, so the same code runs in both environments.
 */

import type { VegoClient } from "../client.js";

export interface ReportParamDef {
  name: string;
  type: string;
  required: boolean;
}

export interface ReportDef {
  id: string;
  title: string;
  description: string;
  params: ReportParamDef[];
}

export interface ReportListResponse {
  data: ReportDef[];
}

/** Generic JSON payload — concrete report shapes are documented in the
 *  RFC's appendix. */
export interface ReportJsonResponse<T = Record<string, unknown>> {
  data: T[];
  total?: number;
  rows?: T[];
}

export class ReportsResource {
  constructor(private readonly c: VegoClient) {}

  /** GET /api/v1/reports — catalogue of available reports. */
  async list(): Promise<ReportDef[]> {
    const res = await this.c.request<ReportListResponse>(
      "GET",
      "/api/v1/reports",
    );
    return res.data;
  }

  /** GET /api/v1/reports/{id}.json — typed JSON dump. Parametric report
   *  inputs travel as query parameters. */
  runJson<T = Record<string, unknown>>(
    id: string,
    params: Record<string, unknown> = {},
  ): Promise<ReportJsonResponse<T>> {
    return this.c.request(
      "GET",
      `/api/v1/reports/${encodeURIComponent(id)}.json`,
      { query: params },
    );
  }

  /** GET /api/v1/reports/{id}.csv — raw CSV blob. Browsers can pipe
   *  ``URL.createObjectURL(blob)`` into a download anchor; Node 18+
   *  callers can ``await blob.arrayBuffer()`` to write to disk.
   *
   *  ```ts
   *  const blob = await vego.reports.runCsv("device_health", { since: "2025-01-01" });
   *  const url = URL.createObjectURL(blob);
   *  window.location.href = url;
   *  ```
   */
  async runCsv(
    id: string,
    params: Record<string, unknown> = {},
  ): Promise<Blob> {
    return this.c.request<Blob>(
      "GET",
      `/api/v1/reports/${encodeURIComponent(id)}.csv`,
      {
        query: params,
        headers: { Accept: "text/csv" },
      },
    );
  }
}
