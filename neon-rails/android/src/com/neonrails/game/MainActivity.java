package com.neonrails.game;

import android.app.Activity;
import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;
import android.content.ContentValues;
import android.content.Intent;
import android.provider.MediaStore;
import android.widget.Toast;
import java.io.FileOutputStream;
import android.util.Base64;
import java.io.OutputStream;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.ConsoleMessage;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.widget.TextView;
import android.content.pm.PackageInfo;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.window.OnBackInvokedDispatcher;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.HashMap;

/**
 * Hosts the Neon Rails game. The game is bundled in assets/www and served from a
 * virtual https origin so storage, audio and WebGL behave like a normal secure web page,
 * while everything stays offline.
 */
public class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final String START = "https://" + HOST + "/index.html";
    // survives activity re-creation so a crashing GPU can never cause an endless restart loop
    private static int renderCrashes = 0;
    private static final StringBuilder recentErrors = new StringBuilder();
    private WebView web;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (Build.VERSION.SDK_INT >= 28) {
            WindowManager.LayoutParams lp = getWindow().getAttributes();
            lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            getWindow().setAttributes(lp);
        }

        createWebView(renderCrashes > 0 ? START + "?safe=1&crash=1" : START);
        hideSystemUi();
        watchInsets();

        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::handleBack);
        }

    }

    private void createWebView(String url) {
        web = new WebView(this);
        // see-through until the page has drawn, so the key art in the window background shows
        // from the first frame instead of a black WebView
        web.setBackgroundColor(Color.TRANSPARENT);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.setVerticalScrollBarEnabled(false);
        web.setHorizontalScrollBarEnabled(false);
        web.setHapticFeedbackEnabled(false);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setCacheMode(WebSettings.LOAD_NO_CACHE);

        web.addJavascriptInterface(new Bridge(), "NeonNative");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (!HOST.equals(uri.getHost())) {
                    // the game is fully offline; refuse anything else
                    return empty(403, "Forbidden");
                }
                String path = uri.getPath();
                if (path == null || path.equals("/") || path.isEmpty()) path = "/index.html";
                if (path.contains("..")) return empty(404, "Not Found");
                try {
                    InputStream in = getAssets().open("www" + path);
                    // songs stream through the media player, which asks for byte ranges
                    if (path.endsWith(".mp3")) return audioResponse(path, in, request.getRequestHeaders());
                    WebResourceResponse r = new WebResourceResponse(mime(path), "utf-8", in);
                    HashMap<String, String> h = new HashMap<>();
                    h.put("Cache-Control", "no-cache");
                    r.setResponseHeaders(h);
                    return r;
                } catch (IOException e) {
                    return empty(404, "Not Found");
                }
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                pushInsets();
                view.postDelayed(() -> { if (web == view) view.setBackgroundColor(Color.BLACK); }, 400);
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return !HOST.equals(request.getUrl().getHost());
            }

            @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                ViewGroup parent = (ViewGroup) view.getParent();
                if (parent != null) parent.removeView(view);
                view.destroy();
                web = null;
                renderCrashes++;
                boolean crashed = Build.VERSION.SDK_INT >= 26 && detail.didCrash();
                if (renderCrashes == 1) {
                    // first failure: come back once with the lightest graphics settings
                    createWebView(START + "?safe=1&crash=1");
                } else {
                    showFatal(crashed ? "The graphics process crashed." : "The game was stopped by the system.");
                }
                return true;
            }
        });

        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onConsoleMessage(ConsoleMessage m) {
                if (m.messageLevel() == ConsoleMessage.MessageLevel.ERROR) {
                    if (recentErrors.length() > 3000) recentErrors.setLength(0);
                    recentErrors.append(m.message()).append(" (").append(m.sourceId()).append(':').append(m.lineNumber()).append(")\n");
                }
                return false;
            }
        });
        setContentView(web);
        web.loadUrl(url);
    }

    private void showFatal(String reason) {
        TextView t = new TextView(this);
        t.setBackgroundColor(Color.rgb(8, 9, 22));
        t.setTextColor(Color.WHITE);
        t.setPadding(48, 160, 48, 48);
        t.setTextSize(15);
        t.setTextIsSelectable(true);
        String wv = "unknown";
        if (Build.VERSION.SDK_INT >= 26) {
            PackageInfo pi = WebView.getCurrentWebViewPackage();
            if (pi != null) wv = pi.packageName + " " + pi.versionName;
        }
        t.setText("Neon Rails couldn't start its graphics on this device.\n\n" + reason
                + "\n\nDevice: " + Build.MANUFACTURER + " " + Build.MODEL + " (Android " + Build.VERSION.RELEASE + ")"
                + "\nWebView: " + wv
                + "\n\nRecent errors:\n" + (recentErrors.length() == 0 ? "none" : recentErrors.toString())
                + "\n\nPlease screenshot this screen and send it to the developer. Closing and reopening the app will try again.");
        // long error logs must stay readable, so the report scrolls
        android.widget.ScrollView sv = new android.widget.ScrollView(this);
        sv.setBackgroundColor(Color.rgb(8, 9, 22));
        sv.setFillViewport(true);
        sv.addView(t);
        setContentView(sv);
        renderCrashes = 0;
    }

    // An asset served with Range support (206 Partial Content), so <audio> can stream, loop and seek.
    private static WebResourceResponse audioResponse(String path, InputStream in, java.util.Map<String, String> req) throws IOException {
        long total = in.available(); // an asset stream reports its full length
        long start = 0, end = total - 1;
        String range = null;
        if (req != null) for (java.util.Map.Entry<String, String> e : req.entrySet()) if ("range".equalsIgnoreCase(e.getKey())) range = e.getValue();
        boolean partial = false;
        if (range != null && range.startsWith("bytes=")) {
            try {
                String[] p = range.substring(6).split(",")[0].trim().split("-", -1);
                if (p[0].isEmpty()) { start = Math.max(0, total - Long.parseLong(p[1])); }
                else { start = Long.parseLong(p[0]); if (p.length > 1 && !p[1].isEmpty()) end = Math.min(end, Long.parseLong(p[1])); }
                partial = true;
            } catch (NumberFormatException ex) { start = 0; end = total - 1; }
        }
        if (start >= total || start > end) {
            HashMap<String, String> h = new HashMap<>();
            h.put("Content-Range", "bytes */" + total);
            return new WebResourceResponse("audio/mpeg", null, 416, "Range Not Satisfiable", h, new ByteArrayInputStream(new byte[0]));
        }
        long skipped = 0;
        while (skipped < start) { long k = in.skip(start - skipped); if (k <= 0) break; skipped += k; }
        final long len = end - start + 1;
        InputStream body = new java.io.FilterInputStream(in) {
            long left = len;
            @Override public int read() throws IOException { if (left <= 0) return -1; int b = super.read(); if (b >= 0) left--; return b; }
            @Override public int read(byte[] b, int off, int n) throws IOException {
                if (left <= 0) return -1;
                int r = super.read(b, off, (int) Math.min(n, left));
                if (r > 0) left -= r;
                return r;
            }
        };
        HashMap<String, String> h = new HashMap<>();
        h.put("Accept-Ranges", "bytes");
        h.put("Content-Length", String.valueOf(len));
        h.put("Cache-Control", "no-cache");
        if (partial) h.put("Content-Range", "bytes " + start + "-" + end + "/" + total);
        return new WebResourceResponse("audio/mpeg", null, partial ? 206 : 200, partial ? "Partial Content" : "OK", h, body);
    }

    private static WebResourceResponse empty(int code, String reason) {
        return new WebResourceResponse("text/plain", "utf-8", code, reason,
                new HashMap<String, String>(), new ByteArrayInputStream(new byte[0]));
    }

    private static String mime(String path) {
        if (path.endsWith(".html")) return "text/html";
        if (path.endsWith(".js")) return "application/javascript";
        if (path.endsWith(".css")) return "text/css";
        if (path.endsWith(".json")) return "application/json";
        if (path.endsWith(".png")) return "image/png";
        if (path.endsWith(".svg")) return "image/svg+xml";
        if (path.endsWith(".woff2")) return "font/woff2";
        // ready for an art pipeline (glTF models, KTX2 textures and the Basis transcoder)
        if (path.endsWith(".glb")) return "model/gltf-binary";
        if (path.endsWith(".gltf")) return "model/gltf+json";
        if (path.endsWith(".ktx2")) return "image/ktx2";
        if (path.endsWith(".wasm")) return "application/wasm";
        if (path.endsWith(".webp")) return "image/webp";
        if (path.endsWith(".jpg")) return "image/jpeg";
        if (path.endsWith(".mp3")) return "audio/mpeg";
        return "application/octet-stream";
    }

    @SuppressWarnings("deprecation")
    private void hideSystemUi() {
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            WindowInsetsController c = getWindow().getInsetsController();
            if (c != null) {
                c.hide(WindowInsets.Type.statusBars() | WindowInsets.Type.navigationBars());
                c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            }
        } else {
            getWindow().getDecorView().setSystemUiVisibility(
                    View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                            | View.SYSTEM_UI_FLAG_FULLSCREEN
                            | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                            | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                            | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                            | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN);
        }
    }

    // Safe areas: WebView only forwards display-cutout insets to env(safe-area-inset-*) from
    // version 136, so older ones would put the score under the camera hole. We measure the
    // cutout (and the system bars when they're showing) here and hand them to the page as CSS
    // variables; the CSS uses whichever is larger.
    private int insetT, insetB, insetL, insetR;

    private void watchInsets() {
        View decor = getWindow().getDecorView();
        decor.setOnApplyWindowInsetsListener((v, insets) -> {
            int t = 0, b = 0, l = 0, r = 0;
            if (Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets i = insets.getInsets(WindowInsets.Type.displayCutout() | WindowInsets.Type.systemBars());
                t = i.top; b = i.bottom; l = i.left; r = i.right;
            } else if (Build.VERSION.SDK_INT >= 28 && insets.getDisplayCutout() != null) {
                android.view.DisplayCutout c = insets.getDisplayCutout();
                t = c.getSafeInsetTop(); b = c.getSafeInsetBottom(); l = c.getSafeInsetLeft(); r = c.getSafeInsetRight();
            }
            if (t != insetT || b != insetB || l != insetL || r != insetR) {
                insetT = t; insetB = b; insetL = l; insetR = r;
                pushInsets();
            }
            return v.onApplyWindowInsets(insets);
        });
        decor.requestApplyInsets();
    }

    private void pushInsets() {
        if (web == null) return;
        float d = getResources().getDisplayMetrics().density;
        String js = "(function(s){s.setProperty('--native-top','" + Math.round(insetT / d) + "px');"
                + "s.setProperty('--native-bottom','" + Math.round(insetB / d) + "px');"
                + "s.setProperty('--native-left','" + Math.round(insetL / d) + "px');"
                + "s.setProperty('--native-right','" + Math.round(insetR / d) + "px');})(document.documentElement.style)";
        web.evaluateJavascript(js, null);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideSystemUi();
    }

    // Back on the home screen asks for a second press within 2s, so a stray edge swipe
    // doesn't close the game.
    private long lastExitBack = 0;

    private void handleBack() {
        if (web == null) { finish(); return; }
        web.evaluateJavascript("(window.onNativeBack ? window.onNativeBack() : 'exit')", value -> {
            if (value == null || value.contains("exit")) {
                long now = android.os.SystemClock.uptimeMillis();
                if (now - lastExitBack < 2000) { finish(); return; }
                lastExitBack = now;
                Toast.makeText(this, "Press back again to quit", Toast.LENGTH_SHORT).show();
            }
        });
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        handleBack();
    }

    private boolean activityPaused;

    @Override
    protected void onPause() {
        activityPaused = true;
        if (web != null) {
            // Let the game save and silence itself first, then pause the WebView. A short fallback
            // covers a renderer that never answers; it does nothing if we've been resumed meanwhile.
            final WebView w = web;
            final boolean[] done = { false };
            final Runnable pauseWeb = () -> {
                if (done[0] || !activityPaused || web != w) return;
                done[0] = true;
                w.onPause();
            };
            w.evaluateJavascript("window.onNativePause && window.onNativePause()", value -> pauseWeb.run());
            w.postDelayed(pauseWeb, 400);
        }
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        activityPaused = false;
        if (web != null) {
            web.onResume();
            web.evaluateJavascript("window.onNativeResume && window.onNativeResume()", null);
        }
        hideSystemUi();
    }

    @Override
    protected void onDestroy() {
        if (web != null) {
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }

    @SuppressWarnings("deprecation")
    private Vibrator vibrator() {
        if (Build.VERSION.SDK_INT >= 31) {
            VibratorManager vm = (VibratorManager) getSystemService(Context.VIBRATOR_MANAGER_SERVICE);
            return vm != null ? vm.getDefaultVibrator() : null;
        }
        return (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
    }

    /** Exposed to JavaScript as window.NeonNative */
    private class Bridge {
        private SharedPreferences prefs() { return getSharedPreferences("neonrails", Context.MODE_PRIVATE); }

        // Synchronous commit: these flags must survive the process being killed a moment later.
        @JavascriptInterface
        public void setFlag(String key, String value) { prefs().edit().putString(key, value).commit(); }

        @JavascriptInterface
        public String getFlag(String key) { return prefs().getString(key, ""); }

        // Background write for saves made mid-run, so a slow disk can't stall a frame.
        @JavascriptInterface
        public void setFlagAsync(String key, String value) { prefs().edit().putString(key, value).apply(); }

        // Share a run card: the JPEG goes to cache/share/run.jpg (overwritten each time) and is
        // handed to the chosen app through ShareProvider with a temporary read grant.
        // Works on every Android version and leaves nothing behind in the gallery.
        @JavascriptInterface
        public boolean shareImage(String base64Jpeg, String text) {
            try {
                byte[] bytes = Base64.decode(base64Jpeg, Base64.DEFAULT);
                try (OutputStream os = new FileOutputStream(ShareProvider.file(MainActivity.this))) { os.write(bytes); }
                Intent send = new Intent(Intent.ACTION_SEND);
                send.setType("image/jpeg");
                send.putExtra(Intent.EXTRA_TEXT, text);
                send.putExtra(Intent.EXTRA_STREAM, ShareProvider.uri());
                send.setClipData(android.content.ClipData.newRawUri("", ShareProvider.uri()));
                send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                final Intent chooser = Intent.createChooser(send, "Share your run");
                chooser.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                runOnUiThread(() -> startActivity(chooser));
                return true;
            } catch (Exception e) { return false; }
        }

        // An explicit "Save to gallery": Pictures/Neon Rails on Android 10+ (no permission needed).
        @JavascriptInterface
        public boolean saveImage(String base64Jpeg) {
            if (Build.VERSION.SDK_INT < 29) return false;
            try {
                byte[] bytes = Base64.decode(base64Jpeg, Base64.DEFAULT);
                ContentValues v = new ContentValues();
                v.put(MediaStore.Images.Media.DISPLAY_NAME, "neon-rails-" + System.currentTimeMillis() + ".jpg");
                v.put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg");
                v.put(MediaStore.Images.Media.RELATIVE_PATH, "Pictures/Neon Rails");
                Uri uri = getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, v);
                if (uri == null) return false;
                try (OutputStream os = getContentResolver().openOutputStream(uri)) { os.write(bytes); }
                return true;
            } catch (Exception e) { return false; }
        }

        @JavascriptInterface
        public boolean canSaveImage() { return Build.VERSION.SDK_INT >= 29; }

        // One-tap copy of the save code, for WebViews where the web clipboard APIs don't work.
        @JavascriptInterface
        public boolean copyText(String text) {
            try {
                android.content.ClipboardManager cm = (android.content.ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                if (cm == null) return false;
                cm.setPrimaryClip(android.content.ClipData.newPlainText("Neon Rails save", text));
                return true;
            } catch (Exception e) { return false; }
        }

        @JavascriptInterface
        public boolean hasVibrator() {
            Vibrator v = vibrator();
            return v != null && v.hasVibrator();
        }

        // Short pulses (lane switches, footfalls) use the system's crisp tick/click effects;
        // longer ones scale their strength with duration so a big landing feels heavier than a hop.
        @JavascriptInterface
        public void vibrate(int ms) {
            Vibrator v = vibrator();
            if (v == null || !v.hasVibrator()) return;
            int d = Math.max(1, Math.min(ms, 500));
            if (Build.VERSION.SDK_INT >= 29 && d <= 12) {
                v.vibrate(VibrationEffect.createPredefined(d <= 8 ? VibrationEffect.EFFECT_TICK : VibrationEffect.EFFECT_CLICK));
            } else if (Build.VERSION.SDK_INT >= 26) {
                int amp = v.hasAmplitudeControl() ? Math.max(50, Math.min(255, 50 + d * 2)) : VibrationEffect.DEFAULT_AMPLITUDE;
                v.vibrate(VibrationEffect.createOneShot(d, amp));
            } else {
                v.vibrate(d);
            }
        }

        // The faintest tick the phone can make (coin pickups): a low-tick primitive at a small scale
        // where the hardware supports it, else a 4 ms pulse at the lowest amplitude, else the system tick.
        @JavascriptInterface
        public void tick(float scale) {
            Vibrator v = vibrator();
            if (v == null || !v.hasVibrator()) return;
            float s = Math.max(0.05f, Math.min(1f, scale));
            try {
                if (Build.VERSION.SDK_INT >= 31 && v.areAllPrimitivesSupported(VibrationEffect.Composition.PRIMITIVE_LOW_TICK)) {
                    v.vibrate(VibrationEffect.startComposition().addPrimitive(VibrationEffect.Composition.PRIMITIVE_LOW_TICK, s).compose());
                } else if (Build.VERSION.SDK_INT >= 26 && v.hasAmplitudeControl()) {
                    v.vibrate(VibrationEffect.createOneShot(4, Math.max(1, Math.round(255 * s * 0.35f))));
                } else if (Build.VERSION.SDK_INT >= 29) {
                    v.vibrate(VibrationEffect.createPredefined(VibrationEffect.EFFECT_TICK));
                }
            } catch (Exception e) { /* some vibrators reject compositions */ }
        }

        // A rumble with its own strength per step: "ms,amp,ms,amp,..." (amp 0-255, 0 = a pause).
        // Boss blasts and big impacts use this so they can hit harder and longer than a click.
        @JavascriptInterface
        public void waveform(String spec) {
            Vibrator v = vibrator();
            if (v == null || !v.hasVibrator() || spec == null) return;
            try {
                String[] p = spec.split(",");
                int n = p.length / 2;
                if (n == 0) return;
                long[] t = new long[n]; int[] a = new int[n];
                for (int i = 0; i < n; i++) {
                    t[i] = Math.max(1, Math.min(800, Long.parseLong(p[i * 2].trim())));
                    a[i] = Math.max(0, Math.min(255, Integer.parseInt(p[i * 2 + 1].trim())));
                }
                if (Build.VERSION.SDK_INT >= 26) {
                    if (v.hasAmplitudeControl()) v.vibrate(VibrationEffect.createWaveform(t, a, -1));
                    else {
                        // no strength control: keep the shape, pulses on where the strength is high enough
                        long[] on = new long[n + 1]; on[0] = 0;
                        for (int i = 0; i < n; i++) on[i + 1] = t[i];
                        int[] b = new int[n + 1]; b[0] = 0;
                        for (int i = 0; i < n; i++) b[i + 1] = a[i] > 40 ? 255 : 0;
                        v.vibrate(VibrationEffect.createWaveform(on, b, -1));
                    }
                } else {
                    long[] on = new long[n * 2]; int k = 0;
                    for (int i = 0; i < n; i++) { on[k++] = a[i] > 40 ? 0 : t[i]; on[k++] = a[i] > 40 ? t[i] : 0; }
                    v.vibrate(on, -1);
                }
            } catch (Exception e) { /* bad pattern: ignore */ }
        }
    }
}
