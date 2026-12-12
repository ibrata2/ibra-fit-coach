#!/usr/bin/env bash
# Official SDK files pinned to the checksums in Google's Repository XML.
set -euo pipefail
base="$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)"
sdk="${FIT_ANDROID_TOOLING:-$base/tooling}"
mkdir -p "$sdk"
cd "$sdk"
fetch() {
  local url="$1" file="$2" expected="$3" hash="$4"
  if ! printf '%s  %s\n' "$expected" "$file" | "$hash" -c --status 2>/dev/null; then
    rm -f -- "$file.part"
    curl --proto '=https' --fail --location --retry 2 --max-time 150 "$url" -o "$file.part"
    printf '%s  %s\n' "$expected" "$file.part" | "$hash" -c
    mv -f -- "$file.part" "$file"
  fi
}
fetch https://dl.google.com/android/repository/build-tools_r35_linux.zip build-tools_r35_linux.zip 2cfaa0bbb2336e9ec18ed3ecea84fa2e2af607bc sha1sum
fetch https://dl.google.com/android/repository/platform-35_r02.zip platform-35_r02.zip 0bb560a90a7a2cbd0dd8348224d518b638fe7949 sha1sum
fetch https://repo.maven.apache.org/maven2/org/eclipse/jdt/ecj/3.39.0/ecj-3.39.0.jar ecj-3.39.0.jar 01f5a92ac19bb2b3bf85e295a68f2c73c264369109158b566ce9b490af982948 sha256sum
unzip -qn build-tools_r35_linux.zip -d build-tools
unzip -qn platform-35_r02.zip -d platform
