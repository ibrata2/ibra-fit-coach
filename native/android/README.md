# Android APK

The installed Android application uses a native Activity and Android System WebView for the bundled interface and local model; it has no web-server dependency. No Android permission, including INTERNET or shared-storage permissions, is declared. The system document picker reads only the single image selected by the user. The app does not create a persistent URI grant, copy the source photo, retain it in backup or allow recent-app snapshots. Required: Android 8+ and an up-to-date Android System WebView.

From Linux, with Bash, Java 21, Python 3, ZIP and curl:

```bash
node scripts/stage-frontend.mjs build/frontend
bash native/android/tools/setup-linux.sh
bash native/android/build.sh build/frontend
```

The default output is `native/android/out/IBRA-FIT-COACH-Android.apk`. Pass a second argument to select another filename. The build validates ZIP integrity, alignment, APK v2/v3 signatures, the launcher and the absence of permissions. The app uses application ID `com.ibraprogram.fitcoach`. Vendored inference assets under `vendor/` are bundled as APK assets, not downloaded when a customer opens the app.

## Signing

Without overrides, the Linux build uses a generated, private test-distribution key. Its APK may be installed as a test/sideload build; it is not an official Google Play release. Back up an owner-managed release key securely before publishing or committing to an upgrade path. Production signing is supported with `FIT_ANDROID_KEYSTORE`, `FIT_ANDROID_PASSFILE`, and `FIT_ANDROID_KEY_ALIAS`. Never commit the private key, password file, SDK cache or build artifacts.

An actual Android phone or hardware-accelerated Android emulator is still needed for installation/UI verification. Do not hide sandbox or toolchain limitations by calling checks on the shared HTML a native install test.
