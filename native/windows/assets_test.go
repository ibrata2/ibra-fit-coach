package main

import (
	"strings"
	"testing"
)

func TestAssetsAndWASM(t *testing.T) {
	for _, f := range []string{"/", "/app.mjs", "/pose.mjs", "/assets/app-icon.png", "/vendor/mediapipe/pose_landmarker_lite.task", "/vendor/mediapipe/wasm/vision_wasm_internal.wasm"} {
		got := getAsset(assetOrigin+f, "GET")
		if got.status != 200 || len(got.body) == 0 {
			t.Fatalf("%s: %d", f, got.status)
		}
	}
	got := getAsset(assetOrigin+"/vendor/mediapipe/wasm/vision_wasm_internal.wasm", "GET")
	if got.mime != "application/wasm" || string(got.body[:4]) != "\x00asm" {
		t.Fatal("invalid packaged WASM")
	}
	if getAsset(assetOrigin+"/sw.js", "GET").status != 404 {
		t.Fatal("native package must not register service worker")
	}
	if getAsset(assetOrigin+"/", "HEAD").body != nil {
		t.Fatal("HEAD must not return content")
	}
}
func TestNoUploadOrRemoteAssets(t *testing.T) {
	for _, url := range []string{"https://example.com/img.jpg", "http://" + assetHost, "https://" + assetHost + ".example.org", "https://" + assetHost + "@example.org", "file:///C:/Users/photos/private.jpg", "https://127.0.0.1"} {
		if a := getAsset(url, "GET"); a.status != 403 || a.body != nil {
			t.Fatalf("accepted forbidden %q", url)
		}
	}
	for _, method := range []string{"POST", "PUT", "DELETE", "OPTIONS"} {
		if a := getAsset(assetOrigin+"/", method); a.status != 405 || a.body != nil {
			t.Fatalf("accepted unexpected %s", method)
		}
	}
	if getAsset(assetOrigin+"/%2e%2e/private.html", "GET").status != 404 {
		t.Fatal("traversal allowed")
	}
	if !strings.Contains(contentPolicy, "form-action 'none'") || !strings.Contains(contentPolicy, "connect-src 'self'") {
		t.Fatal("privacy headers missing")
	}
}
