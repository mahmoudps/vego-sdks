/// Jittered exponential backoff for transient SDK failures.
///
///     final devices = await withRetry(() => client.devices.list());
///
/// Defaults: 5 attempts, 500 ms base, 30 s cap, full jitter. Retries on
/// [VegoException]s with `status >= 500` plus `SocketException` /
/// `TimeoutException` / `HandshakeException` — i.e. transport-level
/// flakes that are worth a second shot. Override [retryOn] for tighter
/// or looser policies.
///
/// Mirrors the TypeScript SDK's `withRetry` and the PHP SDK's
/// `Retry::call`.
library;

import 'dart:async';
import 'dart:io' show HandshakeException, SocketException;
import 'dart:math' as math;

import '../src/client.dart' show VegoException;

enum JitterMode { full, equal, none }

Future<T> withRetry<T>(
  Future<T> Function() fn, {
  int maxAttempts = 5,
  Duration baseDelay = const Duration(milliseconds: 500),
  Duration cap = const Duration(seconds: 30),
  JitterMode jitter = JitterMode.full,
  bool Function(Object error)? retryOn,
  Future<void> Function(Duration delay)? sleep,
  math.Random? random,
}) async {
  final predicate = retryOn ?? defaultRetryOn;
  final rng = random ?? math.Random();
  final doSleep = sleep ?? ((d) => Future<void>.delayed(d));

  var attempt = 0;
  while (true) {
    attempt += 1;
    try {
      return await fn();
    } catch (err) {
      final lastAttempt = attempt >= maxAttempts;
      if (lastAttempt || !predicate(err)) {
        rethrow;
      }
      final delay = computeBackoff(
        attempt: attempt,
        baseDelay: baseDelay,
        cap: cap,
        jitter: jitter,
        random: rng,
      );
      await doSleep(delay);
    }
  }
}

Duration computeBackoff({
  required int attempt,
  required Duration baseDelay,
  required Duration cap,
  required JitterMode jitter,
  required math.Random random,
}) {
  final rawMs = math.min(
    cap.inMilliseconds,
    baseDelay.inMilliseconds * math.pow(2, attempt - 1).toInt(),
  );
  switch (jitter) {
    case JitterMode.none:
      return Duration(milliseconds: rawMs);
    case JitterMode.equal:
      final value = rawMs / 2 + random.nextDouble() * (rawMs / 2);
      return Duration(milliseconds: value.round());
    case JitterMode.full:
      final value = random.nextDouble() * rawMs;
      return Duration(milliseconds: value.round());
  }
}

bool defaultRetryOn(Object err) {
  if (err is VegoException) {
    return err.status == 0 || err.status >= 500;
  }
  if (err is SocketException || err is HandshakeException) return true;
  if (err is TimeoutException) return true;
  return false;
}
