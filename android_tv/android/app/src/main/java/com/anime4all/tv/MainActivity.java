package com.anime4all.tv;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.widget.FrameLayout;
import android.widget.Toast;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebChromeClient;
import com.getcapacitor.BridgeWebViewClient;
import java.util.List;
import java.util.Locale;

public class MainActivity extends BridgeActivity {
    private View customView;
    private WebChromeClient.CustomViewCallback customViewCallback;
    private FrameLayout fullscreenContainer;
    private int originalSystemUiVisibility;
    private BridgeWebChromeClient customWebChromeClient;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        WebView wv = getBridge().getWebView();
        if (wv != null) {
            WebSettings ws = wv.getSettings();
            ws.setMediaPlaybackRequiresUserGesture(false);
            ws.setDomStorageEnabled(true);
            ws.setDatabaseEnabled(true);
            ws.setJavaScriptEnabled(true);
            ws.setSupportMultipleWindows(false);
            ws.setJavaScriptCanOpenWindowsAutomatically(false);
            wv.setFocusable(true);
            wv.setFocusableInTouchMode(true);
            wv.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_YES);
            WebView.setWebContentsDebuggingEnabled((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0);
            wv.addJavascriptInterface(new Object() {
                @JavascriptInterface
                public void openUpdateUrl(String url) {
                    if (isAllowedUpdateUrl(url)) {
                        runOnUiThread(() -> openExternalBrowser(url));
                    }
                }

                @JavascriptInterface
                public void reloadPage() {
                    runOnUiThread(() -> {
                        WebView webView = getBridge().getWebView();
                        if (webView != null) webView.reload();
                    });
                }

                @JavascriptInterface
                public void exitApp() {
                    runOnUiThread(() -> finishAffinity());
                }

                @JavascriptInterface
                public void shareBackup(String json) {
                    if (json == null || json.isEmpty()) return;
                    runOnUiThread(() -> {
                        try {
                            Intent send = new Intent(Intent.ACTION_SEND);
                            send.setType("application/json");
                            send.putExtra(Intent.EXTRA_SUBJECT, "Anime4All TV Backup");
                            send.putExtra(Intent.EXTRA_TEXT, json);
                            startActivity(Intent.createChooser(send, "Save Anime4All TV Backup"));
                        } catch (ActivityNotFoundException ignored) {
                        }
                    });
                }
            }, "AndroidUpdater");
            wv.setDownloadListener((url, userAgent, contentDisposition, mimetype, contentLength) -> {
                if (url != null && (url.startsWith("https://") || url.startsWith("http://"))) {
                    openExternalBrowser(url);
                }
            });
            wv.setWebViewClient(new BridgeWebViewClient(getBridge()) {
                @Override
                public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                    String url = request != null && request.getUrl() != null ? request.getUrl().toString() : "";
                    if (isAllowedUpdateUrl(url) || url.toLowerCase(Locale.ROOT).endsWith(".apk")) {
                        openExternalBrowser(url);
                        return true;
                    }
                    return super.shouldOverrideUrlLoading(view, request);
                }
            });
            wv.requestFocus();

