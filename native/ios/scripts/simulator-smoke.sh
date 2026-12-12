#!/usr/bin/env bash
# Tests the same WKWebView/local WASM pipeline on an iPhone simulator.
set -euo pipefail
if [[ "$#" -ne 1 ]]; then
  echo "usage: $0 path/to/IBRAFitCoach.app" >&2
  exit 2
fi
bundle='com.ibraprogram.fitcoach'
device="$(xcrun simctl list devices available -j | python3 -c '
import json, sys
all_devices = json.load(sys.stdin)["devices"]
for runtime, items in sorted(all_devices.items(), reverse=True):
    if not runtime.startswith("com.apple.CoreSimulator.SimRuntime.iOS"):
        continue
    for d in items:
        if d.get("isAvailable") and d["name"].startswith("iPhone"):
            print(d["udid"])
            raise SystemExit
raise SystemExit("No available iPhone simulator")
')"
xcrun simctl boot "$device" || [[ "$(xcrun simctl list devices booted | grep "$device")" == *' (Booted)'* ]]
xcrun simctl bootstatus "$device" -b
xcrun simctl install "$device" "$1"
container="$(xcrun simctl get_app_container "$device" "$bundle" data)"
result="$container/Library/Caches/fitcoach-smoke.txt"
rm -f "$result"
xcrun simctl launch "$device" "$bundle" --fitcoach-smoke
for ((i=0; i<60; i++)); do
  [[ ! -s "$result" ]] || break
  sleep 2
done
if [[ -s "$result" ]]; then
  cat "$result"
  echo
  grep -q '^PASS: ' "$result"
else
  echo "No simulator smoke result received; check the simulator and renderer logs." >&2
  exit 1
fi
