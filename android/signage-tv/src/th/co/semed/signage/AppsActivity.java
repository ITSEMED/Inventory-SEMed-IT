package th.co.semed.signage;

import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.graphics.Color;
import android.graphics.drawable.Drawable;
import android.os.Bundle;
import android.provider.Settings;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.BaseAdapter;
import android.widget.GridView;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * หน้า "แอปทั้งหมด" — ใช้แทนหน้าแรกของ Google TV เมื่อแอปนี้เป็นหน้าแรกของทีวี (ปิด launcher เดิมผ่าน adb)
 * เปิดจากหน้าเล่น: BACK 3 ครั้ง / ปุ่ม MENU · ดูแอปอื่นเสร็จกด HOME = กลับหน้าเล่น
 */
public class AppsActivity extends Activity {
    private static final class Entry {
        final String label; final Drawable art; final Intent intent;
        Entry(String label, Drawable art, Intent intent) { this.label = label; this.art = art; this.intent = intent; }
    }

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        final List<Entry> apps = load();

        LinearLayout col = new LinearLayout(this);
        col.setOrientation(LinearLayout.VERTICAL);
        col.setPadding(48, 32, 48, 32);
        col.setBackgroundColor(0xFF0B1220);
        TextView title = new TextView(this);
        title.setText("แอปทั้งหมด — กด HOME เพื่อกลับหน้าเล่นประชาสัมพันธ์");
        title.setTextColor(Color.WHITE);
        title.setTextSize(20);
        title.setPadding(8, 0, 0, 24);
        col.addView(title);

        GridView grid = new GridView(this);
        grid.setNumColumns(5);
        grid.setVerticalSpacing(24);
        grid.setHorizontalSpacing(24);
        grid.setStretchMode(GridView.STRETCH_COLUMN_WIDTH);
        grid.setDrawSelectorOnTop(false); // กรอบเลือกอยู่หลังไอคอน — วางทับแล้วบังชื่อแอป
        grid.setAdapter(new BaseAdapter() {
            @Override public int getCount() { return apps.size(); }
            @Override public Object getItem(int i) { return apps.get(i); }
            @Override public long getItemId(int i) { return i; }
            @Override public View getView(int i, View v, ViewGroup parent) {
                Entry e = apps.get(i);
                LinearLayout cell = new LinearLayout(AppsActivity.this);
                cell.setOrientation(LinearLayout.VERTICAL);
                cell.setGravity(Gravity.CENTER_HORIZONTAL);
                cell.setPadding(8, 12, 8, 12);
                ImageView img = new ImageView(AppsActivity.this);
                img.setImageDrawable(e.art);
                img.setScaleType(ImageView.ScaleType.FIT_CENTER);
                cell.addView(img, new LinearLayout.LayoutParams(-1, 140));
                TextView t = new TextView(AppsActivity.this);
                t.setText(e.label);
                t.setTextColor(Color.WHITE);
                t.setTextSize(15);
                t.setGravity(Gravity.CENTER);
                t.setSingleLine(true);
                t.setPadding(0, 10, 0, 0);
                cell.addView(t);
                return cell;
            }
        });
        // ไม่ใช้ lambda — build แบบไม่ใช้ Gradle คอมไพล์กับ android.jar ที่ไม่มี LambdaMetafactory
        grid.setOnItemClickListener(new android.widget.AdapterView.OnItemClickListener() {
            @Override public void onItemClick(android.widget.AdapterView<?> parent, View view, int i, long id) {
                try { startActivity(apps.get(i).intent); }
                catch (RuntimeException ex) { Prefs.log(AppsActivity.this, "เปิดแอปไม่ได้: " + ex); }
            }
        });
        col.addView(grid, new LinearLayout.LayoutParams(-1, -1));
        setContentView(col);
        grid.requestFocus();
    }

    /** ตั้งค่าของแอปนี้ + ตั้งค่าทีวี ขึ้นก่อน แล้วตามด้วยแอปที่ติดตั้ง (เรียงตามชื่อ) */
    private List<Entry> load() {
        PackageManager pm = getPackageManager();
        List<Entry> out = new ArrayList<>();
        out.add(new Entry("ตั้งค่า SEMed Signage", getDrawable(android.R.drawable.ic_menu_manage),
                new Intent(this, SettingsActivity.class)));
        out.add(new Entry("ตั้งค่าทีวี", getDrawable(android.R.drawable.ic_menu_preferences),
                new Intent(Settings.ACTION_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)));
        List<Entry> found = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        for (String cat : new String[]{Intent.CATEGORY_LEANBACK_LAUNCHER, Intent.CATEGORY_LAUNCHER}) {
            for (ResolveInfo r : pm.queryIntentActivities(new Intent(Intent.ACTION_MAIN).addCategory(cat), 0)) {
                String pkg = r.activityInfo.packageName;
                if (pkg.equals(getPackageName()) || !seen.add(pkg)) continue;
                Intent launch = pm.getLeanbackLaunchIntentForPackage(pkg);
                if (launch == null) launch = pm.getLaunchIntentForPackage(pkg);
                if (launch == null) continue;
                launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                Drawable art = r.activityInfo.loadBanner(pm);
                if (art == null) art = r.activityInfo.applicationInfo.loadBanner(pm);
                if (art == null) art = r.loadIcon(pm);
                found.add(new Entry(String.valueOf(r.loadLabel(pm)), art, launch));
            }
        }
        Collections.sort(found, new java.util.Comparator<Entry>() {
            @Override public int compare(Entry a, Entry b) { return a.label.compareToIgnoreCase(b.label); }
        });
        out.addAll(found);
        return out;
    }
}
