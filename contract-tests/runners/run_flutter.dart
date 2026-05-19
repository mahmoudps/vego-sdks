// Flutter / Dart SDK contract runner.
//
// Walks every JSON case file in ../cases/ and asserts the mock server's
// response. SDK-routed cases use VegoClient from package:vego_iot/...;
// the rest use plain dart:io HttpClient so we cover SSE, idempotency
// replay, products, OTA, and webhook signature without forcing the SDK
// to add a typed method per endpoint.
//
// Exits non-zero on any case failure.

import 'dart:async';
import 'dart:convert';
import 'dart:io';

// NOTE: package imports resolved by `dart pub get` in sdks/flutter/.
// `crypto` is a transitive dep of `http` so it is reachable from the
// SDK pubspec without an extra declaration.
import 'package:crypto/crypto.dart' show sha256, Hmac;
import 'package:vego_iot/vego_iot.dart' as vego;

const baseUrl = 'http://127.0.0.1:8765';

// ---------------------------------------------------------------------------
// "*" matcher.
// ---------------------------------------------------------------------------

List<dynamic> match(dynamic actual, dynamic spec) {
  if (spec == '*') {
    if (actual == null) return [false, 'expected non-empty, got null'];
    if (actual is String && actual.isEmpty) return [false, 'expected non-empty, got empty'];
    if (actual is List && actual.isEmpty) return [false, 'expected non-empty, got empty list'];
    if (actual is Map && actual.isEmpty) return [false, 'expected non-empty, got empty map'];
    return [true, ''];
  }
  if (spec is Map) {
    if (actual is! Map) return [false, 'expected object'];
    for (final e in spec.entries) {
      if (!actual.containsKey(e.key)) return [false, "missing key '${e.key}'"];
      final r = match(actual[e.key], e.value);
      if (!r[0]) return [false, "key '${e.key}': ${r[1]}"];
    }
    return [true, ''];
  }
  if (spec is List) {
    if (actual is! List || actual.length != spec.length) return [false, 'list length mismatch'];
    for (var i = 0; i < spec.length; i++) {
      final r = match(actual[i], spec[i]);
      if (!r[0]) return [false, 'index $i: ${r[1]}'];
    }
    return [true, ''];
  }
  return actual == spec ? [true, ''] : [false, 'expected $spec, got $actual'];
}

// ---------------------------------------------------------------------------
// Raw HTTP via dart:io HttpClient.
// ---------------------------------------------------------------------------

Future<Map<String, dynamic>> rawRequest(String method, String path,
    {dynamic body, Map<String, String>? headers}) async {
  final client = HttpClient();
  final req = await client.openUrl(method, Uri.parse('$baseUrl$path'));
  req.headers.set('Accept', 'application/json');
  headers?.forEach((k, v) => req.headers.set(k, v));
  if (body != null) {
    req.headers.contentType = ContentType('application', 'json');
    req.add(utf8.encode(jsonEncode(body)));
  }
  final res = await req.close();
  final bodyText = await res.transform(utf8.decoder).join();
  final ct = res.headers.value('content-type') ?? '';
  final parsed = ct.contains('json') && bodyText.isNotEmpty ? jsonDecode(bodyText) : bodyText;
  final hdrs = <String, String>{};
  res.headers.forEach((name, values) => hdrs[name.toLowerCase()] = values.join(','));
  client.close();
  return {'status': res.statusCode, 'headers': hdrs, 'body': parsed};
}

Future<Map<String, dynamic>> rawStream(String path, int maxSeconds) async {
  final client = HttpClient();
  final events = <String>[];
  String? terminal;
  final req = await client.openUrl('GET', Uri.parse('$baseUrl$path'));
  req.headers.set('Accept', 'text/event-stream');
  final res = await req.close();
  final deadline = DateTime.now().add(Duration(seconds: maxSeconds));
  final completer = Completer<void>();
  var buffer = '';
  late StreamSubscription sub;
  sub = res.transform(utf8.decoder).listen((chunk) {
    buffer += chunk;
    var idx = buffer.indexOf('\n\n');
    while (idx >= 0) {
      final piece = buffer.substring(0, idx);
      buffer = buffer.substring(idx + 2);
      for (final line in piece.split('\n')) {
        if (line.startsWith('event:')) {
          final evt = line.substring(6).trim();
          events.add(evt);
          if (evt == 'end') {
            terminal = evt;
            sub.cancel();
            if (!completer.isCompleted) completer.complete();
            return;
          }
        }
      }
      idx = buffer.indexOf('\n\n');
    }
    if (DateTime.now().isAfter(deadline)) {
      sub.cancel();
      if (!completer.isCompleted) completer.complete();
    }
  }, onDone: () {
    if (!completer.isCompleted) completer.complete();
  });

  await completer.future.timeout(Duration(seconds: maxSeconds + 2), onTimeout: () {
    sub.cancel();
  });
  final ct = res.headers.value('content-type') ?? '';
  client.close();
  return {'status': res.statusCode, 'content_type': ct, 'events': events, 'terminal': terminal};
}

