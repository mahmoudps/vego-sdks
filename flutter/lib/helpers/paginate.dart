/// Cursor-pagination helper, modelled as a Dart [Stream].
///
///     await for (final dev in paginate((cursor) =>
///       client.devices.listPage(cursor: cursor)
///     )) {
///       // …
///     }
///
/// `fetchPage` returns a record `(data: List<T>, nextCursor: String?)`
/// — the same shape every `/api/v1` cursor-paginated endpoint exposes
/// in canonicalised form. `nextCursor == null` signals end-of-stream.
///
/// Mirrors the TS / PHP SDK helpers; see those for the design rationale.
library;

import 'dart:async';

typedef _PageResult<T> = ({List<T> data, String? nextCursor});

Stream<T> paginate<T>(
  Future<_PageResult<T>> Function(String? cursor) fetchPage,
) async* {
  String? cursor;
  String? lastCursor;
  var firstPage = true;

  while (true) {
    final page = await fetchPage(cursor);
    for (final item in page.data) {
      yield item;
    }
    final next = page.nextCursor;
    if (next == null) return;
    if (!firstPage && next == lastCursor) {
      throw StateError(
        'paginate: server returned the same next_cursor twice in a row; refusing to loop',
      );
    }
    lastCursor = cursor;
    cursor = next;
    firstPage = false;
  }
}

/// Materialise [stream] into a list, optionally capped at [max] items.
/// When the cap is reached the underlying [paginate] iterator is
/// cancelled so we don't pull another page.
Future<List<T>> collect<T>(Stream<T> stream, {int? max}) async {
  final out = <T>[];
  final sub = stream.listen(null, cancelOnError: true);
  final done = Completer<void>();
  sub.onData((item) {
    out.add(item);
    if (max != null && out.length >= max) {
      sub.cancel();
      if (!done.isCompleted) done.complete();
    }
  });
  sub.onError((Object e, StackTrace st) {
    if (!done.isCompleted) done.completeError(e, st);
  });
  sub.onDone(() {
    if (!done.isCompleted) done.complete();
  });
  await done.future;
  return out;
}
