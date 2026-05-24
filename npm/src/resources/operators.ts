/**
 * `/operators/*` — admin operator (user) management (RFC §13.2).
 *
 * Admin scope only. The `invite` flow sends a welcome email plus a
 * temporary password; the operator must rotate it on first login.
 */

import type { VegoClient } from "../client.js";

export interface Operator {
  id: string;
  email: string;
  role: string;
  full_name: string | null;
  locale: string;
  created_at: string;
  last_login_at: string | null;
}

export interface OperatorListResponse {
  data: Operator[];
}

export interface OperatorInvite {
  email: string;
  role: string;
  full_name?: string;
  locale?: string;
}

export type OperatorPatch = Partial<
  Pick<Operator, "role" | "full_name" | "locale">
>;

export class OperatorsResource {
  constructor(private readonly c: VegoClient) {}

  /** GET /api/v1/operators — list every operator on the tenant. */
  async list(): Promise<Operator[]> {
    const res = await this.c.request<OperatorListResponse>(
      "GET",
      "/api/v1/operators",
    );
    return res.data;
  }

  /** POST /api/v1/operators/invite — provision a new operator and mail
   *  them the temp password. */
  invite(body: OperatorInvite): Promise<Operator> {
    return this.c.request("POST", "/api/v1/operators/invite", { body });
  }

  /** PATCH /api/v1/operators/{id} — change role / display name / locale. */
  patch(id: string, body: OperatorPatch): Promise<Operator> {
    return this.c.request(
      "PATCH",
      `/api/v1/operators/${encodeURIComponent(id)}`,
      { body },
    );
  }

  /** DELETE /api/v1/operators/{id} — hard-revoke. The operator's
   *  sessions are dropped immediately. */
  delete(id: string): Promise<{ status: string }> {
    return this.c.request(
      "DELETE",
      `/api/v1/operators/${encodeURIComponent(id)}`,
    );
  }
}
