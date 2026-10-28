package th.co.semed.signage;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.TextView;

/**
 * หน้าเล่นเต็มจอ — WebView เปิดลิงก์จาก Prefs
 *
 * เปิดหน้าตั้งค่า: ปุ่ม MENU / SETTINGS บนรีโมท หรือกด BACK 3 ครั้งภายใน 2 วิ
 * (BACK ครั้งเดียวไม่ทำอะไร — กันพนักงานกดหลุดออกจากหน้าเล่นโดยไม่ตั้งใจ)
 */
public class MainActivity extends Activity {
    static final String VERSION = "0.2.1";
    /** หน้าเล่นอยู่บนจอไหม — บริการใช้ตัดสินว่าต้องดึงขึ้นมาอีกไหมหลังบูต/ตื่นจาก standby */
    static volatile boolean visible = false;
    /** เวลาที่หน้าเล่นขึ้นจอครั้งล่าสุด (ms) — บริการถือว่า "ขึ้นจอแล้วจริง" เมื่ออยู่ต่อเนื่องนานพอ */
    static volatile long visibleSince = 0;
    /** เวลาที่ออกจากหน้าเล่นล่าสุด (ms) — บริการใช้นับ "ออกไปเกิน N นาทีแล้วกลับเอง" */
    static volatile long leftAt = 0;
    /**
     * เวลาที่คนกดรีโมทในหน้าเล่น หรือเปิดหน้าแอปทั้งหมด ล่าสุด (ms)
     * บริการเลิกดึงหน้าเล่นกลับเมื่อค่านี้ใหม่กว่าจังหวะที่สั่งเปิด — คนตั้งใจใช้ทีวีทำอย่างอื่น
     */
    static volatile long userActedAt = 0;
    private static final long RETRY_MS = 15_000;

    private WebView web;
    private TextView banner;
    private TextView warn;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private int backPresses = 0;
    private long firstBackAt = 0;
    private String loadedUrl;

