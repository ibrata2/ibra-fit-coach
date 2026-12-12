#!/usr/bin/env bash
# Native iPhone build. No external dependency downloads or upload steps.
set -euo pipefail

base="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"
frontend="${1:-"$base/../.."}"
output="${2:-"$PWD/ios-dist"}"
mode="${3:-unsigned}"

if [[ "$(uname -s)" != Darwin ]] || ! command -v xcodebuild >/dev/null; then
  echo 'iOS build requires macOS and Xcode; Linux cannot build a native iPhone IPA.' >&2
  exit 2
fi
[[ "$mode" == unsigned || "$mode" == signed || "$mode" == simulator ]] || { echo 'Build mode: unsigned, signed, or simulator.' >&2; exit 2; }
mkdir -p "$output"
output="$(cd "$output" && pwd -P)"
scratch="$(mktemp -d "${TMPDIR:-/tmp}/ibra-fit-ipa.XXXXXXXX")"
trap 'rm -rf "$scratch"' EXIT
mkdir -p "$scratch/project"
ditto "$base/App" "$scratch/project/App"
ditto "$base/IBRAFitCoach.xcodeproj" "$scratch/project/IBRAFitCoach.xcodeproj"
python3 "$base/scripts/stage-web.py" "$frontend" "$scratch/project/Web" "$scratch/project/App/Assets.xcassets/AppIcon.appiconset/AppIcon.png"

opts=(-project "$scratch/project/IBRAFitCoach.xcodeproj" -scheme IBRAFitCoach -derivedDataPath "$scratch/derived")
if [[ "$mode" == simulator ]]; then
  xcodebuild "${opts[@]}" -configuration Debug -destination 'generic/platform=iOS Simulator' CODE_SIGNING_ALLOWED=NO build
  app="$scratch/derived/Build/Products/Debug-iphonesimulator/IBRAFitCoach.app"
  test -s "$app/IBRAFitCoach" && test -s "$app/Web/index.html"
  ditto "$app" "$output/IBRAFitCoach.app"
  echo "Built iOS Simulator app: $output/IBRAFitCoach.app"
  exit
fi
if [[ "$mode" == unsigned ]]; then
  xcodebuild "${opts[@]}" -configuration Release -destination 'generic/platform=iOS' CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO build
  app="$scratch/derived/Build/Products/Release-iphoneos/IBRAFitCoach.app"
  test -s "$app/IBRAFitCoach" && test -s "$app/Web/index.html" && test -s "$app/Web/app.mjs"
  test ! -e "$app/embedded.mobileprovision"
  xcrun vtool -show-build "$app/IBRAFitCoach" | tee "$scratch/platform.log"
  grep -Eq 'platform[[:space:]]+IOS([[:space:]]|$)' "$scratch/platform.log"
  mkdir -p "$scratch/Payload"
  ditto "$app" "$scratch/Payload/IBRAFitCoach.app"
  file="$output/IBRA-FIT-COACH-iOS-UNSIGNED.ipa"
  ditto -c -k --norsrc --keepParent "$scratch/Payload" "$file"
else
  # This branch runs only on a trusted private Mac or a private CI runner.
  # Install the owner's signing identity and matching profile before this.
  : "${FITCOACH_APPLE_TEAM_ID:?Required Apple Developer team ID}"
  : "${FITCOACH_IOS_PROFILE:?Required name or UUID of installed provisioning profile}"
  : "${FITCOACH_EXPORT_OPTIONS:?Path to a local ExportOptions.plist matching your distribution method}"
  test -f "$FITCOACH_EXPORT_OPTIONS"
  plutil -lint "$FITCOACH_EXPORT_OPTIONS"
  xcodebuild "${opts[@]}" -configuration Release -destination 'generic/platform=iOS' \
    -archivePath "$scratch/IBRAFitCoach.xcarchive" \
    CODE_SIGN_STYLE=Manual DEVELOPMENT_TEAM="$FITCOACH_APPLE_TEAM_ID" \
    "CODE_SIGN_IDENTITY=${FITCOACH_CODE_SIGN_IDENTITY:-Apple Distribution}" \
    PROVISIONING_PROFILE_SPECIFIER="$FITCOACH_IOS_PROFILE" archive
  xcodebuild -exportArchive -archivePath "$scratch/IBRAFitCoach.xcarchive" \
    -exportPath "$scratch/export" -exportOptionsPlist "$FITCOACH_EXPORT_OPTIONS"
  pkgs=("$scratch/export/"*.ipa)
  [[ "${#pkgs[@]}" == 1 && -s "${pkgs[0]}" ]]
  file="$output/IBRA-FIT-COACH-iOS-SIGNED.ipa"
  cp "${pkgs[0]}" "$file"
  if [[ "${FITCOACH_EXPECTS_EMBEDDED_PROFILE:-1}" == 1 ]]; then
    unzip -Z1 "$file" | grep 'embedded.mobileprovision$' >/dev/null
  fi
fi
unzip -tq "$file"
unzip -Z1 "$file" > "$scratch/ipa-files.txt"
grep -x 'Payload/IBRAFitCoach.app/IBRAFitCoach' "$scratch/ipa-files.txt" >/dev/null
grep -x 'Payload/IBRAFitCoach.app/Web/index.html' "$scratch/ipa-files.txt" >/dev/null
grep -x 'Payload/IBRAFitCoach.app/PrivacyInfo.xcprivacy' "$scratch/ipa-files.txt" >/dev/null
(cd "$output" && shasum -a 256 "$(basename "$file")" | tee "$(basename "$file").sha256")
echo "Built $mode app: $file"
