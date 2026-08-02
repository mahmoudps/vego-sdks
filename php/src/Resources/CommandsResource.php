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
            $body['prefer_transport'] = $transport;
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
     * Omni M131 headlight on/off control only. Read matrix() before exposing
     * this helper; TBIT does not support set_led.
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
     * Product-scoped command support matrix. Canonical schemas are vocabulary
     * only; this endpoint is the SSoT for whether a command should be shown or
     * attempted for a product/adapter/device.
     *
     * @return array{data:list<array<string,mixed>>, meta:array<string,mixed>}
     */
    public function matrix(
        ?string $deviceId = null,
        ?string $adapterName = null,
        ?string $productSlug = null,
        bool $includeBlocked = false,
    ): array {
        /** @var array{data:list<array<string,mixed>>, meta:array<string,mixed>} $matrix */
        $matrix = $this->client->request('GET', '/api/v1/command-matrix', [
            'query' => array_filter([
                'device_id' => $deviceId,
                'adapter_name' => $adapterName,
                'product_slug' => $productSlug,
                'include_blocked' => $includeBlocked,
            ], static fn (mixed $value): bool => $value !== null),
        ]);
        return $matrix;
    }

    /** @param list<array<string,mixed>> $matrix */
    public function supportsCommand(array $matrix, string $commandName): bool
    {
        foreach ($matrix as $row) {
            if (
                ($row['name'] ?? null) === $commandName
                && in_array(($row['support'] ?? null), ['supported', 'partial'], true)
            ) {
                return true;
            }
        }
        return false;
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

    /** @return array<string,mixed> */
    public function queryExternalState(string $deviceId, string $target): array
    {
        return $this->dispatch($deviceId, ['name' => 'query_external_state', 'target' => $target]);
    }

    /** @return array<string,mixed> */
    public function wifiLocate(string $deviceId, int $mode = 0, int $scanSeconds = 3): array
    {
        return $this->dispatch($deviceId, [
            'name' => 'wifi_locate',
            'mode' => $mode,
            'scan_seconds' => $scanSeconds,
        ]);
    }

    /** @return array<string,mixed> */
    public function setTracking(
        string $deviceId,
        bool $trackingEnabled = true,
        int $lockIntervalSec = 0,
        int $unlockIntervalSec = 60,
        int $backupIntervalSec = 240,
        int $periodPosGapMin = 60,
    ): array {
        return $this->dispatch($deviceId, [
            'name' => 'set_tracking',
            'tracking_enabled' => $trackingEnabled,
            'lock_interval_sec' => $lockIntervalSec,
            'unlock_interval_sec' => $unlockIntervalSec,
            'backup_interval_sec' => $backupIntervalSec,
            'period_pos_gap_min' => $periodPosGapMin,
        ]);
    }

    /** @return array<string,mixed> */
    public function getStatus(string $deviceId): array
    {
        return $this->dispatch($deviceId, ['name' => 'get_status']);
    }

    /** @return array<string,mixed> */
    public function getFirmware(string $deviceId, string $target = 'iot'): array
    {
        return $this->dispatch($deviceId, ['name' => 'get_firmware', 'target' => $target]);
    }

    /** @return array<string,mixed> */
    public function getIccid(string $deviceId): array
    {
        return $this->dispatch($deviceId, ['name' => 'get_iccid']);
    }

    /** @return array<string,mixed> */
    public function getBleMac(string $deviceId): array
    {
        return $this->dispatch($deviceId, ['name' => 'get_ble_mac']);
    }

    /** @return array<string,mixed> */
    public function setBleKey(string $deviceId, string $key): array
    {
        return $this->dispatch($deviceId, ['name' => 'set_ble_key', 'key' => $key]);
    }

    /** @return array<string,mixed> */
    public function setBleName(string $deviceId, string $bleName): array
    {
        return $this->dispatch($deviceId, ['name' => 'set_ble_name', 'ble_name' => $bleName]);
    }

    /** @return array<string,mixed> */
    public function setAudio(string $deviceId, bool $enable = true, int $volume = 10, string $mask = '1111111111111'): array
    {
        return $this->dispatch($deviceId, [
            'name' => 'set_audio',
            'enable' => $enable,
            'volume' => $volume,
            'mask' => $mask,
        ]);
    }

    /** @return array<string,mixed> */
    public function setHeartbeat(string $deviceId, int $intervalSec = 240): array
    {
        return $this->dispatch($deviceId, ['name' => 'set_heartbeat', 'interval_sec' => $intervalSec]);
    }

    /**
     * @param array<string,mixed> $options
     * @return array<string,mixed>
     */
    public function setNetwork(string $deviceId, string $serverAddr, int $serverPort, array $options = []): array
    {
        return $this->dispatch($deviceId, [
            'name' => 'set_network',
            'server_addr' => $serverAddr,
            'server_port' => $serverPort,
            'apn_name' => $options['apn_name'] ?? '',
            'apn_user' => $options['apn_user'] ?? '',
            'apn_password' => $options['apn_password'] ?? '',
            'login_name' => $options['login_name'] ?? '',
            'login_password' => $options['login_password'] ?? '',
        ]);
    }

    /**
     * @param array<string,mixed> $options
     * @return array<string,mixed>
     */
    public function setGlobal(string $deviceId, array $options = []): array
    {
        return $this->dispatch($deviceId, [
            'name' => 'set_global',
            'unlock_report_enable' => $options['unlock_report_enable'] ?? false,
            'unlock_report_gap_sec' => $options['unlock_report_gap_sec'] ?? 10,
            'movement_alarm_enable' => $options['movement_alarm_enable'] ?? true,
            'movement_sensitivity' => $options['movement_sensitivity'] ?? 2,
            'geofence_enable' => $options['geofence_enable'] ?? true,
            'geofence_unlock_only' => $options['geofence_unlock_only'] ?? true,
            'beacon_scan_enable' => $options['beacon_scan_enable'] ?? false,
        ]);
    }

    /**
     * @param array<string,mixed> $options
     * @return array<string,mixed>
     */
    public function setEcu(string $deviceId, array $options = []): array
    {
        return $this->dispatch($deviceId, ['name' => 'set_ecu'] + $options);
    }

    /** @return array<string,mixed> */
    public function setRfid(string $deviceId, string $operation, bool $enableReader = true, ?string $cardId = null): array
    {
        return $this->dispatch($deviceId, [
            'name' => 'set_rfid',
            'operation' => $operation,
            'enable_reader' => $enableReader,
            'card_id' => $cardId,
        ]);
    }

    /** @return array<string,mixed> */
    public function powerOff(string $deviceId): array
    {
        return $this->dispatch($deviceId, ['name' => 'power_off']);
    }

    /** @return array<string,mixed> */
    public function reboot(string $deviceId): array
    {
        return $this->dispatch($deviceId, ['name' => 'reboot']);
    }

    /** @return array<string,mixed> */
    public function transparent(string $deviceId, string $dstId, string $index, array $options = []): array
    {
        return $this->dispatch($deviceId, [
            'name' => 'transparent',
            'dst_id' => $dstId,
            'index' => $index,
            'rw_flag' => $options['rw_flag'] ?? 0,
            'payload_hex' => $options['payload_hex'] ?? '',
            'cmd' => $options['cmd'] ?? null,
            'sub_index' => $options['sub_index'] ?? null,
        ]);
    }

    /** @return array<string,mixed> */
    public function iotCfgReset(string $deviceId): array
    {
        return $this->dispatch($deviceId, ['name' => 'iot_cfg_reset']);
    }

    /** @return array<string,mixed> */
    public function moveVehicle(string $deviceId, bool $enable = true): array
    {
        return $this->dispatch($deviceId, ['name' => 'move_vehicle', 'enable' => $enable]);
    }

    /** @return array<string,mixed> */
    public function beaconValidate(string $deviceId, string $result = 'valid'): array
    {
        return $this->dispatch($deviceId, ['name' => 'beacon_validate', 'result' => $result]);
    }

    /** @return array<string,mixed> */
    public function queryBeacons(string $deviceId): array
    {
        return $this->dispatch($deviceId, ['name' => 'query_beacons']);
    }

    /** @return array<string,mixed> */
    public function otaStart(string $deviceId, string $firmwareImageId, array $options = []): array
    {
        return $this->dispatch($deviceId, [
            'name' => 'ota_start',
            'firmware_image_id' => $firmwareImageId,
            'update_type' => $options['update_type'] ?? 'iot',
            'sub_type' => $options['sub_type'] ?? 0,
            'timeout_sec' => $options['timeout_sec'] ?? 300,
            'firmware_url' => $options['firmware_url'] ?? null,
            'checksum' => $options['checksum'] ?? null,
        ]);
    }

    /** @return array<string,mixed> */
    public function otaStop(string $deviceId): array
    {
        return $this->dispatch($deviceId, ['name' => 'ota_stop']);
    }

    /** @return array<string,mixed> */
    public function rfidAdminCard(string $deviceId, string $operation, ?string $cardId = null): array
    {
        return $this->dispatch($deviceId, [
            'name' => 'rfid_admin_card',
            'operation' => $operation,
            'card_id' => $cardId,
        ]);
    }

    /** @return array<string,mixed> */
    public function geofenceAcc(string $deviceId, bool $enable): array
    {
        return $this->dispatch($deviceId, ['name' => 'geofence_acc', 'enable' => $enable]);
    }

    /** @return array<string,mixed> */
    public function pauseRide(string $deviceId): array
    {
        return $this->dispatch($deviceId, ['name' => 'pause_ride']);
    }

    /** @return array<string,mixed> */
    public function resumeRide(string $deviceId): array
    {
        return $this->dispatch($deviceId, ['name' => 'resume_ride']);
    }

    /** @return array<string,mixed> */
    public function forceUnlock(string $deviceId, string $reason): array
    {
        return $this->dispatch($deviceId, ['name' => 'force_unlock', 'reason' => $reason]);
    }

    /** @return array<string,mixed> */
    public function armAntitheft(string $deviceId): array
    {
        return $this->dispatch($deviceId, ['name' => 'arm_antitheft']);
    }

    /** @return array<string,mixed> */
    public function fusionLocate(string $deviceId): array
    {
        return $this->dispatch($deviceId, ['name' => 'fusion_locate']);
    }

    // ---- YHZN cabinet / charger (HTTP_CLOUD adapters) --------------------

    /** @return array<string,mixed> */
    public function cabinetOpenSlot(string $deviceId, int $slot, int $openType = 1): array
    {
        return $this->dispatch($deviceId, [
            'name' => 'cabinet_open_slot',
            'slot' => $slot,
            'open_type' => $openType,
        ]);
    }

    /** @return array<string,mixed> */
    public function cabinetQuerySlots(string $deviceId, bool $realtime = false, ?int $slot = null): array
    {
        $cmd = ['name' => 'cabinet_query_slots', 'realtime' => $realtime];
        if ($slot !== null) {
            $cmd['slot'] = $slot;
        }
        return $this->dispatch($deviceId, $cmd);
    }

    /** @return array<string,mixed> */
    public function cabinetReboot(string $deviceId): array
    {
        return $this->dispatch($deviceId, ['name' => 'cabinet_reboot']);
    }

    /** @return array<string,mixed> */
    public function cabinetQueryBms(string $deviceId, int $slot): array
    {
        return $this->dispatch($deviceId, ['name' => 'cabinet_query_bms', 'slot' => $slot]);
    }

    /** @return array<string,mixed> */
    public function cabinetEnableSlot(string $deviceId, int $slot): array
    {
        return $this->dispatch($deviceId, ['name' => 'cabinet_enable_slot', 'slot' => $slot]);
    }

    /** @return array<string,mixed> */
    public function cabinetLockSlot(string $deviceId, int $slot): array
    {
        return $this->dispatch($deviceId, ['name' => 'cabinet_lock_slot', 'slot' => $slot]);
    }

    /** @return array<string,mixed> */
    public function cabinetChargeSlot(string $deviceId, int $slot): array
    {
        return $this->dispatch($deviceId, ['name' => 'cabinet_charge_slot', 'slot' => $slot]);
    }

    /** @return array<string,mixed> */
    public function cabinetStopCharge(string $deviceId, int $slot): array
    {
        return $this->dispatch($deviceId, ['name' => 'cabinet_stop_charge', 'slot' => $slot]);
    }

    /** @return array<string,mixed> */
    public function chargerStart(string $deviceId, int $port): array
    {
        return $this->dispatch($deviceId, ['name' => 'charger_start', 'port' => $port]);
    }

    /** @return array<string,mixed> */
    public function chargerStop(string $deviceId, int $port): array
    {
        return $this->dispatch($deviceId, ['name' => 'charger_stop', 'port' => $port]);
    }

    /** @return array<string,mixed> */
    public function chargerQueryPorts(string $deviceId): array
    {
        return $this->dispatch($deviceId, ['name' => 'charger_query_ports']);
    }

    /** @return array<string,mixed> */
    public function chargerReset(string $deviceId): array
    {
        return $this->dispatch($deviceId, ['name' => 'charger_reset']);
    }
}
