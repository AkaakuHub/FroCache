#!/usr/bin/env bash
set -euo pipefail

app=${1:?Pass the path to the compiled iOS app.}
ipa=${2:?Pass the output IPA path.}
test -f "$app/Info.plist"
staging=$(mktemp -d "${TMPDIR:-/tmp}/frocache-ipa.XXXXXXXX")
trap 'rm -rf "$staging"' EXIT
mkdir -p "$staging/Payload" "$(dirname "$ipa")"
ditto "$app" "$staging/Payload/$(basename "$app")"
ditto -c -k --keepParent "$staging/Payload" "$ipa"
