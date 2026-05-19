<?php

declare(strict_types=1);

namespace Vego\Iot\Resources;

use Vego\Iot\VegoClient;

final class CommandsResource
{
    public function __construct(private readonly VegoClient $client) {}

    /**
     * Dispatch a canonical command. The SDK auto-fills an
     * ``idempotency_key`` (UUIDv4) so retries are safe.
     *
     * Example:
     *   $vego->commands()->dispatch($deviceId, ['name' => 'unlock', 'user_id' => 42]);
     *   $vego->commands()->dispatch($deviceId, [
     *       'name' => 'voice_prompt',
     *       'voice_id' => 'welcome',
     *   ]);
     *
     * @param array<string,mixed> $command
     * @return array{status?:string, code?:int, detail?:string, correlation_id?:string, operation_id?:int|null, latency_ms?:float|null}
     */
    public function dispatch(string $deviceId, array $command, ?string $transport = null): array
    {
        $command['idempotency_key'] = $command['idempotency_key'] ?? VegoClient::uuid();
        $body = [
            'device_id' => $deviceId,
            'command' => $command,
        ];
        if ($transport !== null) {
            $body['transport'] = $transport;
        }
        /** @var array{status?:string, code?:int, detail?:string, correlation_id?:string, operation_id?:int|null, latency_ms?:float|null} $ack */
        $ack = $this->client->request('POST', '/api/v1/commands', ['body' => $body]);
        return $ack;
    }

    /** @return array{categories: array<string,list<string>>, commands: array<string,array<string,mixed>>} */
    public function schemas(): array
    {
        /** @var array{categories: array<string,list<string>>, commands: array<string,array<string,mixed>>} $cat */
        $cat = $this->client->request('GET', '/api/v1/canonical/schemas');
        return $cat;
    }

    // ---- typed shorthand helpers ---------------------------------------
    // Convenience wrappers for the most-used commands. Reduce typo risk
    // (no string command names in user code) without forcing the user to
    // write `'name' => 'unlock'` everywhere.

    /** @return array<string,mixed> */
    public function unlock(string $deviceId, int $userId = 0): array
    {
        return $this->dispatch($deviceId, ['name' => 'unlock', 'user_id' => $userId]);
    }

    /** @return array<string,mixed> */
    public function lock(string $deviceId): array
    {
        return $this->dispatch($deviceId, ['name' => 'lock']);
    }

    /** @return array<string,mixed> */
    public function locate(string $deviceId): array
    {
        return $this->dispatch($deviceId, ['name' => 'locate']);
    }

    /** @return array<string,mixed> */
    public function ring(string $deviceId, int $times = 8): array
    {
        return $this->dispatch($deviceId, ['name' => 'ring', 'times' => $times]);
    }

    /** @return array<string,mixed> */
    public function voicePrompt(string $deviceId, string|int $voiceId): array
    {
        return $this->dispatch($deviceId, ['name' => 'voice_prompt', 'voice_id' => $voiceId]);
    }

    /**
     * M131/Omni light control. TBIT parameter writes use setParam() instead.
     *
     * @param 'off'|'on'|'flash' $headLight
     * @param 'off'|'on'|'flash' $rearLight
     * @return array<string,mixed>
     */
    public function setLed(string $deviceId, string $headLight = 'on', string $rearLight = 'off'): array
    {
        return $this->dispatch($deviceId, [
            'name' => 'set_led',
            'head_light' => $headLight,
            'rear_light' => $rearLight,
        ]);
    }

    /**
     * @param list<string> $parameters
     * @return array<string,mixed>
     */
    public function queryParam(string $deviceId, array $parameters): array
    {
        return $this->dispatch($deviceId, ['name' => 'query_param', 'parameters' => $parameters]);
    }

    /**
     * @param array<string,string> $values
     * @return array<string,mixed>
     */
    public function setParam(string $deviceId, array $values): array
    {
        return $this->dispatch($deviceId, ['name' => 'set_param', 'values' => $values]);
    }

    /** @return array<string,mixed> */
    public function batterySwap(string $deviceId, string $operation): array
    {
        return $this->dispatch($deviceId, ['name' => 'battery_swap', 'operation' => $operation]);
    }

    /** @return array<string,mixed> */
    public function unlockExternal(string $deviceId, string $target): array
    {
        return $this->dispatch($deviceId, ['name' => 'unlock_external', 'target' => $target]);
    }

    /** @return array<string,mixed> */
    public function lockExternal(string $deviceId, string $target): array
    {
        return $this->dispatch($deviceId, ['name' => 'lock_external', 'target' => $target]);
    }
}
