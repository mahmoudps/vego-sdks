import 'dart:convert';
import 'dart:io';

import 'package:http/http.dart' as http;
import 'package:test/test.dart';
import 'package:vego_iot/vego_iot.dart';

void main() {
  test('VegoClient exposes every typed panel resource', () {
    final vego = VegoClient(
      baseUrl: 'https://example.invalid',
      apiKey: 'vego_iot_test',
      httpClient: _RecordingClient([]),
    );

    expect(vego.audit, isA<AuditResource>());
    expect(vego.geofences, isA<GeofencesResource>());
    expect(vego.maintenance, isA<MaintenanceResource>());
    expect(vego.me, isA<MeResource>());
    expect(vego.notifications, isA<NotificationsResource>());
    expect(vego.operators, isA<OperatorsResource>());
    expect(vego.otaCampaigns, isA<OtaCampaignsResource>());
    expect(vego.products, isA<ProductsResource>());
    expect(vego.reports, isA<ReportsResource>());
    expect(vego.tenants, isA<TenantsResource>());
  });

  test('device and Device Twin events expose the durable twin snapshot', () {
    final twin = {
      'reported': {
        'headlight': {
          'value': 'on',
          'source': {'kind': 'user_behavior', 'time': '2026-05-13T10:00:00Z'},
        },
      },
    };
    final device = Device.fromJson({
      'id': 'device-1',
      'imei': '862499071460100',
      'vendor': 'omni',
      'adapter_name': 'omni.m131_scooter.mqtt',
      'device_kind': 'scooter',
      'target_mode': 'live',
      'device_twin': twin,
    });
    final event = VegoEvent.fromJson({
      'kind': 'device_twin.reported.patch',
      'device_id': 'device-1',
      'device_twin': twin,
      'patch': {'headlight': twin['reported']!['headlight']},
      'source_event_kind': 'user_behavior',
    });

    expect(device.deviceTwin['reported']['headlight']['value'], 'on');
    expect(event.deviceTwin['reported']['headlight']['value'], 'on');
  });

  test('Commands.setLed builds the M131-compatible light command', () {
    expect(Commands.setLed(headLight: 'on'), {
      'name': 'set_led',
      'head_light': 'on',
      'rear_light': 'off',
    });
  });

  test('commands use prefer_transport and expose command matrix helpers', () async {
    final httpClient = _RecordingClient([
      _json({'status': 'queued', 'code': 202}),
      _json({
        'data': [
          {
            'name': 'unlock',
            'capability': 'unlock',
            'support': 'supported',
            'transports': ['mqtt'],
            'ack_policy': 'requires_ack',
            'payload_constraints': {},
            'dangerous': false,
            'product_slug': 'tbit-v103-scooter',
            'adapter_name': 'tbit.v103_scooter.mqtt',
          }
        ],
        'meta': {'include_blocked': false, 'total': 1},
      }),
    ]);
    final vego = VegoClient(
      baseUrl: 'https://example.invalid',
      apiKey: 'vego_iot_test',
      httpClient: httpClient,
    );

    await vego.commands.dispatch('device-1', Commands.unlock(), transport: 'mqtt');
    final body = jsonDecode((httpClient.requests[0] as http.Request).body) as Map;
    expect(body['prefer_transport'], 'mqtt');
    expect(body.containsKey('transport'), isFalse);

    final matrixRaw = await vego.commands.matrix(adapterName: 'tbit.v103_scooter.mqtt');
    final matrix = (matrixRaw['data'] as List)
        .map((row) => CommandMatrixEntry.fromJson(Map<String, dynamic>.from(row as Map)))
        .toList();
    expect(httpClient.requests[1].url.queryParameters['adapter_name'], 'tbit.v103_scooter.mqtt');
    expect(vego.commands.supportsCommand(matrix, 'unlock'), isTrue);
    expect(vego.commands.supportsCommand(matrix, 'set_led'), isFalse);
  });

  test('command helpers preserve canonical hardware command names', () {
    final cases = [
      _CommandCase(Commands.unlock(userId: 42), {
        'name': 'unlock',
        'user_id': 42,
        'reset_ride_time': true,
      }),
      _CommandCase(Commands.lock(), {'name': 'lock'}),
      _CommandCase(Commands.unlockExternal(target: 'helmet'), {
        'name': 'unlock_external',
        'target': 'helmet',
      }),
      _CommandCase(Commands.lockExternal(target: 'battery'), {
        'name': 'lock_external',
        'target': 'battery',
      }),
      _CommandCase(Commands.queryExternalState(target: 'oc33_cable'), {
        'name': 'query_external_state',
        'target': 'oc33_cable',
      }),
      _CommandCase(Commands.locate(), {'name': 'locate'}),
      _CommandCase(Commands.wifiLocate(scanSeconds: 5), {
        'name': 'wifi_locate',
        'scan_seconds': 5,
      }),
      _CommandCase(Commands.setTracking(unlockIntervalSec: 30), {
        'name': 'set_tracking',
        'unlock_interval_sec': 30,
      }),
      _CommandCase(Commands.ring(times: 2), {'name': 'ring', 'times': 2}),
      _CommandCase(Commands.getStatus(), {'name': 'get_status'}),
      _CommandCase(Commands.getFirmware(target: 'cable_lock'), {
        'name': 'get_firmware',
        'target': 'cable_lock',
      }),
      _CommandCase(Commands.getIccid(), {'name': 'get_iccid'}),
      _CommandCase(Commands.getBleMac(), {'name': 'get_ble_mac'}),
      _CommandCase(Commands.setBleKey('ABCDEFGH'), {
        'name': 'set_ble_key',
        'key': 'ABCDEFGH',
      }),
      _CommandCase(Commands.setBleName('VEGO'), {
        'name': 'set_ble_name',
        'ble_name': 'VEGO',
      }),
      _CommandCase(Commands.setAudio(volume: 11), {
        'name': 'set_audio',
        'volume': 11,
      }),
      _CommandCase(Commands.setHeartbeat(intervalSec: 120), {
        'name': 'set_heartbeat',
        'interval_sec': 120,
      }),
      _CommandCase(
        Commands.setNetwork(serverAddr: 'iot.vego.sa', serverPort: 1883),
        {
          'name': 'set_network',
          'server_addr': 'iot.vego.sa',
          'server_port': 1883,
        },
      ),
      _CommandCase(Commands.setGlobal(movementSensitivity: 3), {
        'name': 'set_global',
        'movement_sensitivity': 3,
      }),
      _CommandCase(Commands.setEcu(speedMode: 2), {
        'name': 'set_ecu',
        'speed_mode': 2,
      }),
      _CommandCase(Commands.setLed(headLight: 'on'), {
        'name': 'set_led',
        'head_light': 'on',
        'rear_light': 'off',
      }),
      _CommandCase(
        Commands.setRfid(operation: 'add_by_id', cardId: 'A1B2C3D4'),
        {
          'name': 'set_rfid',
          'operation': 'add_by_id',
          'card_id': 'A1B2C3D4',
        },
      ),
      _CommandCase(Commands.powerOff(), {'name': 'power_off'}),
      _CommandCase(Commands.reboot(), {'name': 'reboot'}),
      _CommandCase(Commands.transparent(dstId: '01', index: '1000'), {
        'name': 'transparent',
        'dst_id': '01',
        'index': '1000',
      }),
      _CommandCase(Commands.iotCfgReset(), {'name': 'iot_cfg_reset'}),
      _CommandCase(Commands.moveVehicle(enable: false), {
        'name': 'move_vehicle',
        'enable': false,
      }),
      _CommandCase(Commands.beaconValidate(result: 'valid'), {
        'name': 'beacon_validate',
        'result': 'valid',
      }),
      _CommandCase(Commands.queryBeacons(), {'name': 'query_beacons'}),
      _CommandCase(
        Commands.otaStart(
          firmwareImageId: '0190e000-0000-7000-8000-000000000002',
        ),
        {
          'name': 'ota_start',
          'firmware_image_id': '0190e000-0000-7000-8000-000000000002',
        },
      ),
      _CommandCase(Commands.otaStop(), {'name': 'ota_stop'}),
      _CommandCase(Commands.rfidAdminCard(operation: 'query'), {
        'name': 'rfid_admin_card',
        'operation': 'query',
      }),
      _CommandCase(Commands.voicePrompt('welcome'), {
        'name': 'voice_prompt',
        'voice_id': 'welcome',
      }),
      _CommandCase(Commands.queryParam(['SOFTVERSION']), {
        'name': 'query_param',
        'parameters': ['SOFTVERSION'],
      }),
      _CommandCase(Commands.setParam({'POSITIONT': '60'}), {
        'name': 'set_param',
        'values': {'POSITIONT': '60'},
      }),
      _CommandCase(Commands.geofenceAcc(enable: true), {
        'name': 'geofence_acc',
        'enable': true,
      }),
      _CommandCase(Commands.batterySwap(operation: 'unlock'), {
        'name': 'battery_swap',
        'operation': 'unlock',
      }),
      _CommandCase(Commands.pauseRide(), {'name': 'pause_ride'}),
      _CommandCase(Commands.resumeRide(), {'name': 'resume_ride'}),
      _CommandCase(Commands.forceUnlock(reason: 'qa verification'), {
        'name': 'force_unlock',
        'reason': 'qa verification',
      }),
      _CommandCase(Commands.armAntitheft(), {'name': 'arm_antitheft'}),
      _CommandCase(Commands.fusionLocate(), {'name': 'fusion_locate'}),
    ];

    for (final testCase in cases) {
      for (final entry in testCase.expected.entries) {
        expect(testCase.actual, containsPair(entry.key, entry.value));
      }
    }

    final matrix = jsonDecode(_commandMatrixFile().readAsStringSync())
        as Map<String, dynamic>;
    final covered = cases
        .map((testCase) => testCase.expected['name'] as String)
        .toList()
      ..sort();
    final supported = List<String>.from(
        matrix['hardware_supported_commands'] as List<dynamic>)
      ..sort();
    expect(covered, supported);
  });

  test('geofences cover detail, live status, simulation, and If-Match',
      () async {
    final httpClient = _RecordingClient([
      _json({
        'data': [
          {'id': 'g1'}
        ]
      }),
      _json({'id': 'g1'}),
      _json([]),
      _json([]),
      _json({'inside': true, 'matched_rules': []}),
      _json({'id': 'g1'}),
      _json({'status': 'deleted'}),
    ]);
    final vego = VegoClient(
      baseUrl: 'https://example.invalid',
      apiKey: 'vego_iot_test',
      httpClient: httpClient,
    );

    expect(await vego.geofences.list(), [
      {'id': 'g1'}
    ]);
    await vego.geofences.get('g1');
    await vego.geofences.status();
    await vego.geofences.statusFor('g1');
    await vego.geofences.simulate('g1', lat: 24.7, lng: 46.6);
    await vego.geofences.update(
      'g1',
      name: 'zone',
      polygon: {},
      ifMatch: '"abc"',
    );
    await vego.geofences.delete('g1', ifMatch: '"abc"');

    expect(httpClient.requests[3].url.path, '/api/v1/geofences/g1/status');
    expect(httpClient.requests[4].url.path, '/api/v1/geofences/g1/simulate');
    expect(httpClient.requests[5].headers['If-Match'], '"abc"');
    expect(httpClient.requests[6].headers['If-Match'], '"abc"');
  });

  test('devices patch desired twin with If-Match', () async {
    final httpClient = _RecordingClient([
      _json({
        'reported': {},
        'desired': {'headlight': 'on'},
        'delta': {},
      }),
    ]);
    final vego = VegoClient(
      baseUrl: 'https://example.invalid',
      apiKey: 'vego_iot_test',
      httpClient: httpClient,
    );

    final twin = await vego.devices.patchTwinDesired(
      'device-1',
      {'headlight': 'on'},
      ifMatch: '"abc"',
    );

    expect(twin['desired']['headlight'], 'on');
    expect(httpClient.requests[0].url.path,
        '/api/v1/devices/device-1/twin/desired');
    expect(httpClient.requests[0].headers['If-Match'], '"abc"');
    final body = (httpClient.requests[0] as http.Request).body;
    expect(jsonDecode(body), {
      'patch': {'headlight': 'on'}
    });
  });

  test('devices support fleet filters, summary, and create', () async {
    final httpClient = _RecordingClient([
      _json([]),
      _json({'total': 1, 'online': 0}),
      _json({
        'id': 'device-1',
        'imei': '8679',
        'vendor': 'omni',
        'adapter_name': 'expected',
        'device_kind': 'scooter',
        'target_mode': 'live',
      }),
    ]);
    final vego = VegoClient(
      baseUrl: 'https://example.invalid',
      apiKey: 'vego_iot_test',
      httpClient: httpClient,
    );

    await vego.devices
        .list(q: 'scooter', status: 'online', cursor: '25', limit: 10);
    final summary = await vego.devices.summary();
    final created =
        await vego.devices.create({'imei': '8679', 'vendor': 'omni'});

    expect(httpClient.requests[0].url.queryParameters['q'], 'scooter');
    expect(httpClient.requests[0].url.queryParameters['status'], 'online');
    expect(summary['total'], 1);
    expect(created.imei, '8679');
    expect(httpClient.requests[1].url.path, '/api/v1/devices/summary');
    expect(httpClient.requests[2].url.path, '/api/v1/devices');
  });
}

http.Response _json(Object body) => http.Response(
      jsonEncode(body),
      200,
      headers: {'content-type': 'application/json'},
    );

class _RecordingClient extends http.BaseClient {
  final List<http.Response> _responses;
  final requests = <http.BaseRequest>[];
  var _index = 0;

  _RecordingClient(this._responses);

  @override
  Future<http.StreamedResponse> send(http.BaseRequest request) async {
    requests.add(request);
    final response = _responses[
        _index < _responses.length ? _index++ : _responses.length - 1];
    return http.StreamedResponse(
      Stream.value(response.bodyBytes),
      response.statusCode,
      headers: response.headers,
      reasonPhrase: response.reasonPhrase,
      request: request,
    );
  }
}

File _commandMatrixFile() {
  final candidates = [
    File('../contract-tests/command-matrix.json'),
    File('contract-tests/command-matrix.json'),
  ];
  return candidates.firstWhere((file) => file.existsSync());
}

class _CommandCase {
  final Map<String, dynamic> actual;
  final Map<String, dynamic> expected;

  const _CommandCase(this.actual, this.expected);
}
