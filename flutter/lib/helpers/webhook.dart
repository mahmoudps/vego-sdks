/// Webhook signature verifier.
///
/// Mirrors the TypeScript SDK helper. The engine signs outbound webhook
/// payloads with HMAC-SHA256 over `"{unix_seconds}.{raw_body}"` and the
/// receiver re-derives the MAC with a shared secret:
///
///     X-Vego-Signature: t=1715432100, v1=ab12…ef
///
/// Throws [WebhookVerificationException] on missing / stale / forged
/// signatures. The exception's [code] is one of `missing`, `stale`,
/// `bad_signature` — same vocabulary the TS and PHP SDKs use.
library;

import 'dart:convert';

import 'package:crypto/crypto.dart';

/// Codes correspond 1:1 with the TS/PHP SDK helpers.
enum WebhookVerificationCode { missing, stale, badSignature }

class WebhookVerificationException implements Exception {
  final WebhookVerificationCode code;
  final String message;

  WebhookVerificationException(this.code, this.message);

  @override
  String toString() => 'WebhookVerificationException(${code.name}): $message';
}

/// Verify a Vego webhook delivery and return the decoded event map.
///
/// `headers` is the request's case-insensitive header map (Dart's
/// `Map<String, String>` from `package:http` and `dart:io` already
/// normalises case for the common cases — we lower-case again here to
/// be safe).
///
/// `body` is the raw bytes as received over the wire — pass
/// `request.bodyBytes` (http) or `await request.fold(<List<int>>[], ...)`
/// (dart:io); do NOT pass the JSON-decoded structure, the HMAC is
/// computed on the wire-level bytes.
Map<String, dynamic> verifyWebhook(
  Map<String, String> headers,
  List<int> body,
  String secret, {
  int toleranceSeconds = 300,
  DateTime Function()? now,
}) {
  final header = _pickHeader(headers, 'x-vego-signature');
  if (header == null) {
    throw WebhookVerificationException(
      WebhookVerificationCode.missing,
      'X-Vego-Signature header is missing',
    );
  }

  int? ts;
  String? provided;
  for (final raw in header.split(',')) {
    final part = raw.trim();
    final eq = part.indexOf('=');
    if (eq < 0) continue;
    final k = part.substring(0, eq).trim();
    final v = part.substring(eq + 1).trim();
    if (k == 't') {
      ts = int.tryParse(v);
    } else if (k == 'v1') {
      provided = v.toLowerCase();
    }
  }

  if (ts == null || provided == null || provided.isEmpty) {
    throw WebhookVerificationException(
      WebhookVerificationCode.missing,
      'X-Vego-Signature header is malformed (need t=… and v1=…)',
    );
  }

  final nowEpoch = ((now ?? DateTime.now)().millisecondsSinceEpoch / 1000).floor();
  if ((nowEpoch - ts).abs() > toleranceSeconds) {
    throw WebhookVerificationException(
      WebhookVerificationCode.stale,
      'Webhook timestamp $ts outside ±${toleranceSeconds}s of $nowEpoch',
    );
  }

  final bodyText = utf8.decode(body, allowMalformed: false);
  final signed = '$ts.$bodyText';
  final mac = Hmac(sha256, utf8.encode(secret)).convert(utf8.encode(signed));
  final expected = mac.toString().toLowerCase(); // hex lowercase

  if (!_timingSafeEqual(expected, provided)) {
    throw WebhookVerificationException(
      WebhookVerificationCode.badSignature,
      'HMAC signature does not match expected value',
    );
  }

  try {
    final decoded = jsonDecode(bodyText);
    if (decoded is! Map<String, dynamic>) {
      throw WebhookVerificationException(
        WebhookVerificationCode.badSignature,
        'Webhook body is not a JSON object',
      );
    }
    return decoded;
  } on FormatException catch (e) {
    throw WebhookVerificationException(
      WebhookVerificationCode.badSignature,
      'Webhook body is not valid JSON: ${e.message}',
    );
  }
}

String? _pickHeader(Map<String, String> headers, String name) {
  final target = name.toLowerCase();
  for (final entry in headers.entries) {
    if (entry.key.toLowerCase() == target) {
      return entry.value;
    }
  }
  return null;
}

/// Constant-time string comparison. Both inputs are expected to be
/// lower-case hex of equal length; the early-exit on length mismatch is
/// itself information-bearing but only reveals the agreed-upon hex size
/// (SHA-256 → 64 chars), which is public.
bool _timingSafeEqual(String a, String b) {
  if (a.length != b.length) return false;
  var diff = 0;
  for (var i = 0; i < a.length; i++) {
    diff |= a.codeUnitAt(i) ^ b.codeUnitAt(i);
  }
  return diff == 0;
}
