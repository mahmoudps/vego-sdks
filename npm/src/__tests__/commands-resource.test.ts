import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";

import { VegoClient } from "../client.js";

describe("CommandsResource", () => {
  const commandCases: Array<[
    string,
    (client: VegoClient) => Promise<unknown>,
    Record<string, unknown>,
  ]> = [
    ["unlock", (client: VegoClient) => client.commands.unlock("device-1", { userId: 42 }), { name: "unlock", user_id: 42 }],
    ["lock", (client: VegoClient) => client.commands.lock("device-1"), { name: "lock" }],
    [
      "unlockExternal",
      (client: VegoClient) => client.commands.unlockExternal("device-1", "helmet"),
      { name: "unlock_external", target: "helmet" },
    ],
    [
      "lockExternal",
      (client: VegoClient) => client.commands.lockExternal("device-1", "battery"),
      { name: "lock_external", target: "battery" },
    ],
    [
      "batterySwap",
      (client: VegoClient) => client.commands.batterySwap("device-1", "unlock"),
      { name: "battery_swap", operation: "unlock" },
    ],
    ["queryExternalState", (client) => client.commands.queryExternalState("device-1", "oc33_cable"), { name: "query_external_state", target: "oc33_cable" }],
    ["locate", (client) => client.commands.locate("device-1"), { name: "locate" }],
    ["wifiLocate", (client) => client.commands.wifiLocate("device-1", { scanSeconds: 5 }), { name: "wifi_locate", scan_seconds: 5 }],
    ["setTracking", (client) => client.commands.setTracking("device-1", { unlockIntervalSec: 30 }), { name: "set_tracking", unlock_interval_sec: 30 }],
    ["ring", (client) => client.commands.ring("device-1", { times: 2 }), { name: "ring", times: 2 }],
    ["getStatus", (client) => client.commands.getStatus("device-1"), { name: "get_status" }],
    ["getFirmware", (client) => client.commands.getFirmware("device-1", "cable_lock"), { name: "get_firmware", target: "cable_lock" }],
    ["getIccid", (client) => client.commands.getIccid("device-1"), { name: "get_iccid" }],
    ["getBleMac", (client) => client.commands.getBleMac("device-1"), { name: "get_ble_mac" }],
    ["setBleKey", (client) => client.commands.setBleKey("device-1", "ABCDEFGH"), { name: "set_ble_key", key: "ABCDEFGH" }],
    ["setBleName", (client) => client.commands.setBleName("device-1", "VEGO"), { name: "set_ble_name", ble_name: "VEGO" }],
    ["setAudio", (client) => client.commands.setAudio("device-1", { volume: 11 }), { name: "set_audio", volume: 11 }],
    ["setHeartbeat", (client) => client.commands.setHeartbeat("device-1", 120), { name: "set_heartbeat", interval_sec: 120 }],
    ["setNetwork", (client) => client.commands.setNetwork("device-1", { serverAddr: "iot.vego.sa", serverPort: 1883 }), { name: "set_network", server_addr: "iot.vego.sa", server_port: 1883 }],
    ["setGlobal", (client) => client.commands.setGlobal("device-1", { movementSensitivity: 3 }), { name: "set_global", movement_sensitivity: 3 }],
    ["setEcu", (client) => client.commands.setEcu("device-1", { speedMode: 2 }), { name: "set_ecu", speed_mode: 2 }],
    ["setLed", (client) => client.commands.setLed("device-1", "on"), { name: "set_led", head_light: "on", rear_light: "off" }],
    ["setRfid", (client) => client.commands.setRfid("device-1", "add_by_id", { cardId: "A1B2C3D4" }), { name: "set_rfid", operation: "add_by_id", card_id: "A1B2C3D4" }],
    ["powerOff", (client) => client.commands.powerOff("device-1"), { name: "power_off" }],
    ["reboot", (client) => client.commands.reboot("device-1"), { name: "reboot" }],
    ["transparent", (client) => client.commands.transparent("device-1", { dstId: "01", index: "1000" }), { name: "transparent", dst_id: "01", index: "1000" }],
    ["iotCfgReset", (client) => client.commands.iotCfgReset("device-1"), { name: "iot_cfg_reset" }],
    ["moveVehicle", (client) => client.commands.moveVehicle("device-1", { enable: false }), { name: "move_vehicle", enable: false }],
    ["beaconValidate", (client) => client.commands.beaconValidate("device-1", "valid"), { name: "beacon_validate", result: "valid" }],
    ["queryBeacons", (client) => client.commands.queryBeacons("device-1"), { name: "query_beacons" }],
    ["otaStart", (client) => client.commands.otaStart("device-1", "0190e000-0000-7000-8000-000000000002"), { name: "ota_start", firmware_image_id: "0190e000-0000-7000-8000-000000000002" }],
    ["otaStop", (client) => client.commands.otaStop("device-1"), { name: "ota_stop" }],
    ["rfidAdminCard", (client) => client.commands.rfidAdminCard("device-1", "query"), { name: "rfid_admin_card", operation: "query" }],
    ["voicePrompt", (client) => client.commands.voicePrompt("device-1", "welcome"), { name: "voice_prompt", voice_id: "welcome" }],
    ["queryParam", (client) => client.commands.queryParam("device-1", ["SOFTVERSION"]), { name: "query_param", parameters: ["SOFTVERSION"] }],
    ["setParam", (client) => client.commands.setParam("device-1", { POSITIONT: "60" }), { name: "set_param", values: { POSITIONT: "60" } }],
    ["geofenceAcc", (client) => client.commands.geofenceAcc("device-1", true), { name: "geofence_acc", enable: true }],
    ["pauseRide", (client) => client.commands.pauseRide("device-1"), { name: "pause_ride" }],
    ["resumeRide", (client) => client.commands.resumeRide("device-1"), { name: "resume_ride" }],
    ["forceUnlock", (client) => client.commands.forceUnlock("device-1", "qa verification"), { name: "force_unlock", reason: "qa verification" }],
    ["armAntitheft", (client) => client.commands.armAntitheft("device-1"), { name: "arm_antitheft" }],
    ["fusionLocate", (client) => client.commands.fusionLocate("device-1"), { name: "fusion_locate" }],
    ["cabinetOpenSlot", (client) => client.commands.cabinetOpenSlot("device-1", 3), { name: "cabinet_open_slot", slot: 3, open_type: 1 }],
    ["cabinetQuerySlots", (client) => client.commands.cabinetQuerySlots("device-1"), { name: "cabinet_query_slots", realtime: false }],
    ["cabinetReboot", (client) => client.commands.cabinetReboot("device-1"), { name: "cabinet_reboot" }],
    ["cabinetEnableSlot", (client) => client.commands.cabinetEnableSlot("device-1", 2), { name: "cabinet_enable_slot", slot: 2 }],
    ["cabinetLockSlot", (client) => client.commands.cabinetLockSlot("device-1", 2), { name: "cabinet_lock_slot", slot: 2 }],
    ["cabinetChargeSlot", (client) => client.commands.cabinetChargeSlot("device-1", 2), { name: "cabinet_charge_slot", slot: 2 }],
    ["cabinetStopCharge", (client) => client.commands.cabinetStopCharge("device-1", 2), { name: "cabinet_stop_charge", slot: 2 }],
    ["cabinetQueryBms", (client) => client.commands.cabinetQueryBms("device-1", 2), { name: "cabinet_query_bms", slot: 2 }],
    ["chargerStart", (client) => client.commands.chargerStart("device-1", 2), { name: "charger_start", port: 2 }],
    ["chargerStop", (client) => client.commands.chargerStop("device-1", 2), { name: "charger_stop", port: 2 }],
    ["chargerQueryPorts", (client) => client.commands.chargerQueryPorts("device-1"), { name: "charger_query_ports" }],
    ["chargerReset", (client) => client.commands.chargerReset("device-1"), { name: "charger_reset" }],
  ];

  it.each(commandCases)("%s sends the canonical command name unchanged", async (_label, call, expectedCommand) => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ status: "queued", code: 202 }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    const client = new VegoClient({
      baseUrl: "https://example.invalid",
      apiKey: "vego_iot_test",
      fetch: fetchMock as unknown as typeof fetch,
    });

    await call(client);

    const [, init] = fetchMock.mock.calls[0] as unknown as [RequestInfo | URL, RequestInit];
    const body = JSON.parse(String(init.body));
    expect(body.device_id).toBe("device-1");
    expect(body.command).toEqual(expect.objectContaining(expectedCommand));
    expect(body.command.idempotency_key).toEqual(expect.any(String));
  });

  it("uses prefer_transport and exposes command matrix helpers", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/api/v1/command-matrix")) {
        return new Response(JSON.stringify({
          data: [
            {
              name: "unlock",
              capability: "unlock",
              support: "supported",
              transports: ["mqtt"],
              ack_policy: "requires_ack",
              payload_constraints: {},
              dangerous: false,
              product_slug: "tbit-v103-scooter",
              adapter_name: "tbit.v103_scooter.mqtt",
            },
          ],
          meta: { include_blocked: false, total: 1 },
        }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response(JSON.stringify({ status: "queued", code: 202 }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });
    const client = new VegoClient({
      baseUrl: "https://example.invalid",
      apiKey: "vego_iot_test",
      fetch: fetchMock as unknown as typeof fetch,
    });

    await client.commands.dispatch("device-1", { name: "unlock" }, { transport: "mqtt" });
    const [, init] = fetchMock.mock.calls[0] as unknown as [RequestInfo | URL, RequestInit];
    const body = JSON.parse(String(init.body));
    expect(body.prefer_transport).toBe("mqtt");
    expect(body.transport).toBeUndefined();

    const matrix = await client.commands.matrix({ adapter_name: "tbit.v103_scooter.mqtt" });
    expect(client.commands.supportsCommand(matrix.data, "unlock")).toBe(true);
    expect(client.commands.supportsCommand(matrix.data, "set_led")).toBe(false);
  });

  it("covers every hardware-supported command from the SDK matrix", () => {
    const matrix = JSON.parse(
      readFileSync(new URL("../../../contract-tests/command-matrix.json", import.meta.url), "utf8"),
    ) as { hardware_supported_commands: string[] };
    const covered = new Set(commandCases.map(([, , expected]) => expected.name));

    expect([...covered].sort()).toEqual([...matrix.hardware_supported_commands].sort());
  });
});