    private final Runnable retry = new Runnable() {
        @Override public void run() { if (web != null) web.loadUrl(Prefs.url(MainActivity.this)); }
    };

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.BLACK);
        web = buildWebView();
        root.addView(web, new FrameLayout.LayoutParams(-1, -1));
        banner = new TextView(this);
        banner.setTextColor(Color.WHITE);
        banner.setTextSize(22);
        banner.setGravity(Gravity.CENTER);
        banner.setBackgroundColor(0xCC000000);
        banner.setPadding(48, 48, 48, 48);
        banner.setVisibility(View.GONE);
        root.addView(banner, new FrameLayout.LayoutParams(-1, -1));
        warn = new TextView(this);
        warn.setText("จอนี้จะไม่เปิดเองหลังไฟดับ — แจ้ง IT (ตั้งเป็นหน้าแรกของทีวี)");
        warn.setTextColor(Color.WHITE);
        warn.setTextSize(14);
        warn.setBackgroundColor(0xCCB45309);
        warn.setPadding(24, 10, 24, 10);
        warn.setVisibility(View.GONE);
        root.addView(warn, new FrameLayout.LayoutParams(-2, -2, Gravity.TOP | Gravity.END));
        setContentView(root);
        startKeepAlive();
        load();
    }

    @SuppressLint("SetJavaScriptEnabled")
    private WebView buildWebView() {
        WebView w = new WebView(this);
        w.setBackgroundColor(Color.BLACK);
        WebSettings s = w.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false); // คลิปเล่นเองโดยไม่ต้องมีคนกด
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        s.setUserAgentString(s.getUserAgentString() + " SemedSignageTV/" + VERSION);
        w.setFocusable(true);
        w.setFocusableInTouchMode(true);
        w.addJavascriptInterface(new Bridge(), "SemedTV");
        w.setWebChromeClient(new WebChromeClient());
        w.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageFinished(WebView view, String url) {
                if (banner.getTag() == null) banner.setVisibility(View.GONE);
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest req, WebResourceError err) {
                if (!req.isForMainFrame()) return;
                showError("เชื่อมต่อหน้าเล่นไม่ได้ — จะลองใหม่ใน 15 วินาที\n" + Prefs.url(MainActivity.this)
                        + "\n(" + err.getDescription() + ")\n\nกดปุ่ม MENU หรือ BACK 3 ครั้งเพื่อตั้งค่า");
            }

            @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                // ตัวแสดงผลของ WebView ตาย (หน่วยความจำทีวีไม่พอ) — สร้างหน้าใหม่ทั้งหน้า
                recreate();
                return true;
            }
        });
        return w;
    }

    private void load() {
        loadedUrl = Prefs.url(this);
        banner.setTag(null);
        banner.setVisibility(View.GONE);
        web.loadUrl(loadedUrl);
    }

    private void showError(String msg) {
        banner.setTag("err");
        banner.setText(msg);
        banner.setVisibility(View.VISIBLE);
        handler.removeCallbacks(retry);
        handler.postDelayed(new Runnable() {
            @Override public void run() { banner.setTag(null); retry.run(); }
        }, RETRY_MS);
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (!visible) Prefs.log(this, "หน้าเล่นขึ้นจอ · " + AutoStart.describe(this));
        visible = true;
        visibleSince = System.currentTimeMillis();
        // เตือนบนจอเมื่อเปิดเองหลังบูตไม่ได้ — คนเดินผ่านแจ้ง IT ได้ (หลังบ้านเห็นจาก SemedTV.autoStart() ด้วย)
        warn.setVisibility(AutoStart.ok(this) ? View.GONE : View.VISIBLE);
        hideSystemUi();
        web.onResume();
        if (!Prefs.url(this).equals(loadedUrl)) load(); // กลับมาจากหน้าตั้งค่าแล้วลิงก์เปลี่ยน
    }

    @Override
    protected void onPause() {
        super.onPause();
        visible = false;
        leftAt = System.currentTimeMillis();
        web.onPause();
    }

    // ไม่ใช้ onUserLeaveHint: ทดสอบบน TCL G13 แล้ว Google TV เปิดหน้าหลักทับหลังตื่น (ไม่มี FLAG_ACTIVITY_NO_USER_ACTION)
    // ก็เรียกตัวนี้ด้วย แยกจากคนกด HOME ไม่ได้ · ปุ่ม HOME ระบบรับไปเอง ไม่ผ่าน dispatchKeyEvent —
    // คนกด HOME ภายใน ~10 วิแรกหลังเปิดทีวีจะถูกดึงกลับหนึ่งครั้ง หลังจากนั้นบริการหยุดลองซ้ำแล้ว
    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        userActedAt = System.currentTimeMillis();
        return super.dispatchKeyEvent(event);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideSystemUi();
    }

    private void hideSystemUi() {
        getWindow().getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                        | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN);
    }

    private void startKeepAlive() {
        Intent i = new Intent(this, KeepAliveService.class);
        if (Build.VERSION.SDK_INT >= 26) startForegroundService(i); else startService(i);
    }

    private void openSettings() {
        userActedAt = System.currentTimeMillis();
        startActivity(new Intent(this, AppsActivity.class));
    }

    @Override
    public boolean onKeyDown(int keyCode, KeyEvent event) {
        if (keyCode == KeyEvent.KEYCODE_MENU || keyCode == KeyEvent.KEYCODE_SETTINGS) {
            openSettings();
            return true;
        }
        if (keyCode == KeyEvent.KEYCODE_BACK) {
            long now = System.currentTimeMillis();
            if (now - firstBackAt > 2000) { firstBackAt = now; backPresses = 0; }
            if (++backPresses >= 3) { backPresses = 0; openSettings(); }
            return true;
        }
        return super.onKeyDown(keyCode, event);
    }

    @Override
    protected void onDestroy() {
        handler.removeCallbacksAndMessages(null);
        if (web != null) { web.destroy(); web = null; }
        super.onDestroy();
    }

    /** ให้หน้าเล่นรู้ว่ารันอยู่ในแอป (window.SemedTV) — สำหรับหน้าวินิจฉัยและงานต่อยอด */
    final class Bridge {
        @JavascriptInterface public String version() { return VERSION; }
        @JavascriptInterface public String device() { return Build.MANUFACTURER + " " + Build.MODEL + " · Android " + Build.VERSION.RELEASE; }
        @JavascriptInterface public String autoStart() { return AutoStart.describe(MainActivity.this); }
        @JavascriptInterface public void reload() {
            handler.post(new Runnable() { @Override public void run() { load(); } });
        }
    }
}