// ---------------------------------------------------------------------------
// SDK-routed path.
// ---------------------------------------------------------------------------

Future<Map<String, dynamic>?> viaSdk(String id) async {
  final client = vego.VegoClient(baseUrl: baseUrl);
  try {
    if (id == 'auth-login-happy-path') {
      final out = await client.request('POST', '/api/v1/auth/login',
          body: {'email': 'admin@vego.sa', 'password': 'test'});
      return {'status': 200, 'headers': <String, String>{}, 'body': out};
    }
    if (id == 'list-devices') {
      final out = await client.request('GET', '/api/v1/devices');
      return {'status': 200, 'headers': <String, String>{}, 'body': out};
    }
    if (id == 'get-device-by-id') {
      final out = await client.request(
          'GET', '/api/v1/devices/11111111-1111-4111-8111-111111111111');
      return {'status': 200, 'headers': <String, String>{}, 'body': out};
    }
    if (id == 'device-twin-desired-patch') {
      final out = await client.devices.patchTwinDesired(
        '11111111-1111-4111-8111-111111111111',
        {'headlight': 'off'},
        ifMatch: '"mock-twin-v3"',
      );
      return {'status': 200, 'headers': <String, String>{}, 'body': out};
    }
    if (id == 'send-command-happy-path') {
      final out = await client.request('POST', '/api/v1/commands', body: {
        'device_id': '11111111-1111-4111-8111-111111111111',
        'command': {
          'name': 'unlock',
          'idempotency_key': '11111111-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
          'user_id': 42,
        },
      });
      return {'status': 200, 'headers': <String, String>{}, 'body': out};
    }
  } on vego.VegoException catch (e) {
    return {'status': e.status, 'headers': <String, String>{}, 'body': e.body};
  } finally {
    client.close();
  }
  return null;
}

// ---------------------------------------------------------------------------
// Validator.
// ---------------------------------------------------------------------------

