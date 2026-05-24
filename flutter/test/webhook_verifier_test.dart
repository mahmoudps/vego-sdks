// Tests for RFC-VEGO-IOT-001 §14 webhook signature verifier.
//
// Mirrors the TS and PHP test suites: same vectors, same reason codes.

import 'package:crypto/crypto.dart';
import 'package:test/test.dart';
import 'dart:convert' show utf8;

import '../lib/lib/webhook_verifier.dart';

const _secret = 's3cret-shared-with-engine';
const _nowEpoch = 1715432100;
const _body =
    '{"id":"evt_abc123","kind":"device.location","payload":{"lat":24.7,"lon":46.6}}';

DateTime _fixedNow() => DateTime.fromMillisecondsSinceEpoch(_nowEpoch * 1000, isUtc: true);

String _sign(int ts, String body, {String secret = _secret}) {
  final mac = Hmac(sha256, utf8.encode(secret)).convert(utf8.encode('$ts.$body'));
  return 't=$ts, v1=${mac.toString()}';
}

void main() {
  group('WebhookVerifier.verify', () {
    test('accepts a freshly-signed payload (happy path)', () {
      final r = WebhookVerifier.verify(
        secret: _secret,
        signatureHeader: _sign(_nowEpoch, _body),
        body: _body,
        now: _fixedNow(),
      );
      expect(r.valid, isTrue);
      expect(r.reason, isNull);
    });

    test('rejects stale timestamps as timestamp_skew (replay protection)', () {
      // 10 minutes ago — outside default 5-minute tolerance.
      final stale = _nowEpoch - 600;
      final r = WebhookVerifier.verify(
        secret: _secret,
        signatureHeader: _sign(stale, _body),
        body: _body,
        now: _fixedNow(),
      );
      expect(r.valid, isFalse);
      expect(r.reason, 'timestamp_skew');
    });

    test('rejects a payload signed with a wrong secret as bad_hmac', () {
      final r = WebhookVerifier.verify(
        secret: _secret,
        signatureHeader: _sign(_nowEpoch, _body, secret: 'other-secret'),
        body: _body,
        now: _fixedNow(),
      );
      expect(r.valid, isFalse);
      expect(r.reason, 'bad_hmac');
    });

    test('returns malformed for garbage headers', () {
      final r = WebhookVerifier.verify(
        secret: _secret,
        signatureHeader: 'this is not a signature header',
        body: _body,
        now: _fixedNow(),
      );
      expect(r.valid, isFalse);
      expect(r.reason, 'malformed');
    });

    test('returns missing_v1 when the v1 token is absent', () {
      final r = WebhookVerifier.verify(
        secret: _secret,
        signatureHeader: 't=$_nowEpoch',
        body: _body,
        now: _fixedNow(),
      );
      expect(r.valid, isFalse);
      expect(r.reason, 'missing_v1');
    });

    test('returns missing_t when the t token is absent', () {
      final fakeHex = '0' * 64;
      final r = WebhookVerifier.verify(
        secret: _secret,
        signatureHeader: 'v1=$fakeHex',
        body: _body,
        now: _fixedNow(),
      );
      expect(r.valid, isFalse);
      expect(r.reason, 'missing_t');
    });

    test('uppercase hex is accepted (lowercased for comparison)', () {
      final header = _sign(_nowEpoch, _body).toUpperCase();
      final r = WebhookVerifier.verify(
        secret: _secret,
        signatureHeader: header,
        body: _body,
        now: _fixedNow(),
      );
      expect(r.valid, isTrue);
    });

    test('custom tolerance window is honoured', () {
      final ts = _nowEpoch - 30;
      final tight = WebhookVerifier.verify(
        secret: _secret,
        signatureHeader: _sign(ts, _body),
        body: _body,
        tolerance: const Duration(seconds: 10),
        now: _fixedNow(),
      );
      expect(tight.reason, 'timestamp_skew');

      final loose = WebhookVerifier.verify(
        secret: _secret,
        signatureHeader: _sign(ts, _body),
        body: _body,
        tolerance: const Duration(seconds: 60),
        now: _fixedNow(),
      );
      expect(loose.valid, isTrue);
    });
  });
}
