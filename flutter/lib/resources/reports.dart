/// `/reports/*` — fleet + commercial reports (RFC §13.2).
///
/// `runJson` reuses the JSON pipeline; `runCsv` calls the engine
/// directly via `http.Client.get` so it can read the `text/csv` body
/// as bytes (`Uint8List`) — the typed pipeline only parses JSON.
library;

import 'dart:convert';
import 'dart:typed_data';

import 'package:http/http.dart' as http;

import '../src/client.dart';

class ReportsResource {
  final VegoClient _c;
  final http.Client _http;

  /// Pass [httpClient] to inject a mock or share a connection pool;
  /// defaults to a fresh `http.Client` per resource instance.
  ReportsResource(this._c, {http.Client? httpClient})
      : _http = httpClient ?? http.Client();

  /// GET /api/v1/reports — catalogue.
  Future<List<Map<String, dynamic>>> list() async {
    final raw = await _c.request('GET', '/api/v1/reports');
    final map = raw is Map ? Map<String, dynamic>.from(raw) : <String, dynamic>{};
    final data = map['data'];
    if (data is! List) return <Map<String, dynamic>>[];
    return data.map((j) => Map<String, dynamic>.from(j as Map)).toList();
  }

  /// GET /api/v1/reports/{id}.json — typed JSON payload.
  Future<Map<String, dynamic>> runJson(
    String id, [
    Map<String, dynamic> params = const {},
  ]) async {
    final raw = await _c.request(
      'GET',
      '/api/v1/reports/${Uri.encodeComponent(id)}.json',
      query: params,
    );
    return Map<String, dynamic>.from(raw as Map);
  }

  /// GET /api/v1/reports/{id}.csv — raw CSV bytes.
  ///
  /// Returns the body as `Uint8List` — callers can decode with
  /// `utf8.decode(bytes)` or write to disk via `File.writeAsBytes`.
  Future<Uint8List> runCsv(
    String id, [
    Map<String, dynamic> params = const {},
  ]) async {
    final uri = Uri.parse(
      '${_c.baseUrl.replaceAll(RegExp(r'/+$'), '')}'
      '/api/v1/reports/${Uri.encodeComponent(id)}.csv',
    ).replace(
      queryParameters:
          params.map((k, v) => MapEntry(k, v?.toString() ?? '')),
    );
    final headers = <String, String>{'Accept': 'text/csv'};
    final token = _c.token;
    if (token != null) headers['Authorization'] = 'Bearer $token';
    final res = await _http.get(uri, headers: headers).timeout(_c.timeout);
    if (res.statusCode < 200 || res.statusCode >= 300) {
      final body = res.body;
      Object? parsed;
      try {
        parsed = jsonDecode(body);
      } on FormatException {
        parsed = body;
      }
      final detail = parsed is Map && parsed['detail'] is String
          ? parsed['detail'] as String
          : res.reasonPhrase ?? 'csv download failed';
      throw VegoException(res.statusCode, detail, parsed);
    }
    return res.bodyBytes;
  }
}
