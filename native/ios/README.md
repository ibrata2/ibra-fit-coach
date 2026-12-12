# IBRA FIT COACH · iPhone

This folder builds a native iPhone app (iOS 16 or later, device architecture arm64) with a WKWebView hosting the complete, offline application from its app bundle. The bundled model and WebAssembly runtime load at the app’s local scheme; no remote API is required. The iPhone Files/Photos picker is system-owned. The app keeps images and analysis session-only, makes no copy into application files, does not upload them, and never deletes the user's Photos library originals. The course and completion state are separate from the photos. A privacy cover hides the view from iOS app-switcher previews when inactive.

## Build an unsigned iPhone IPA

From the repository root on a Mac with Xcode:

```sh
node scripts/stage-frontend.mjs "${TMPDIR:-/tmp}/ibra-fit-web"
bash native/ios/scripts/build-ipa.sh "${TMPDIR:-/tmp}/ibra-fit-web" ./ios-dist unsigned
```

The GitHub Actions job **iPhone IPA (unsigned)** does the same and returns an IPA plus its SHA-256. The app inside is an iPhone device build, not a simulator build, but **an unsigned IPA cannot be installed on a normal iPhone**.

## Sign and install

For your own registered iPhone, sign with the owner’s Apple Developer team, matching app ID `com.ibraprogram.fitcoach`, a valid provisioning profile, and signing identity already installed in Xcode’s keychain. Apple’s supported workflows: [distribute to your registered devices](https://developer.apple.com/documentation/xcode/distributing-apps-to-your-development-devices) or [distribute an app for beta testing and releases](https://developer.apple.com/documentation/xcode/distributing-your-app-for-beta-testing-and-releases).

If using the script, generate an appropriate local Xcode ExportOptions.plist, set `FITCOACH_APPLE_TEAM_ID`, `FITCOACH_IOS_PROFILE` (installed profile name or UUID), and `FITCOACH_EXPORT_OPTIONS` (path to the plist). Run the same command with `signed` in place of `unsigned`. For a development certificate, set `FITCOACH_CODE_SIGN_IDENTITY` to the identity in use. If the chosen distribution export intentionally omits an embedded profile, set `FITCOACH_EXPECTS_EMBEDDED_PROFILE=0`. Do not put Apple credentials, provisioning profiles, private signing identities, or signed device-testing archives in the public repository or its public Actions artifacts. The signed build is deliberately not enabled in the public workflow.

## Simulator smoke check

The workflow’s manual `simulator_smoke` switch builds a separate debug simulator app. It checks the native WebKit shell, one planner module, packaged WebAssembly content type and validation, and local model execution on a blank Canvas. It generates no customer image or personal data. A passing simulator smoke test does not verify camera/Photos picker or performance on physical iPhones; test those on a registered device.
