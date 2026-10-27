package th.co.semed.signage;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.text.InputType;
import android.view.View;
import android.widget.Button;
import android.widget.CheckBox;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

/** หน้าตั้งค่า — ใช้รีโมทได้ทั้งหน้า (ทุกช่องโฟกัสด้วยปุ่มลูกศร) */
public class SettingsActivity extends Activity {
    private EditText url;
    private CheckBox auto;
    private EditText ret;
    private TextView overlayState;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        LinearLayout col = new LinearLayout(this);
        col.setOrientation(LinearLayout.VERTICAL);
        col.setPadding(64, 48, 64, 48);

        col.addView(text("SEMed Signage " + MainActivity.VERSION + " · " + Build.MANUFACTURER + " " + Build.MODEL
                + " · Android " + Build.VERSION.RELEASE, 18));
        col.addView(text("\nลิงก์หน้าเล่น", 16));
        url = new EditText(this);
        url.setSingleLine(true);
        url.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        url.setText(Prefs.url(this));
        col.addView(url);

        auto = new CheckBox(this);
        auto.setText("เปิดหน้าเล่นเองเมื่อทีวีเปิด / ตื่นจาก standby");
        auto.setChecked(Prefs.autoStart(this));
        col.addView(auto);
        col.addView(text("กลับหน้าเล่นเองเมื่อออกไปใช้แอปอื่นเกิน (นาที · 0 = ไม่กลับเอง)", 16));
        ret = new EditText(this);
        ret.setSingleLine(true);
        ret.setInputType(InputType.TYPE_CLASS_NUMBER);
        ret.setText(String.valueOf(Prefs.autoReturnMin(this)));
        col.addView(ret);

        overlayState = text("", 16);
        col.addView(overlayState);
        col.addView(button("เปิดหน้าสิทธิ์ \"แสดงทับแอปอื่น\"", new View.OnClickListener() {
            @Override public void onClick(View v) { openOverlaySettings(); }
        }));
        col.addView(button("ไปหน้าแรกเดิมของทีวี (ตั้งค่าทีวี / แอปอื่น)", new View.OnClickListener() {
            @Override public void onClick(View v) {
                save();
                if (!AutoStart.openStockHome(SettingsActivity.this)) startActivity(new Intent(Settings.ACTION_SETTINGS));
            }
        }));
        col.addView(button("บันทึกและกลับไปหน้าเล่น", new View.OnClickListener() {
            @Override public void onClick(View v) { save(); finish(); }
        }));
        col.addView(button("คืนค่าลิงก์ตั้งต้น", new View.OnClickListener() {
            @Override public void onClick(View v) { url.setText(Prefs.DEFAULT_URL); }
        }));
        col.addView(text("\nเปิดหน้านี้: ปุ่ม MENU บนรีโมท หรือกด BACK 3 ครั้งภายใน 2 วินาทีในหน้าเล่น", 14));
        col.addView(text("\nบันทึกเหตุการณ์ (ล่าสุดอยู่บน) — ถ่ายรูปส่ง IT ได้", 16));
        TextView log = text(Prefs.log(this), 13);
        log.setFocusable(true); // ให้เลื่อนลงมาดูด้วยรีโมทได้
        col.addView(log);

        ScrollView sv = new ScrollView(this);
        sv.addView(col);
        setContentView(sv);
    }

    @Override
    protected void onResume() {
        super.onResume();
        String state = "\n" + AutoStart.describe(this) + "\n";
        if (AutoStart.isHome(this)) state += "เป็นหน้าแรกของทีวีแล้ว — เปิดเองทุกครั้งที่บูต (ไม่ต้องใช้สิทธิ์แสดงทับ)";
        else if (AutoStart.hasOverlay(this)) state += "มีสิทธิ์แสดงทับ — เปิดเองได้ แต่ทีวีบางรุ่น (TCL) ล้างสิทธิ์นี้ทุกครั้งที่บูต · แนะนำตั้งเป็นหน้าแรกผ่าน adb (ดู README)";
        else state += "จอนี้จะไม่เปิดเองหลังบูต — ตั้งเป็นหน้าแรกผ่าน adb (ดู README) หรือกดปุ่มด้านล่างเปิดสิทธิ์แสดงทับ";
        overlayState.setText(state);
    }

    private void openOverlaySettings() {
        try {
            startActivity(new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:" + getPackageName())));
        } catch (ActivityNotFoundException e) {
            // Google TV บางรุ่นซ่อนหน้านี้ — ให้ตั้งผ่าน adb: adb shell appops set th.co.semed.signage SYSTEM_ALERT_WINDOW allow
            overlayState.setText("\nทีวีรุ่นนี้ไม่มีหน้าตั้งสิทธิ์นี้ — ต้องตั้งผ่าน adb (ดู README)");
        }
    }

    private void save() {
        String u = url.getText().toString().trim();
        if (!u.isEmpty()) Prefs.setUrl(this, u);
        Prefs.setAutoStart(this, auto.isChecked());
        try { Prefs.setAutoReturnMin(this, Integer.parseInt(ret.getText().toString().trim())); } catch (NumberFormatException ignored) { }
    }

    private TextView text(String s, int sp) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextSize(sp);
        return t;
    }

    private Button button(String label, View.OnClickListener l) {
        Button b = new Button(this);
        b.setText(label);
        b.setOnClickListener(l);
        return b;
    }
}
