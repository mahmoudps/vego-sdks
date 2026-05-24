/// `/products/*` — read-only product catalogue (RFC §13.2).
///
/// Catalogue is managed via YAML files; this SDK can only read.
/// `doc()` returns raw bytes so callers can stream PDFs / images.
library;

import 'dart:convert';
import 'dart:typed_data';

import 'package:http/http.dart' as http;

import '../src/client.dart';

class ProductsResource {
  final VegoClient _c;
  final http.Client _http;

  ProductsResource(this._c, {http.Client? httpClient})
      : _http = httpClient ?? http.Client();

  /// GET /api/v1/products — catalogue + summary counts.
  Future<Map<String, dynamic>> list({
    String? company,
    String? statusFilter,
  }) async {
    final raw = await _c.request('GET', '/api/v1/products', query: {
      if (company != null) 'company': company,
      if (statusFilter != null) 'status_filter': statusFilter,
    });
    return Map<String, dynamic>.from(raw as Map);
  }

  /// GET /api/v1/products/{slug} — one product.
  Future<Map<String, dynamic>> get(String slug) async {
    final raw = await _c.request(
      'GET',
      '/api/v1/products/${Uri.encodeComponent(slug)}',
    );
    return Map<String, dynamic>.from(raw as Map);
  }

  /// GET /api/v1/products/{slug}/docs/{filename} — binary product doc.
  ///
  /// Returns `Uint8List`; callers can `File.writeAsBytes(bytes)` or
  /// build a `MemoryImage(bytes)` for inline display.
  Future<Uint8List> doc(String slug, String filename) async {
    final uri = Uri.parse(
      '${_c.baseUrl.replaceAll(RegExp(r'/+$'), '')}'
      '/api/v1/products/${Uri.encodeComponent(slug)}'
      '/docs/${Uri.encodeComponent(filename)}',
    );
    final headers = <String, String>{'Accept': 'application/octet-stream'};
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
          : res.reasonPhrase ?? 'product doc download failed';
      throw VegoException(res.statusCode, detail, parsed);
    }
    return res.bodyBytes;
  }

  /// Browser-friendly URL builder (auth not appended; use a proxy or
  /// a short-lived signed URL).
  String docUrl(String slug, String filename) {
    return '${_c.baseUrl.replaceAll(RegExp(r'/+$'), '')}'
        '/api/v1/products/${Uri.encodeComponent(slug)}'
        '/docs/${Uri.encodeComponent(filename)}';
  }
}
