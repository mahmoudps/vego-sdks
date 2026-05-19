#!/usr/bin/env bash
# Flutter / Dart SDK contract runner.
#
# `flutter_test` is in dev_dependencies, but we don't need Flutter itself —
# we invoke the script with the Dart VM. Step:
#   1. `dart pub get` in sdks/flutter/ (resolves http, web_socket_channel)
#   2. run `runners/run_flutter.dart` from the SDK package root so it can
#      import 'package:vego_iot/vego_iot.dart' directly.
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
sdk_flutter="$(cd "${here}/../../flutter" && pwd)"

cd "${sdk_flutter}"
dart pub get >/dev/null
exec dart --packages=.dart_tool/package_config.json "${here}/run_flutter.dart" "$@"
