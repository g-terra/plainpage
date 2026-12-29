package io.github.gterra.plainpage;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.res.Configuration;
import android.database.Cursor;
import android.net.Uri;
import android.os.Bundle;
import android.provider.DocumentsContract;
import android.provider.OpenableColumns;
import android.util.Base64;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.TextView;
import android.widget.Toast;
import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import org.json.JSONArray;
import org.json.JSONObject;

/** A window around the web app packed in the assets. It answers every request itself and the page is kept offline.
 *  The only use of the internet is latest(): asking GitHub for the number of the newest version. */
public class MainActivity extends Activity {
    private static final String HOST = "app.plainpage.invalid", HOME = "https://" + HOST + "/index.html";
    private static final String RELEASES = "https://github.com/g-terra/plainpage/releases";
    private static final int PICK = 1, SAVE = 2, FOLDER = 3, MOST = 1000, OLDEST_ENGINE = 98;
    private WebView web;
    private ValueCallback<Uri[]> picking;
    private boolean ready, dark, hidden; // dark: the page is dark; hidden: an article fills the screen
    private static final String DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    // Many file apps do not know Markdown and EPUB and call them "octet-stream", so those files are offered too. The page looks inside each one.
    private static final String[] BOOKS = { "application/pdf", "application/epub+zip", DOCX, "text/plain", "text/markdown", "text/x-markdown", "application/octet-stream" };
    private int others; // files in a chosen folder that cannot be read here
    private String[] waiting; // a file that arrived before the page was ready: address, name
    private final Map<String, Uri> incoming = new ConcurrentHashMap<>();
    private int count;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        int engine = engine();
        if (engine < OLDEST_ENGINE) {
            TextView t = new TextView(this);
            t.setPadding(64, 96, 64, 64); t.setTextSize(20); t.setTextColor(0xFF000000);
            t.setText("Plainpage needs a newer “Android System WebView”.\n\nThis tablet has version " + engine + ", and version " + OLDEST_ENGINE + " or newer is needed. Update it in the app store, then open Plainpage again.");
            setContentView(t); return;
        }
        start();
        if (state == null) receive(getIntent());
    }

    private static int engine() {
        PackageInfo p = WebView.getCurrentWebViewPackage();
        try { return Integer.parseInt(p.versionName.split("\\.")[0]); } catch (RuntimeException e) { return 0; }
    }

    private void start() {
        WebView.setWebContentsDebuggingEnabled((getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0);
        ready = false;
        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false); s.setAllowContentAccess(false);
        s.setBlockNetworkLoads(true); // the page itself never reaches the internet
        s.setTextZoom(100); s.setSupportZoom(false);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.setVerticalScrollBarEnabled(false);
        web.addJavascriptInterface(new Bridge(), "PlainpageNative");
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) { return answer(r.getUrl()); }
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                if (HOST.equals(r.getUrl().getHost())) return false;
                if ("https".equals(r.getUrl().getScheme()) || "http".equals(r.getUrl().getScheme()))
                    try { startActivity(new Intent(Intent.ACTION_VIEW, r.getUrl())); } catch (ActivityNotFoundException e) { say("No app can open this link."); }
                return true;
            }
            @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) { v.destroy(); start(); return true; }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> done, FileChooserParams p) {
                if (picking != null) picking.onReceiveValue(null);
                picking = done;
                Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE);
                boolean books = String.join(",", p.getAcceptTypes()).contains("pdf");
                if (books) i.putExtra(Intent.EXTRA_MIME_TYPES, BOOKS);
                i.setType("*/*").putExtra(Intent.EXTRA_ALLOW_MULTIPLE, p.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
                try { startActivityForResult(i, PICK); } catch (ActivityNotFoundException e) { picking = null; done.onReceiveValue(null); say("This tablet has no file picker."); }
                return true;
            }
        });
        setContentView(web);
        web.loadUrl(HOME);
    }

    /* ---------- answering the page's requests ---------- */
    private WebResourceResponse answer(Uri u) {
        if ("blob".equals(u.getScheme()) || "data".equals(u.getScheme())) return null;
        String path = u.getPath() == null ? "" : u.getPath().replaceFirst("^/+", "");
        if (HOST.equals(u.getHost())) try {
            Uri file = incoming.get(path);
            InputStream in = file != null ? getContentResolver().openInputStream(file) : getAssets().open(path);
            if (in != null) return new WebResourceResponse(type(path), isText(path) ? "utf-8" : null, 200, "OK", Collections.singletonMap("Cache-Control", "no-store"), in);
        } catch (IOException | SecurityException e) { /* answered as missing below */ }
        return new WebResourceResponse("text/plain", "utf-8", 404, "Not found", Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
    }
    private static boolean isText(String p) { return p.matches(".*\\.(html|css|m?js|txt)$"); }
    private static String type(String p) {
        if (p.endsWith(".html")) return "text/html";
        if (p.endsWith(".js") || p.endsWith(".mjs")) return "text/javascript";
        if (p.endsWith(".css")) return "text/css";
        if (p.endsWith(".woff2")) return "font/woff2";
        if (p.endsWith(".pdf")) return "application/pdf";
        if (p.endsWith(".wasm")) return "application/wasm";
        return "application/octet-stream";
    }

    /* ---------- files sent from other apps ---------- */
    @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); receive(i); }
    private void receive(Intent i) {
        if (i == null || web == null) return;
        Uri u = Intent.ACTION_SEND.equals(i.getAction()) ? i.getParcelableExtra(Intent.EXTRA_STREAM) : Intent.ACTION_VIEW.equals(i.getAction()) ? i.getData() : null;
        if (u == null || !"content".equals(u.getScheme())) return;
        waiting = new String[] { offer(u), nameOf(u) }; deliver();
    }
    /** Lets the page read this file, at the address returned. */
    private synchronized String offer(Uri u) { String key = "incoming/" + (++count); incoming.put(key, u); return key; }

    /* ---------- a whole folder ---------- */
    private void folder(Uri tree) {
        JSONArray found = new JSONArray(); others = 0;
        try { collect(tree, DocumentsContract.getTreeDocumentId(tree), 0, found); } catch (RuntimeException e) { runOnUiThread(() -> say("This folder could not be read.")); return; }
        runOnUiThread(() -> { if (!isDestroyed()) web.evaluateJavascript("plainpageFolder(" + found + "," + others + ")", null); });
    }
    private void collect(Uri tree, String id, int depth, JSONArray found) {
        String[] want = { DocumentsContract.Document.COLUMN_DOCUMENT_ID, DocumentsContract.Document.COLUMN_DISPLAY_NAME, DocumentsContract.Document.COLUMN_MIME_TYPE };
        List<String> inside = new ArrayList<>();
        try (Cursor c = getContentResolver().query(DocumentsContract.buildChildDocumentsUriUsingTree(tree, id), want, null, null, null)) {
            while (c != null && c.moveToNext() && found.length() < MOST) {
                String name = c.getString(1) == null ? "Article" : c.getString(1), type = c.getString(2);
                if (DocumentsContract.Document.MIME_TYPE_DIR.equals(type)) inside.add(c.getString(0));
                else if (!name.toLowerCase(Locale.ROOT).matches(".*\\.(pdf|epub|docx|txt|md|markdown)$") && !"application/pdf".equals(type) && !"application/epub+zip".equals(type) && !DOCX.equals(type)) others++;
                else found.put(new JSONArray().put("/" + offer(DocumentsContract.buildDocumentUriUsingTree(tree, c.getString(0)))).put(name));
            }
        }
        if (depth < 5) for (String d : inside) collect(tree, d, depth + 1, found);
    }
    private String nameOf(Uri u) {
        try (Cursor c = getContentResolver().query(u, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) {
            if (c != null && c.moveToFirst() && c.getString(0) != null) return c.getString(0);
        } catch (RuntimeException e) { /* the name is only a nicety */ }
        return "Article";
    }
    private void deliver() {
        if (!ready || waiting == null) return;
        String[] w = waiting; waiting = null;
        web.evaluateJavascript("plainpageOpen(" + JSONObject.quote("/" + w[0]) + "," + JSONObject.quote(w[1]) + ")", null);
    }

    /* ---------- what the page may ask of Android ---------- */
    private final class Bridge {
        private OutputStream out; private String name, type;
        @JavascriptInterface public void ready() { runOnUiThread(() -> { ready = true; deliver(); }); }
        @JavascriptInterface public void fullscreen(boolean on) { runOnUiThread(() -> { hidden = on; bars(); }); }
        @JavascriptInterface public boolean dark() { return (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES; }
        @JavascriptInterface public void darkBars(boolean on) { runOnUiThread(() -> { if (dark != on) { dark = on; bars(); } }); }
        @JavascriptInterface public void openFolder() {
            runOnUiThread(() -> { try { startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE), FOLDER); } catch (ActivityNotFoundException e) { say("This tablet cannot open folders."); } });
        }
        @JavascriptInterface public String version() { return MainActivity.this.version(); }
        @JavascriptInterface public void checkUpdate() {
            new Thread(() -> { String tag = latest(); runOnUiThread(() -> { if (!isDestroyed()) web.evaluateJavascript("plainpageUpdate(" + JSONObject.quote(tag) + ")", null); }); }).start();
        }
        @JavascriptInterface public void getUpdate(String tag) {
            if (!isVersion(tag)) return;
            Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(RELEASES + "/download/" + tag + "/Plainpage-" + tag.substring(1) + ".apk"));
            runOnUiThread(() -> { try { startActivity(i); } catch (ActivityNotFoundException e) { say("This tablet has no browser to download with."); } });
        }
        @JavascriptInterface public void begin(String name, String type) throws IOException {
            if (out != null) out.close();
            this.name = name; this.type = type; out = new FileOutputStream(outbox());
        }
        @JavascriptInterface public void write(String part) throws IOException { out.write(Base64.decode(part, Base64.DEFAULT)); }
        @JavascriptInterface public void finish() throws IOException {
            out.close(); out = null;
            Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                .setType(type == null || type.isEmpty() ? "application/octet-stream" : type).putExtra(Intent.EXTRA_TITLE, name);
            runOnUiThread(() -> { try { startActivityForResult(i, SAVE); } catch (ActivityNotFoundException e) { say("This tablet cannot save files."); } });
        }
    }
    /* ---------- newer versions ---------- */
    // GitHub answers this address by pointing at the newest release, for example .../releases/tag/v0.2.0.
    private static String latest() {
        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) new URL(RELEASES + "/latest").openConnection();
            c.setRequestMethod("HEAD"); c.setInstanceFollowRedirects(false); c.setConnectTimeout(10000); c.setReadTimeout(10000);
            c.setRequestProperty("User-Agent", "Plainpage"); c.getResponseCode();
            String to = c.getHeaderField("Location"), tag = to == null ? "" : to.substring(to.lastIndexOf('/') + 1);
            return isVersion(tag) ? tag : "";
        } catch (IOException | RuntimeException e) { return ""; } finally { if (c != null) c.disconnect(); }
    }
    private static boolean isVersion(String tag) { return tag != null && tag.matches("v\\d{1,4}\\.\\d{1,4}\\.\\d{1,4}"); }
    private String version() {
        try { return getPackageManager().getPackageInfo(getPackageName(), 0).versionName; } catch (android.content.pm.PackageManager.NameNotFoundException e) { return ""; }
    }

    private File outbox() { return new File(getCacheDir(), "outbox"); }
    @SuppressWarnings("deprecation") private void bars() {
        int back = dark ? 0xFF151A19 : 0xFFFFFFFF; getWindow().setStatusBarColor(back); getWindow().setNavigationBarColor(back); web.setBackgroundColor(back);
        getWindow().getDecorView().setSystemUiVisibility(hidden
            ? View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
            : dark ? 0 : View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
    }

    /** The page asks dark() again; it knows whether the reader wants to follow the device. */
    @Override public void onConfigurationChanged(Configuration c) { super.onConfigurationChanged(c); if (ready && web != null) web.evaluateJavascript("window.plainpageDark && plainpageDark()", null); }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        Uri u = result == RESULT_OK && data != null ? data.getData() : null;
        if (request == PICK && picking != null) { picking.onReceiveValue(picked(u, data)); picking = null; }
        if (request == FOLDER && u != null) new Thread(() -> folder(u)).start();
        if (request == SAVE) { if (u == null) outbox().delete(); else new Thread(() -> store(u)).start(); }
    }
    /** One file, or several: Android hands them over in different places. */
    private static Uri[] picked(Uri one, Intent data) {
        ClipData many = data == null ? null : data.getClipData();
        if (many == null || many.getItemCount() == 0) return one == null ? null : new Uri[] { one };
        Uri[] all = new Uri[many.getItemCount()]; for (int i = 0; i < all.length; i++) all[i] = many.getItemAt(i).getUri(); return all;
    }
    private void store(Uri to) {
        String message = "Saved.";
        try (InputStream in = new FileInputStream(outbox()); OutputStream out = getContentResolver().openOutputStream(to, "wt")) {
            byte[] b = new byte[65536]; for (int n; (n = in.read(b)) > 0; ) out.write(b, 0, n);
        } catch (IOException | RuntimeException e) { message = "The file could not be saved."; }
        outbox().delete(); String m = message; runOnUiThread(() -> say(m));
    }
    private void say(String text) { Toast.makeText(this, text, Toast.LENGTH_LONG).show(); }

    /* ---------- the tablet's own controls ---------- */
    @SuppressWarnings("deprecation") @Override public void onBackPressed() {
        if (web == null || !ready) { moveTaskToBack(true); return; }
        web.evaluateJavascript("plainpageBack()", handled -> { if (!"true".equals(handled)) moveTaskToBack(true); });
    }
    @Override protected void onPause() { super.onPause(); if (web != null) web.onPause(); }
    @Override protected void onResume() { super.onResume(); if (web != null) web.onResume(); }
    @Override protected void onDestroy() { if (web != null) web.destroy(); super.onDestroy(); }
}
