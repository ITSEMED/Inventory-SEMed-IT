package th.co.semed.signage;

import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.os.Build;
import android.provider.Settings;

/** แอปจะเปิดเองหลังบูตได้ไหม — เป็นหน้าแรกของทีวี หรือมีสิทธิ์แสดงทับแอปอื่น อย่างใดอย่างหนึ่ง */
final class AutoStart {
    static boolean isHome(Context c) {
        ResolveInfo r = c.getPackageManager().resolveActivity(homeIntent(), PackageManager.MATCH_DEFAULT_ONLY);
        return r != null && r.activityInfo != null && c.getPackageName().equals(r.activityInfo.packageName);
    }

    static boolean hasOverlay(Context c) {
        return Build.VERSION.SDK_INT < 23 || Settings.canDrawOverlays(c);
    }

    static boolean ok(Context c) { return isHome(c) || hasOverlay(c); }

    /** ข้อความสถานะสั้น ๆ สำหรับหน้าตั้งค่าและหน้าเล่น */
    static String describe(Context c) {
        return "หน้าแรกของทีวี=" + (isHome(c) ? "ใช่" : "ไม่ใช่") + " · สิทธิ์แสดงทับ=" + (hasOverlay(c) ? "มี" : "ไม่มี");
    }

    /** เปิดหน้าแรกเดิมของทีวี (ตัวที่ไม่ใช่แอปเรา) — ให้ IT เข้าตั้งค่าทีวี/แอปอื่นได้ตอนแอปเราเป็นหน้าแรก */
    static boolean openStockHome(Context c) {
        for (ResolveInfo r : c.getPackageManager().queryIntentActivities(homeIntent(), 0)) {
            if (r.activityInfo == null || c.getPackageName().equals(r.activityInfo.packageName)) continue;
            Intent i = homeIntent().setComponent(new ComponentName(r.activityInfo.packageName, r.activityInfo.name));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            try { c.startActivity(i); return true; } catch (RuntimeException ignored) { }
        }
        return false;
    }

    private static Intent homeIntent() {
        return new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME);
    }

    private AutoStart() {}
}
