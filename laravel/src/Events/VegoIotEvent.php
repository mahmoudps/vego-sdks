<?php

declare(strict_types=1);

namespace Vego\Iot\Laravel\Events;

use Illuminate\Broadcasting\Channel;
use Illuminate\Broadcasting\InteractsWithSockets;
use Illuminate\Contracts\Broadcasting\ShouldBroadcastNow;
use Illuminate\Foundation\Events\Dispatchable;
use Illuminate\Queue\SerializesModels;

/**
 * Base Laravel event for every webhook payload the engine delivers.
 *
 * Fired by {@see \Vego\Iot\Laravel\Http\Controllers\VegoWebhookController}
 * after the HMAC signature is verified. The host application listens via
 * its regular `EventServiceProvider`:
 *
 *   Event::listen(VegoIotEvent::class, function (VegoIotEvent $e) {
 *       Log::info('vego webhook', ['kind' => $e->kind, 'p' => $e->payload]);
 *   });
 *
 * When `vego-iot.broadcast.enabled` is true the event is ALSO broadcast on
 * the configured channel (Reverb / Pusher / Soketi) — this implements the
 * `ShouldBroadcastNow` contract so the controller doesn't depend on a
 * queue worker being up just to fan webhooks out. Set the config flag to
 * false to keep delivery in-process only.
 */
class VegoIotEvent implements ShouldBroadcastNow
{
    use Dispatchable;
    use InteractsWithSockets;
    use SerializesModels;

    /**
     * @param string               $kind     Canonical event kind, e.g. "device.online".
     * @param array<string, mixed> $payload  Full decoded JSON body the engine POSTed.
     */
    public function __construct(
        public readonly string $kind,
        public readonly array $payload,
    ) {
    }

    /**
     * Broadcast on the configured channel — falls back to "vego.events".
     * The event name on the wire is `vego.iot.<kind>` to match the
     * convention used by the WebSocket `vego:listen` command, so a single
     * client-side `Echo.channel('vego.events').listen('.vego.iot.alarm')`
     * handler covers both delivery paths.
     *
     * @return array<int, Channel>
     */
    public function broadcastOn(): array
    {
        $channel = (string) config('vego-iot.broadcast.channel', 'vego.events');
        return [new Channel($channel)];
    }

    public function broadcastAs(): string
    {
        return 'vego.iot.' . $this->kind;
    }

    /**
     * @return array<string, mixed>
     */
    public function broadcastWith(): array
    {
        return [
            'kind'    => $this->kind,
            'payload' => $this->payload,
        ];
    }

    /**
     * Honour `config('vego-iot.broadcast.enabled')` — Laravel will skip
     * broadcasting entirely when this returns false. Keeps the host app
     * from accidentally needing a configured broadcaster just to ingest
     * webhooks server-side.
     */
    public function broadcastWhen(): bool
    {
        return (bool) config('vego-iot.broadcast.enabled', false);
    }
}
