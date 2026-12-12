package com.ibraprogram.fitcoach;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.PermissionRequest;
import android.webkit.ServiceWorkerClient;
import android.webkit.ServiceWorkerController;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;

/** Android shell: HTTPS-shaped packaged assets and one local-only transient file chooser. */
public final class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final String ASSET_PREFIX = "/assets/app/";
    private static final String HOME = "https://" + HOST + ASSET_PREFIX + "index.html";
    private static final int PICK_IMAGE = 499;
    private int darkBackground;
    private WebView webView;
    private ValueCallback<Uri[]> pendingImage;
    private boolean pickerOpen;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        darkBackground = Color.rgb(16, 16, 20);
        // No app snapshots (including recents), screen recordings or screenshots of body images.
        getWindow().setFlags(WindowManager.LayoutParams.FLAG_SECURE, WindowManager.LayoutParams.FLAG_SECURE);
        webView = new WebView(this);
        webView.setBackgroundColor(darkBackground);
        WebView.setWebContentsDebuggingEnabled(false);
        final FrameLayout frame = new FrameLayout(this);
        frame.setBackgroundColor(darkBackground);
        frame.addView(webView, new FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        if (Build.VERSION.SDK_INT >= 35) {
            frame.setOnApplyWindowInsetsListener((view, insets) -> {
                final Insets safe = insets.getInsets(WindowInsets.Type.systemBars()
                    | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                view.setPadding(safe.left, safe.top, safe.right, safe.bottom);
                return insets;
            });
        }
        setContentView(frame);

        final WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true); // Plan and completion only. Photos stay in renderer memory.
        settings.setAllowFileAccess(false);
        // The chooser passes one user-selected content URI to the input. All content navigation is blocked.
        settings.setAllowContentAccess(true);
        settings.setAllowFileAccessFromFileURLs(false);
        settings.setAllowUniversalAccessFromFileURLs(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setGeolocationEnabled(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setSupportMultipleWindows(false);
        settings.setCacheMode(WebSettings.LOAD_NO_CACHE);
        settings.setMediaPlaybackRequiresUserGesture(true);
        CookieManager.getInstance().setAcceptCookie(false);
        CookieManager.getInstance().setAcceptThirdPartyCookies(webView, false);

        final ServiceWorkerController workers = ServiceWorkerController.getInstance();
        workers.getServiceWorkerWebSettings().setAllowContentAccess(false);
        workers.getServiceWorkerWebSettings().setAllowFileAccess(false);
        workers.getServiceWorkerWebSettings().setCacheMode(WebSettings.LOAD_NO_CACHE);
        workers.setServiceWorkerClient(new ServiceWorkerClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebResourceRequest request) {
                return serve(request);
            }
        });
        webView.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return serve(request);
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return !isHome(request.getUrl());
            }
        });
        webView.setWebChromeClient(new WebChromeClient() {
            @Override public void onPermissionRequest(PermissionRequest request) { request.deny(); }
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                                                        FileChooserParams params) {
                if (pickerOpen || !isHome(Uri.parse(view.getUrl() == null ? "" : view.getUrl()))
                    || params.getMode() != FileChooserParams.MODE_OPEN) {
                    callback.onReceiveValue(null);
                    return true;
                }
                pendingImage = callback;
                pickerOpen = true;
                final Intent pick = new Intent(Intent.ACTION_OPEN_DOCUMENT)
                    .addCategory(Intent.CATEGORY_OPENABLE)
                    .setType("image/*")
                    .putExtra(Intent.EXTRA_LOCAL_ONLY, true)
                    .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, false)
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                try {
                    startActivityForResult(pick, PICK_IMAGE);
                } catch (ActivityNotFoundException noLocalPicker) {
                    finishPicker(null);
                    Toast.makeText(MainActivity.this, "ما توفر منتقي صور محلي بهالجهاز.", Toast.LENGTH_LONG).show();
                }
                return true;
            }
        });
        webView.loadUrl(HOME);
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request != PICK_IMAGE) return;
        Uri image = (result == RESULT_OK && data != null) ? data.getData() : null;
        if (image != null) {
            try {
                final String mime = getContentResolver().getType(image);
                if (!"content".equals(image.getScheme())
                    || (mime != null && !mime.toLowerCase(Locale.ROOT).startsWith("image/"))) image = null;
            } catch (RuntimeException ignored) { image = null; }
        }
        // No copying, no save, no persistable URI permission.
        finishPicker(image == null ? null : new Uri[] { image });
    }

    @Override public void onBackPressed() { finish(); }

    @Override protected void onDestroy() {
        finishPicker(null);
        if (webView != null) {
            webView.stopLoading();
            if (webView.getParent() instanceof FrameLayout) {
                ((FrameLayout) webView.getParent()).removeView(webView);
            }
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    private void finishPicker(Uri[] result) {
        ValueCallback<Uri[]> callback = pendingImage;
        pendingImage = null;
        pickerOpen = false;
        if (callback != null) callback.onReceiveValue(result);
    }

    private static boolean local(Uri uri) {
        return "https".equals(uri.getScheme()) && HOST.equals(uri.getHost()) && uri.getPort() == -1
            && uri.getUserInfo() == null;
    }

    private static boolean isHome(Uri uri) {
        return local(uri) && (ASSET_PREFIX + "index.html").equals(uri.getPath());
    }

    private WebResourceResponse serve(WebResourceRequest request) {
        final Uri uri = request.getUrl();
        if (!"GET".equals(request.getMethod()) || !local(uri)) return rejected(403, "Forbidden");
        final String path = uri.getPath();
        if (path == null || !path.startsWith(ASSET_PREFIX)) return rejected(403, "Forbidden");
        final String asset = path.substring(ASSET_PREFIX.length());
        if (asset.isEmpty() || !asset.matches("[A-Za-z0-9_@./-]+")) return rejected(404, "Not Found");
        for (String segment : asset.split("/", -1)) {
            if (segment.isEmpty() || ".".equals(segment) || "..".equals(segment)) return rejected(403, "Forbidden");
        }
        final String type = mime(asset);
        final String encoding = type.startsWith("text/") || type.contains("json") || type.contains("javascript")
            ? "utf-8" : null;
        final Map<String, String> headers = new LinkedHashMap<>();
        headers.put("Cache-Control", "no-store");
        headers.put("X-Content-Type-Options", "nosniff");
        headers.put("Referrer-Policy", "no-referrer");
        try {
            return new WebResourceResponse(type, encoding, 200, "OK", headers,
                getAssets().open("app/" + asset));
        } catch (IOException error) { return rejected(404, "Not Found"); }
    }

    private static WebResourceResponse rejected(int code, String message) {
        return new WebResourceResponse("text/plain", "utf-8", code, message,
            null, new ByteArrayInputStream(message.getBytes(StandardCharsets.UTF_8)));
    }

    private static String mime(String path) {
        if (path.endsWith(".html")) return "text/html";
        if (path.endsWith(".css")) return "text/css";
        if (path.endsWith(".js") || path.endsWith(".mjs")) return "application/javascript";
        if (path.endsWith(".json") || path.endsWith(".map")) return "application/json";
        if (path.endsWith(".webmanifest")) return "application/manifest+json";
        if (path.endsWith(".wasm")) return "application/wasm";
        if (path.endsWith(".svg")) return "image/svg+xml";
        if (path.endsWith(".png")) return "image/png";
        if (path.endsWith(".jpg") || path.endsWith(".jpeg")) return "image/jpeg";
        if (path.endsWith(".webp")) return "image/webp";
        if (path.endsWith(".woff2")) return "font/woff2";
        if (path.endsWith(".txt")) return "text/plain";
        return "application/octet-stream";
    }
}
