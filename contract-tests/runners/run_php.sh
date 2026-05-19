#!/usr/bin/env bash
# PHP SDK contract runner.
#
# Loads the local sdks/php/ package via composer autoload and walks every
# case JSON file in ../cases/. Cases that have a typed SDK method route
# through VegoClient; the rest fall back to Guzzle calls inside the same
# PHP harness — both paths land at the same wire contract.
#
# Requires PHP 8.1+ and composer.
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
sdk_php="$(cd "${here}/../../php" && pwd)"

cd "${sdk_php}"
composer install --no-interaction --quiet --no-progress >/dev/null 2>&1 || composer dump-autoload --no-interaction --quiet

cd "${here}"
exec php "${here}/run_php.php" "$@"
