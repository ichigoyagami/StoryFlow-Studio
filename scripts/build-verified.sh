#!/usr/bin/env bash
set -euo pipefail

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

if [[ "${SITES_ENV_READY:-}" != "1" ]]; then
  exec "${script_dir}/sites-env.sh" -- "$0" "$@"
fi

command -v timeout || {
  echo "build-verified.sh requires GNU timeout." >&2
  exit 69
}

vinext="${SITES_PROJECT_ROOT}/node_modules/.bin/vinext"
if [[ ! -x "${vinext}" ]]; then
  echo "vinext is unavailable. Run npm run install:ci and wait for it to finish before building." >&2
  exit 69
fi

echo "Running bounded vinext build..."
timeout \
  --signal=TERM \
  --kill-after="${SITES_BUILD_KILL_AFTER:-10s}" \
  "${SITES_BUILD_TIMEOUT:-3m}" \
  "${vinext}" build

"${script_dir}/validate-artifact.sh"

echo "Building deterministic desktop renderer..."
desktop_vite="${SITES_PROJECT_ROOT}/node_modules/.bin/vite"
rm -rf "${SITES_PROJECT_ROOT}/dist-desktop"
timeout \
  --signal=TERM \
  --kill-after="${SITES_BUILD_KILL_AFTER:-10s}" \
  "${SITES_BUILD_TIMEOUT:-3m}" \
  "${desktop_vite}" build --config vite.desktop.config.ts

test -f "${SITES_PROJECT_ROOT}/dist-desktop/index.html"
grep -Eq '<script[^>]+type="module"[^>]+src="/assets/[^\"]+\.js"' "${SITES_PROJECT_ROOT}/dist-desktop/index.html"
echo "Validated desktop renderer: explicit client module and static assets are present."
