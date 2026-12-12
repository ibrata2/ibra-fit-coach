#!/usr/bin/env bash
set -euo pipefail
usage() { echo "Usage: $0 FRONTEND_DIR [APK_OUTPUT]" >&2; exit 2; }
[[ $# -ge 1 && $# -le 2 ]] || usage
base="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
front="$(CDPATH= cd -- "$1" && pwd)"
out="${2:-$base/out/IBRA-FIT-COACH-Android.apk}"
mkdir -p -- "$(dirname -- "$out")"
out="$(CDPATH= cd -- "$(dirname -- "$out")" && pwd)/$(basename -- "$out")"
sdk="${FIT_ANDROID_TOOLING:-$base/tooling}"
bt="${ANDROID_BUILD_TOOLS:-$sdk/build-tools/android-15}"
jar="${ANDROID_PLATFORM_JAR:-$sdk/platform/android-35/android.jar}"
ecj="${ANDROID_ECJ_JAR:-$sdk/ecj-3.39.0.jar}"
for tool in aapt2 zipalign d8 apksigner; do
  [[ -x "$bt/$tool" ]] || { echo "Missing $bt/$tool. Run tools/setup-linux.sh or point ANDROID_BUILD_TOOLS to Android SDK 35 build-tools." >&2; exit 1; }
done
[[ -f "$jar" ]] || { echo "Missing $jar" >&2; exit 1; }
[[ -f "$front/index.html" && -f "$front/assets/icon-192.png" ]] || { echo "Incomplete frontend: $front" >&2; exit 1; }
if [[ "${FIT_REQUIRE_POSE:-1}" == 1 ]]; then
  [[ -s "$front/pose.mjs" && -s "$front/vendor/mediapipe/SHA256SUMS" ]] || { echo "Missing packaged MediaPipe assets. Run scripts/stage-frontend.mjs before building." >&2; exit 1; }
  ( cd "$front/vendor/mediapipe" && sha256sum -c SHA256SUMS )
fi
work="$(mktemp -d "$base/work.XXXXXXXX")"
trap 'rm -rf -- "$work"' EXIT
mkdir -p "$work/assets/app" "$work/classes" "$work/dex" "$work/res/drawable-nodpi"
cp -R "$base/res/values" "$work/res/"
cp "$front/assets/icon-192.png" "$work/res/drawable-nodpi/app_icon.png"
python3 - "$front" "$work/assets/app" <<'PY'
from pathlib import Path
from shutil import copy2
import sys
src,dst=map(Path,sys.argv[1:])
root_suffixes={'.html','.css','.js','.mjs','.json','.webmanifest'}
for source in src.iterdir():
    if source.is_file() and not source.is_symlink() and source.suffix in root_suffixes and not source.name.startswith('.'):
        copy2(source,dst/source.name)
allowed={'.png','.jpg','.jpeg','.webp','.svg','.woff2','.ttf','.wasm','.data','.bin','.task','.tflite','.js','.mjs','.css','.json','.map','.txt','.md'}
for folder in ('assets','vendor'):
    if (src/folder).is_symlink():
        raise SystemExit(f'Refusing symlink input: {folder}')
    if not (src/folder).is_dir():
        continue
    for source in (src/folder).rglob('*'):
        if source.is_file() and not source.is_symlink() and (source.suffix.lower() in allowed or source.name in {'LICENSE','NOTICE','SHA256SUMS'}):
            target=dst/source.relative_to(src)
            target.parent.mkdir(parents=True,exist_ok=True)
            copy2(source,target)
# Avoid misleading browser-install prompt in an already installed native package.
index=dst/'index.html'
page=index.read_text(encoding='utf-8')
if '</head>' not in page:
    raise SystemExit('Expected HTML head')
index.write_text(page.replace('</head>', '<link rel="stylesheet" href="./native-ui.css">\n</head>', 1),encoding='utf-8')
(dst/'native-ui.css').write_text('#install,#install-dialog{display:none!important}\n',encoding='utf-8')
app=dst/'app.mjs'
if app.exists():
    content=app.read_text(encoding='utf-8')
    # Native assets already work offline, and Java interception returns no-store.
    content=content.replace("if ('serviceWorker' in navigator && window.isSecureContext)", "if (false && 'serviceWorker' in navigator && window.isSecureContext)")
    app.write_text(content,encoding='utf-8')
PY
"$bt/aapt2" compile --dir "$work/res" -o "$work/compiled.zip"
"$bt/aapt2" link -I "$jar" --manifest "$base/AndroidManifest.xml" -A "$work/assets" \
    --version-code "${FIT_ANDROID_VERSION_CODE:-2}" --version-name "${FIT_ANDROID_VERSION_NAME:-0.2.0}" \
    --min-sdk-version 26 --target-sdk-version 35 "$work/compiled.zip" -o "$work/unsigned-res.apk"
src="$base/src/com/ibraprogram/fitcoach/MainActivity.java"
if command -v javac >/dev/null 2>&1; then
    javac --release 8 -classpath "$jar" -d "$work/classes" "$src"
else
    [[ -f "$ecj" ]] || { echo "Missing javac and $ecj" >&2; exit 1; }
    java -jar "$ecj" -nowarn -proc:none -8 -classpath "$jar" -d "$work/classes" "$src"
fi
( cd "$work/classes" && jar_cmd="$(command -v jar || true)"; if [[ -n "$jar_cmd" ]]; then "$jar_cmd" cf "$work/classes.jar" .; else zip -q -r "$work/classes.jar" .; fi )
"$bt/d8" --release --min-api 26 --lib "$jar" --output "$work/dex" "$work/classes.jar"
( cd "$work/dex" && zip -q -0 "$work/unsigned-res.apk" ./*.dex )
"$bt/zipalign" -p -f 4 "$work/unsigned-res.apk" "$work/aligned.apk"

# Separate production-signing override. Never publish password, key or this directory.
signing="$base/signing"
mkdir -p -m 700 "$signing"
keystore="${FIT_ANDROID_KEYSTORE:-$signing/fit-coach-test.jks}"
passfile="${FIT_ANDROID_PASSFILE:-$signing/fit-coach-test.pass}"
alias="${FIT_ANDROID_KEY_ALIAS:-ibra-fit-coach-test}"
if [[ -z "${FIT_ANDROID_KEYSTORE:-}" && ! -s "$keystore" ]]; then
  (umask 077; python3 -c 'import secrets; print(secrets.token_urlsafe(30))' > "$passfile")
  keytool -genkeypair -keystore "$keystore" -storetype PKCS12 -storepass:file "$passfile" \
    -keyalg RSA -keysize 3072 -validity 3650 -alias "$alias" \
    -dname 'CN=IBRA FIT COACH Test Distribution,O=IBRA Program' >/dev/null
fi
[[ -s "$keystore" && -s "$passfile" ]] || { echo "Missing Android key or password file" >&2; exit 1; }
"$bt/apksigner" sign --ks "$keystore" --ks-key-alias "$alias" --ks-pass "file:$passfile" \
    --v1-signing-enabled false --v2-signing-enabled true --v3-signing-enabled true \
    --v4-signing-enabled false --out "$work/signed.apk" "$work/aligned.apk"
"$bt/zipalign" -c -p 4 "$work/signed.apk"
"$bt/apksigner" verify --min-sdk-version 26 --verbose --print-certs "$work/signed.apk"
"$bt/aapt2" dump badging "$work/signed.apk" | grep -E '^(package|minSdkVersion|targetSdkVersion|application-label:|launchable-activity:)'
if "$bt/aapt2" dump permissions "$work/signed.apk" | grep -qE '^uses-permission'; then
  echo "Unexpected Android permissions" >&2; exit 1
fi
unzip -tq "$work/signed.apk"
mv -f -- "$work/signed.apk" "$out"
sha256sum "$out"
