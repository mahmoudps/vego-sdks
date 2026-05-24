<?php

declare(strict_types=1);

namespace Vego\Iot\Laravel\Events;

use Illuminate\Broadcasting\Channel;
use Illuminate\Broadcasting\InteractsWithSockets;
use Illuminate\Contracts\Broadcasting\ShouldBroadcast;
use Illuminate\Foundation\Events\Dispatchable;
use Illuminate\Queue\SerializesModels;

/**
 * Wraps one canonical Vego event for re-broadcast on a Laravel channel
 * (Reverb / Pusher / Soketi). Fired by the `vego:listen` command when
 * `vego-iot.broadcast.enabled` is true.
 */
final class VegoBroadcast implements ShouldBroadcast
{
    use Dispatchable;
    use InteractsWithSockets;
    use SerializesModels;

    public function __construct(
        private readonly string $channel,
        public readonly string $kind,
        public readonly array $event,
    ) {}

    public function broadcastOn(): array
    {
        return [new Channel($this->channel)];
    }

    public function broadcastAs(): string
    {
        return 'vego.iot.' . $this->kind;
    }

    public function broadcastWith(): array
    {
        return $this->event;
    }
}
