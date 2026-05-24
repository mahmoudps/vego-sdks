// Webhook signature verifier — RFC-VEGO-IOT-001 §14.
//
// Requires `package:crypto` (^3.0.0) on `pubspec.yaml`. If unavailable,
// substitute any HMAC-SHA256 implementation with the same byte-level
// output — the verifier compares hex digests for equality.

/// Pure verification of inbound Vego webhook signatures.
///
/// The engine emits `X-Vego-Signature: t=<unix-seconds>, v1=<hex>` where
/// the MAC is `HMAC_SHA256(secret, "{t}.{raw_body}")` rendered as
/// lowercase hex. This module re-derives that MAC and compares it to
/// the header value in constant time.
///
/// The API is intentionally side-effect free: there is no logging, no
/// `print`, and no exception path. All failure modes are reported via
/// [VerifyResult.reason] so callers can map directly to HTTP responses
/// (401 for `bad_hmac`/`missing_*`, 408 for `timestamp_skew`, 400 for
/// `malformed`).
library;

import 'dart:convert' show utf8;

import 'package:crypto/crypto.dart' show Hmac, sha256;

/// Outcome of [WebhookVerifier.verify]. Never thrown — pure value.
class VerifyResult {
  final bool valid;
  final String? reason;

  /// Allowed reason vocabulary, matching the TS/PHP SDKs.
  static const Set<String> reasons = {
    'missing_t',
    'missing_v1',
    'timestamp_skew',
    'bad_hmac',
    'malformed',
  };

  const VerifyResult(this.valid, [this.reason]);

  static const VerifyResult ok = VerifyResult(true);

  factory VerifyResult.fail(String reason) => VerifyResult(false, reason);

  @override
  String toString() => 'VerifyResult(valid: $valid, reason: $reason)';
}

class WebhookVerifier {
  WebhookVerifier._();

  /// Default replay window — 5 minutes either side of the signed `t`.
  static const Duration defaultTolerance = Duration(minutes: 5);

  /// Pure HMAC-SHA256 signature verifier. Never throws — every failure
  /// path returns a [VerifyResult] with a non-null [VerifyResult.reason].
  ///
  /// [secret] is the shared secret with the engine.
  /// [signatureHeader] is the raw value of the `X-Vego-Signature` header.
  /// [body] is the raw request body as a string (UTF-8 sequence).
  /// [tolerance] is the replay window; defaults to 5 minutes.
  /// [now] is an injectable clock for testing.
  static VerifyResult verify({
    required String secret,
    required String signatureHeader,
    required String body,
    Duration tolerance = defaultTolerance,
    DateTime? now,
  }) {
    if (signatureHeader.isEmpty) {
      return VerifyResult.fail('malformed');
    }

    String? tsRaw;
    String? v1Raw;

    for (final raw in signatureHeader.split(',')) {
      final part = raw.trim();
      if (part.isEmpty) continue;
      final eq = part.indexOf('=');
      if (eq <= 0) {
        // Token without a key=value separator → header is malformed.
        return VerifyResult.fail('malformed');
      }
      final key = part.substring(0, eq).trim().toLowerCase();
      final value = part.substring(eq + 1).trim();
      if (key == 't') {
        if (tsRaw != null) return VerifyResult.fail('malformed');
        tsRaw = value;
      } else if (key == 'v1') {
        if (v1Raw != null) return VerifyResult.fail('malformed');
        v1Raw = value.toLowerCase();
      }
      // Unknown keys ignored for forward compatibility.
    }

    if (tsRaw == null) {
      return VerifyResult.fail('missing_t');
    }
    if (v1Raw == null || v1Raw.isEmpty) {
      return VerifyResult.fail('missing_v1');
    }

    final ts = int.tryParse(tsRaw);
    if (ts == null) {
      return VerifyResult.fail('malformed');
    }

    // SHA-256 hex digest is always 64 lowercase hex chars.
    if (v1Raw.length != 64 || !_isHex(v1Raw)) {
      return VerifyResult.fail('malformed');
    }

    final nowEpoch =
        ((now ?? DateTime.now()).millisecondsSinceEpoch / 1000).floor();
    if ((nowEpoch - ts).abs() > tolerance.inSeconds) {
      return VerifyResult.fail('timestamp_skew');
    }

    // HMAC over UTF-8 bytes of "{ts}.{body}" — same string-concat the
    // engine signs with.
    final signed = utf8.encode('$ts.$body');
    final mac = Hmac(sha256, utf8.encode(secret)).convert(signed);
    final expectedHex = mac.toString().toLowerCase();

    if (!_constantTimeEqual(expectedHex, v1Raw)) {
      return VerifyResult.fail('bad_hmac');
    }
    return VerifyResult.ok;
  }

  static bool _isHex(String s) {
    for (var i = 0; i < s.length; i++) {
      final c = s.codeUnitAt(i);
      final isDigit = c >= 0x30 && c <= 0x39;
      final isLower = c >= 0x61 && c <= 0x66;
      if (!isDigit && !isLower) return false;
    }
    return true;
  }

  /// Constant-time string comparison. Both sides are expected to be
  /// lowercase hex of equal length (caller-enforced). The length-mismatch
  /// early exit only reveals the public hex size (64), so it's not a
  /// useful side-channel.
  static bool _constantTimeEqual(String a, String b) {
    if (a.length != b.length) return false;
    var diff = 0;
    for (var i = 0; i < a.length; i++) {
      diff |= a.codeUnitAt(i) ^ b.codeUnitAt(i);
    }
    return diff == 0;
  }
}