List<dynamic> validate(Map<String, dynamic> caseObj, Map<String, dynamic> resp) {
  final expect = caseObj['expect'] as Map<String, dynamic>;
  if (resp['status'] != expect['status']) {
    return [false, "status ${resp['status']} != ${expect['status']}"];
  }
  if (expect.containsKey('content_type')) {
    final ct = (resp['headers']?['content-type']) ?? resp['content_type'] ?? '';
    if (!(ct as String).contains(expect['content_type'])) {
      return [false, "content-type '$ct' missing '${expect['content_type']}'"];
    }
  }
  if (expect.containsKey('header_has')) {
    final hh = expect['header_has'] as Map<String, dynamic>;
    for (final e in hh.entries) {
      final got = resp['headers']?[e.key.toLowerCase()];
      if (got != e.value) return [false, "header ${e.key}: expected ${e.value}, got $got"];
    }
  }
  if (expect['body_is_array'] == true) {
    if (resp['body'] is! List) return [false, 'expected array body'];
    final list = resp['body'] as List;
    if (expect.containsKey('body_length') && list.length != expect['body_length']) {
      return [false, 'body length ${list.length} != ${expect['body_length']}'];
    }
    if (expect.containsKey('body_array_item_has')) {
      for (var i = 0; i < list.length; i++) {
        final r = match(list[i], expect['body_array_item_has']);
        if (!r[0]) return [false, 'item $i: ${r[1]}'];
      }
    }
  }
  if (expect.containsKey('body_has')) {
    final r = match(resp['body'], expect['body_has']);
    if (!r[0]) return r;
  }
  if (expect.containsKey('body_array_at')) {
    final ba = expect['body_array_at'] as Map<String, dynamic>;
    dynamic nested = resp['body'];
    for (final part in (ba['path'] as String? ?? '').split('.').where((s) => s.isNotEmpty)) {
      if (nested is! Map || !nested.containsKey(part)) {
        return [false, "body_array_at: missing '$part'"];
      }
      nested = nested[part];
    }
    if (nested is! List) return [false, 'body_array_at not list'];
    if (ba.containsKey('min_length') && nested.length < ba['min_length']) {
      return [false, 'body_array_at length too small'];
    }
    if (ba.containsKey('item_has')) {
      final r = match(nested[0], ba['item_has']);
      if (!r[0]) return [false, 'body_array_at[0]: ${r[1]}'];
    }
  }
  if (expect.containsKey('signature_check')) {
    final sc = expect['signature_check'] as Map<String, dynamic>;
    final reqBody = (caseObj['request']?['body']) as Map<String, dynamic>;
    final secret = reqBody[sc['secret_from_request_body']] as String;
    final signature = resp['body'][sc['signature_field']] as String;
    final signedBody = resp['body'][sc['signed_body_field']] as String;
    final parts = <String, String>{};
    for (final p in signature.split(',')) {
      final kv = p.trim().split('=');
      parts[kv[0]] = kv[1];
    }
    final mac = Hmac(sha256, utf8.encode(secret));
    final digest = mac.convert(utf8.encode("${parts['t']}.$signedBody")).toString();
    if (digest != parts['v1']) return [false, 'HMAC mismatch'];
  }
  if (expect.containsKey('sse_min_events')) {
    final events = resp['events'] as List;
    if (events.length < expect['sse_min_events']) {
      return [false, 'sse events ${events.length} < ${expect['sse_min_events']}'];
    }
    if (expect.containsKey('sse_terminal_event') && resp['terminal'] != expect['sse_terminal_event']) {
      return [false, "sse terminal '${resp['terminal']}' != '${expect['sse_terminal_event']}'"];
    }
  }
  return [true, ''];
}

// ---------------------------------------------------------------------------
// Driver.
// ---------------------------------------------------------------------------

Future<int> main() async {
  final casesDir = Directory.fromUri(Platform.script.resolve('../cases'));
  final files = casesDir.listSync()
      .whereType<File>()
      .where((f) => f.path.endsWith('.json'))
      .toList()
    ..sort((a, b) => a.path.compareTo(b.path));
  var failed = 0;
  for (final f in files) {
    final caseObj = jsonDecode(await f.readAsString()) as Map<String, dynamic>;
    final req = caseObj['request'] as Map<String, dynamic>;
    Map<String, dynamic> resp;
    if ((req['mode']) == 'sse') {
      resp = await rawStream(req['path'] as String, (req['max_seconds'] as int?) ?? 12);
    } else {
      resp = (await viaSdk(caseObj['id'] as String)) ??
          await rawRequest(req['method'] as String, req['path'] as String,
              body: req['body'],
              headers: (req['headers'] as Map?)?.cast<String, String>());
    }
    final r = validate(caseObj, resp);
    final mark = r[0] ? 'PASS' : 'FAIL';
    print('[$mark] ${(caseObj['id'] as String).padRight(40)}  ${caseObj['title']}');
    if (!r[0]) {
      print('        reason: ${r[1]}');
      failed++;
    }
    if (r[0] && caseObj.containsKey('follow_up')) {
      final fu = caseObj['follow_up'] as Map<String, dynamic>;
      final fuReq = fu['request'] as Map<String, dynamic>;
      final fuResp = await rawRequest(fuReq['method'] as String, fuReq['path'] as String,
          body: fuReq['body'],
          headers: (fuReq['headers'] as Map?)?.cast<String, String>());
      final fr = validate({'request': fuReq, 'expect': fu['expect']}, fuResp);
      if (!fr[0]) {
        print('        follow_up: ${fr[1]}');
        failed++;
      }
    }
  }
  if (failed > 0) {
    stderr.writeln('\n$failed case(s) failed.');
    exit(1);
  }
  print('\nAll ${files.length} cases passed.');
  return 0;
}
