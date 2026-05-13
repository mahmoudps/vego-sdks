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

  test('geofences cover detail, live status, simulation, and If-Match', () async {
    final httpClient = _RecordingClient([
      _json({'data': [{'id': 'g1'}]}),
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

    expect(await vego.geofences.list(), [{'id': 'g1'}]);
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
    final response = _responses[_index < _responses.length ? _index++ : _responses.length - 1];
    return http.StreamedResponse(
      Stream.value(response.bodyBytes),
      response.statusCode,
      headers: response.headers,
      reasonPhrase: response.reasonPhrase,
      request: request,
    );
  }
}
