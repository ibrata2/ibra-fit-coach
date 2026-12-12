# IBRA FIT COACH for Windows

**Target:** Windows 10/11 x64. The build script can optionally produce ARM64. The exe contains the UI, local pose model, and both WebAssembly engines. It does not use a browser tab or request an online website. It needs the Microsoft Edge WebView2 Evergreen runtime already present on Windows 11 and most up-to-date Windows 10 installations. If missing, the app reports this before opening; obtain the runtime from [Microsoft](https://developer.microsoft.com/microsoft-edge/webview2/). The exe is not Authenticode-signed.

The Win32 shell uses a virtual HTTPS origin intercepted by WebView2, with no local HTTP listener. The host denies remote navigation/popups, disallows uploads and cross-origin requests, denies host-object/browser permissions, and packages no service worker. The session image flow is identical to the app on the other platforms; no native photo library adapter copies images to disk. The WebView runtime keeps non-photo app preferences in the current user's Local AppData profile.

## Reproducible build

Install Go 1.27.5+ and Python 3.9+. From a shell on Linux/macOS (or WSL on Windows), supplying the complete static release frontend directory:

```sh
./build.sh /path/to/frontend ./out/IBRA-FIT-COACH-Windows-x64.exe amd64
go test -v .
```

Use `GO_BIN=/path/to/go` if the Go binary is not in your PATH. Static frontend must include all pinned MediaPipe model/runtime files; the build fails rather than producing a download-dependent exe. A Microsoft runtime is needed to launch the EXE on the target; architecture, executable format, contents and asset-policy tests can be verified on the build host without it.

## Tested

- Cross-compiled the Windows x64 GUI binary and verified its PE architecture.
- Verified bundled app, model and WebAssembly MIME/bytes and image-origin restrictions in host policy unit tests.
- Native Windows launch and physical Windows installation were not tested on the Linux build host.
