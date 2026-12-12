#!/usr/bin/env bash
set -euo pipefail
project="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
if [[ $# -lt 1 || $# -gt 3 ]]; then
  echo "Usage: $0 <front-end directory> [output.exe] [amd64|arm64]" >&2
  exit 64
fi
front="$(cd "$1" && pwd)"
out="$(python3 -c 'from pathlib import Path; import sys; print(Path(sys.argv[1]).resolve())' "${2:-$project/out/IBRA-FIT-COACH-Windows-x64.exe}")"
arch="${3:-amd64}"
version="${PACKAGE_VERSION:-0.2.0}"
case "$arch" in amd64|arm64) ;; *) exit 64 ;; esac
cd "$project"
export GOFLAGS="${GOFLAGS:-} -buildvcs=false"
go="${GO_BIN:-go}"
if ! "$go" version | grep -q 'go version go'; then
  echo "Set GO_BIN to an official Go toolchain (Go 1.27.5+)." >&2
  exit 1
fi
mkdir -p "$(dirname "$out")"
python3 pack.py "$front" "$project/payload.zip"
GOOS= GOARCH= "$go" run github.com/tc-hib/go-winres@v0.3.3 simply --arch "$arch" --icon "$front/assets/app-icon.png" --manifest gui --product-version "$version" --file-version "$version" --product-name 'IBRA FIT COACH' --file-description 'IBRA FIT COACH Offline Fitness and Nutrition' --original-filename "$(basename "$out")"
GOOS=windows GOARCH="$arch" CGO_ENABLED=0 "$go" build -trimpath -ldflags '-s -w -H=windowsgui' -o "$out" .
python3 -c 'import hashlib,sys; from pathlib import Path; p=Path(sys.argv[1]); print(f"{hashlib.sha256(p.read_bytes()).hexdigest()}  {p}")' "$out"
