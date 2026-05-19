import 'dart:convert';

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

  test('command helpers preserve canonical lock command names', () {
    expect(Commands.unlock(userId: 42), {
      'name': 'unlock',
      'user_id': 42,
      'reset_ride_time': true,
    });
    expect(Commands.lock(), {'name': 'lock'});
    expect(Commands.unlockExternal(target: 'helmet'), {
      'name': 'unlock_external',
      'target': 'helmet',
    });
    expect(Commands.lockExternal(target: 'battery'), {
      'name': 'lock_external',
      'target': 'battery',
    });
    expect(Commands.batterySwap(operation: 'unlock'), {
      'name': 'battery_swap',
      'operation': 'unlock',
    });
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
