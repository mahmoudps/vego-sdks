<?php

declare(strict_types=1);

namespace Vego\Iot\Laravel\Events;

/**
 * Convenience subclass dispatched for every device-scoped webhook,
 * including Device Twin patches. Lets host applications register handlers
 * narrowly without filtering on string prefixes:
 *
 *   Event::listen(DeviceEvent::class, function (DeviceEvent $e) {
 *       Redis::set('fleet:lastseen:' . $e->deviceId(), now()->toIso8601String());
 *   });
 *
 * The base {@see VegoIotEvent} fires alongside this one, so listeners
 * that want every webhook can still register against the base class.
 */
final class DeviceEvent extends VegoIotEvent
{
    /**
     * Best-effort extraction of the device identifier from the payload.
     * Engine webhooks expose this on the top-level `device_id` field
     * (matching the canonical event schema). Returns null if the
     * payload doesn't carry one — caller decides whether to skip or
     * fall back.
     */
    public function deviceId(): ?string
    {
        $id = $this->payload['device_id'] ?? null;
        return is_string($id) ? $id : null;
    }

    /**
     * Present for `kind === "device_twin.reported.patch"`; matches REST
     * `GET /devices/{id}/twin` and the WebSocket frame.
     *
     * @return array<string,mixed>
     */
    public function deviceTwin(): array
    {
        $twin = $this->payload['device_twin'] ?? [];
        return is_array($twin) ? $twin : [];
    }
}
