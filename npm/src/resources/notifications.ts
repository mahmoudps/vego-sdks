/**
 * `/notifications/*` — unified inbox surface (RFC §14 + §25.2).
 *
 * The feed is synthesised from alarm + smart_insight events. Two ack
 * surfaces coexist:
 *   - legacy: ``/notifications/{id}/ack`` writes an audit row (transient)
 *   - persistent: ``/notifications/persistent-ack`` + ``my-acks`` +
 *     ``unacked`` survive page reloads.
 */

import type { VegoClient } from "../client.js";

export type NotificationKind = "alarm" | "insight";
export type NotificationSeverity = "info" | "warn" | "critical";

export interface NotificationItem {
  id: string;
  kind: NotificationKind;
  severity: NotificationSeverity;
  occurred_at: string;
  message_key: string;
  device_id?: string;
  payload: Record<string, unknown>;
}

export interface NotificationListResponse {
  data: NotificationItem[];
  meta: { total: number; unread: number };
}

export interface NotificationAck {
  id: string;
  user_id: string;
  event_id: string;
  kind: string;
  device_id?: string | null;
  acked_at: string;
  dismissed_at?: string | null;
}

export interface AckOutcome {
  status: string;
  ack: NotificationAck;
}

export interface MyAcksPage {
  data: NotificationAck[];
  meta: { count: number };
}

export interface UnackedPage {
  data: NotificationItem[];
  meta: { total: number; acked: number; unacked: number };
}

export interface PersistentAckRequest {
  event_id: string;
  /** Default ``"alarm"`` server-side. */
  kind?: string;
  device_id?: string | null;
}

export class NotificationsResource {
  constructor(private readonly c: VegoClient) {}

  /** GET /api/v1/notifications — merged alarm + insight feed,
   *  ``occurred_at`` desc. */
  list(params: {
    kind?: NotificationKind;
    since?: string;
    unread_only?: boolean;
    limit?: number;
  } = {}): Promise<NotificationListResponse> {
    return this.c.request("GET", "/api/v1/notifications", {
      query: params as Record<string, unknown>,
    });
  }

  /** POST /api/v1/notifications/{id}/ack — legacy ack via audit row.
   *  Prefer ``persistentAck`` for new code. */
  ack(id: string): Promise<{ status: string; id: string }> {
    return this.c.request(
      "POST",
      `/api/v1/notifications/${encodeURIComponent(id)}/ack`,
    );
  }

  /** POST /api/v1/notifications/persistent-ack — durable ack that
   *  survives page reloads. Idempotent. */
  persistentAck(body: PersistentAckRequest): Promise<AckOutcome> {
    return this.c.request("POST", "/api/v1/notifications/persistent-ack", {
      body,
    });
  }

  /** POST /api/v1/notifications/{event_id}/dismiss — stronger than ack:
   *  "I've seen this AND don't want to see it again". */
  dismiss(eventId: string): Promise<AckOutcome> {
    return this.c.request(
      "POST",
      `/api/v1/notifications/${encodeURIComponent(eventId)}/dismiss`,
    );
  }

  /** GET /api/v1/notifications/my-acks — operator's own ack history. */
  myAcks(params: { since?: string; limit?: number } = {}): Promise<MyAcksPage> {
    return this.c.request("GET", "/api/v1/notifications/my-acks", {
      query: params as Record<string, unknown>,
    });
  }

  /** GET /api/v1/notifications/unacked — feed minus the operator's
   *  persistent ack set. */
  unacked(params: {
    kind?: NotificationKind;
    since?: string;
    limit?: number;
  } = {}): Promise<UnackedPage> {
    return this.c.request("GET", "/api/v1/notifications/unacked", {
      query: params as Record<string, unknown>,
    });
  }
}
