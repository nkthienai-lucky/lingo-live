#!/usr/bin/env bash
# Install one Playwright browser and the Ubuntu packages it needs, on a GitHub-hosted runner.
#
# Why this exists (2026-12-14): `playwright install --with-deps webkit` downloads ~190 MB of apt
# packages on every run. The runner's Azure Ubuntu mirror sometimes slows to a trickle; the step
# then ran 10-34 min without failing, so the old retry loop never fired and the job (and the
# production deploy waiting on it) only moved on when someone cancelled it.
#
# What it does now:
#   1. browser binary: `playwright install <browser>` (restored from the ms-playwright cache);
#   2. apt packages: .deb files are reused from APT_DEB_CACHE (an actions/cache folder), so a warm
#      run downloads almost nothing;
#   3. each apt attempt is capped (APT_ATTEMPT_SECONDS, default 300 s); attempts 2-3 switch to
#      archive.ubuntu.com, and apt itself retries and drops stalled connections;
#   4. after success the downloaded .debs are copied back for the cache to save.
# Usage: scripts/ci-install-playwright.sh <chromium|webkit|firefox>
set -euo pipefail

browser="${1:?usage: ci-install-playwright.sh <browser>}"
deb_cache="${APT_DEB_CACHE:-$HOME/.cache/apt-debs}"
attempt_seconds="${APT_ATTEMPT_SECONDS:-300}"
playwright="$PWD/node_modules/.bin/playwright"

echo "::group::Browser binary ($browser)"
"$playwright" install "$browser"
echo "::endgroup::"

# Keep downloaded .debs (so they can be cached) and make apt give up on dead connections.
sudo rm -f /etc/apt/apt.conf.d/docker-clean
printf '%s\n' \
  'APT::Keep-Downloaded-Packages "true";' \
  'Acquire::Retries "3";' \
  'Acquire::http::Timeout "30";' \
  'Acquire::https::Timeout "30";' |
  sudo tee /etc/apt/apt.conf.d/99-lingo-ci >/dev/null

if compgen -G "$deb_cache/*.deb" >/dev/null; then
  echo "Reusing $(find "$deb_cache" -name '*.deb' | wc -l) cached .deb files"
  sudo cp "$deb_cache"/*.deb /var/cache/apt/archives/
fi

use_main_mirror() {
  sudo sed -i 's#http://azure.archive.ubuntu.com/ubuntu#http://archive.ubuntu.com/ubuntu#g' \
    /etc/apt/sources.list.d/*.sources /etc/apt/sources.list 2>/dev/null || true
}

recover_apt() {
  # A killed attempt can leave apt/dpkg holding their locks or half-configured.
  sudo pkill -TERM -x apt-get 2>/dev/null || true
  sudo pkill -TERM -x dpkg 2>/dev/null || true
  sleep 3
  sudo rm -f /var/lib/dpkg/lock /var/lib/dpkg/lock-frontend /var/cache/apt/archives/lock /var/lib/apt/lists/lock
  sudo dpkg --configure -a || true
}

for attempt in 1 2 3; do
  echo "::group::System packages for $browser (attempt $attempt, max ${attempt_seconds}s)"
  status=0
  sudo env "PATH=$PATH" timeout --kill-after=20s "${attempt_seconds}s" \
    "$playwright" install-deps "$browser" || status=$?
  echo "::endgroup::"
  if [ "$status" -eq 0 ]; then
    mkdir -p "$deb_cache"
    find /var/cache/apt/archives -maxdepth 1 -name '*.deb' -exec cp -u {} "$deb_cache"/ \; || true
    exit 0
  fi
  if [ "$status" -eq 124 ] || [ "$status" -eq 137 ]; then
    echo "::warning::apt download for $browser took longer than ${attempt_seconds}s (attempt $attempt); retrying on archive.ubuntu.com"
  else
    echo "::warning::apt install for $browser failed with exit $status (attempt $attempt); retrying on archive.ubuntu.com"
  fi
  recover_apt
  use_main_mirror
  sleep 5
done

echo "::error::Could not install the system packages for $browser after 3 attempts (slow or broken Ubuntu mirror). Re-run the failed job."
exit 1