            customWebChromeClient = new BridgeWebChromeClient(getBridge()) {
                @Override
                public void onShowCustomView(View view, CustomViewCallback callback) {
                    if (customView != null) {
                        onHideCustomView();
                    }
                    customView = view;
                    customViewCallback = callback;
                    ViewGroup decor = (ViewGroup) getWindow().getDecorView();
                    originalSystemUiVisibility = decor.getSystemUiVisibility();

                    fullscreenContainer = new FrameLayout(MainActivity.this);
                    fullscreenContainer.setBackgroundColor(Color.BLACK);
                    fullscreenContainer.setFocusable(true);
                    fullscreenContainer.setFocusableInTouchMode(true);
                    fullscreenContainer.addView(view, new FrameLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT
                    ));
                    decor.addView(fullscreenContainer, new FrameLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT
                    ));
                    decor.setSystemUiVisibility(
                        View.SYSTEM_UI_FLAG_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                        | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                    );
                    setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
                    fullscreenContainer.requestFocus();
                }

                @Override
                public void onHideCustomView() {
                    if (customView == null) return;
                    ViewGroup decor = (ViewGroup) getWindow().getDecorView();
                    if (fullscreenContainer != null) {
                        decor.removeView(fullscreenContainer);
                        fullscreenContainer = null;
                    }
                    decor.setSystemUiVisibility(originalSystemUiVisibility);
                    setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
                    if (customViewCallback != null) {
                        customViewCallback.onCustomViewHidden();
                        customViewCallback = null;
                    }
                    customView = null;
                    WebView webView = getBridge().getWebView();
                    if (webView != null) {
                        webView.requestFocus();
                        webView.evaluateJavascript("if (window.__syncFullscreenUi) window.__syncFullscreenUi(false);", null);
                    }
                }
            };
            wv.setWebChromeClient(customWebChromeClient);
        }
    }

    private boolean isAllowedUpdateUrl(String url) {
        return url != null && (
            url.startsWith("https://github.com/thakoralpesh3/anime4all") ||
            url.startsWith("https://raw.githubusercontent.com/thakoralpesh3/anime4all") ||
            url.startsWith("https://objects.githubusercontent.com/") ||
            url.startsWith("https://release-assets.githubusercontent.com/")
        );
    }

    private boolean isExcludedBrowserPkg(String pkg) {
        if (pkg == null || pkg.isEmpty()) return true;
        String lower = pkg.toLowerCase(Locale.ROOT);
        return pkg.equals("android") ||
            pkg.equals(getPackageName()) ||
            lower.equals("com.google.android.googlequicksearchbox") ||
            lower.equals("com.github.android") ||
            lower.equals("com.android.vending") ||
            lower.contains("webview");
    }

    private void openExternalBrowser(String url) {
        String targetUrl = url;
        if (targetUrl.startsWith("https://github.com/thakoralpesh3/anime4all/raw/")) {
            targetUrl = "https://raw.githubusercontent.com/thakoralpesh3/anime4all/" +
                targetUrl.substring("https://github.com/thakoralpesh3/anime4all/raw/".length());
        }
        Uri uri = Uri.parse(targetUrl);
        Intent viewIntent = new Intent(Intent.ACTION_VIEW, uri)
            .addCategory(Intent.CATEGORY_BROWSABLE)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PackageManager pm = getPackageManager();
        Intent probe = new Intent(Intent.ACTION_VIEW, Uri.parse("https://")).addCategory(Intent.CATEGORY_BROWSABLE);
        String[] preferredBrowsers = new String[] {
            "com.android.chrome",
            "org.mozilla.firefox",
            "com.brave.browser",
            "com.microsoft.emmx",
            "com.sec.android.app.sbrowser",
            "com.opera.browser",
            "com.vivaldi.browser",
            "com.duckduckgo.mobile.android",
            "com.kiwibrowser.browser"
        };
        String chosenPkg = null;
        ResolveInfo def = pm.resolveActivity(probe, PackageManager.MATCH_DEFAULT_ONLY);
        if (def != null && def.activityInfo != null && !isExcludedBrowserPkg(def.activityInfo.packageName)) {
            chosenPkg = def.activityInfo.packageName;
        }
        List<ResolveInfo> browsers = pm.queryIntentActivities(probe, 0);
        if (chosenPkg == null) {
            outer:
            for (String pref : preferredBrowsers) {
                for (ResolveInfo ri : browsers) {
                    if (ri.activityInfo != null && pref.equals(ri.activityInfo.packageName)) {
                        chosenPkg = pref;
                        break outer;
                    }
                }
            }
        }
        if (chosenPkg == null) {
            for (ResolveInfo ri : browsers) {
                if (ri.activityInfo != null && !isExcludedBrowserPkg(ri.activityInfo.packageName)) {
                    chosenPkg = ri.activityInfo.packageName;
                    break;
                }
            }
        }
        if (chosenPkg != null) {
            viewIntent.setPackage(chosenPkg);
        }
        try {
            startActivity(viewIntent);
        } catch (ActivityNotFoundException err) {
            try {
                Intent chooser = Intent.createChooser(
                    new Intent(Intent.ACTION_VIEW, uri).addCategory(Intent.CATEGORY_BROWSABLE),
                    "Open in External Browser to Download APK"
                );
                chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(chooser);
            } catch (ActivityNotFoundException ignored) {
                Toast.makeText(this, "No external browser found to download update.", Toast.LENGTH_LONG).show();
            }
        }
    }

    @Override
    public void onResume() {
        super.onResume();
        WebView wv = getBridge().getWebView();
        if (wv != null && customView == null) {
            wv.requestFocus();
        }
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        int code = event.getKeyCode();
        if (code == KeyEvent.KEYCODE_BACK) {
            WebView wv = getBridge().getWebView();
            if (event.getAction() == KeyEvent.ACTION_DOWN) {
                return customView != null || wv != null;
            }
            if (event.getAction() == KeyEvent.ACTION_UP) {
                if (customView != null && customWebChromeClient != null) {
                    customWebChromeClient.onHideCustomView();
                    return true;
                }
                if (wv != null) {
                    wv.evaluateJavascript("(function(){ return window.__capHandleBack ? window.__capHandleBack() : 'EXIT'; })();", val -> {
                        if (val == null || val.contains("EXIT")) {
                            runOnUiThread(() -> finish());
                        }
                    });
                    return true;
                }
            }
        }
        if (event.getAction() == KeyEvent.ACTION_DOWN && (
                code == KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE ||
                code == KeyEvent.KEYCODE_MEDIA_PLAY ||
                code == KeyEvent.KEYCODE_MEDIA_PAUSE ||
                code == KeyEvent.KEYCODE_MEDIA_FAST_FORWARD ||
                code == KeyEvent.KEYCODE_MEDIA_REWIND ||
                code == KeyEvent.KEYCODE_MEDIA_NEXT ||
                code == KeyEvent.KEYCODE_MEDIA_PREVIOUS)) {
            WebView wv = getBridge().getWebView();
            if (wv != null) {
                wv.evaluateJavascript("window.__capMediaKey && window.__capMediaKey(" + code + ");", null);
                return true;
            }
        }
        return super.dispatchKeyEvent(event);
    }
}
