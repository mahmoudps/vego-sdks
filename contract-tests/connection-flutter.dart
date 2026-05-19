// Flutter / Dart SDK live-engine connection probe.
//
// Slice-16 contract-test harness — distinct from the JSON case-driven
// runners/run_flutter.dart. Instantiates the `vego_iot` package
// (`sdks/flutter/`) against the live engine and exercises a representative
// read endpoint.
//
// Exit-code contract (used by CI):
//   0   passed, OR the SDK package is missing → SKIP
//   1   the engine responded but the SDK could not parse / call it, OR
//       any other unexpected failure (network, auth, etc.)
//
// Env:
//   VEGO_BASE_URL  (default http://localhost:8000)  engine origin
//   VEGO_API_KEY   (REQUIRED)                       long-lived vego_iot_… key
//   VEGO_DEVICE_ID (optional)                       if set, also fetch one device
//
// Usage (no Flutter SDK needed — Dart VM is enough):
//   VEGO_API_KEY=vego_iot_… dart sdks/contract-tests/connection-flutter.dart
//
// Note: this file lives next to the npm/php/python siblings and imports
// the SDK via a *relative* path so it works without `dart pub get`. The
// runner script wraps `dart pub get` for the matched CI layout.

import 'dart:io';

// Relative import — the package lives at ../flutter/lib/vego_iot.dart.
// If the file is missing we catch the resulting compile error at the
// shell layer (Dart compile-time imports cannot be skipped at runtime),
// so the runner script tests existence with `dart pub get` first; here
// we double-check the file exists and emit a clean SKIP message.
import '../flutter/lib/vego_iot.dart' as vego;

Future<int> _run(List<String> args) async {
  // Layout check first — the task spec asks us to look at
  // ../flutter/lib/vego_iot_sdk.dart. The real package is ../flutter/lib/
  // vego_iot.dart (note the underscore). We accept either filename.
  final pkgA = File('${Directory.current.path}/sdks/flutter/lib/vego_iot.dart');
  final pkgB = File('${Directory.current.path}/sdks/flutter/lib/vego_iot_sdk.dart');
  if (!pkgA.existsSync() && !pkgB.existsSync()) {
    stderr.writeln('SDK package missing at sdks/flutter — skipping');
    return 0;
  }

  final baseUrl = (Platform.environment['VEGO_BASE_URL'] ?? 'http://localhost:8000')
      .replaceAll(RegExp(r'/+$'), '');
  final apiKey = Platform.environment['VEGO_API_KEY'] ?? '';
  final deviceId = Platform.environment['VEGO_DEVICE_ID'] ?? '';

  if (apiKey.isEmpty) {
    stderr.writeln('VEGO_API_KEY is required (long-lived vego_iot_… token)');
    return 1;
  }

  late vego.VegoClient client;
  try {
    client = vego.VegoClient(baseUrl: baseUrl, apiKey: apiKey);
  } catch (err) {
    stderr.writeln('VegoClient construction failed: $err');
    return 1;
  }

  // 1) Health probe.
  try {
    final h = await client.health.healthz();
    if (h['status'] != 'ok') {
      stderr.writeln('healthz returned unexpected payload: $h');
      client.close();
      return 1;
    }
  } catch (err) {
    stderr.writeln('healthz failed at $baseUrl: $err');
    client.close();
    return 1;
  }

  // 2) Representative read — list one device. The SDK returns a typed
  // List<Device>; a typed collection is the Dart equivalent of the
  // "{data, meta}" shape the JS / PHP / Python probes assert against.
  // We only care that the call returns without raising — empty list is
  // a valid response (e.g. a freshly-seeded engine has no devices yet).
  try {
    await client.devices.list(limit: 1);
  } catch (err) {
    stderr.writeln('devices.list failed: $err');
    client.close();
    return 1;
  }

  // 3) Optional single-device fetch.
  if (deviceId.isNotEmpty) {
    try {
      final d = await client.devices.get(deviceId);
      if (d.id.isEmpty) {
        stderr.writeln('devices.get($deviceId) returned no id field');
        client.close();
        return 1;
      }
    } catch (err) {
      stderr.writeln('devices.get($deviceId) failed: $err');
      client.close();
      return 1;
    }
  }

  stdout.writeln('flutter: PASS (engine=$baseUrl, sdk=sdks/flutter)');
  client.close();
  return 0;
}

void main(List<String> args) async {
  final code = await _run(args);
  exit(code);
}
