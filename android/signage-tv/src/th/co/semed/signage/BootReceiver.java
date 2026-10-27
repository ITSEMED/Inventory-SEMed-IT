package th.co.semed.signage;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.provider.Settings;

/** ทีวีบูตเสร็จ (หรือแอปถูกอัปเดต) → เริ่มบริการ ซึ่งจะเปิดหน้าเล่นและลองซ้ำหลายรอบ (หน้าแรกของทีวีอาจโหลดทีหลังแล้วบังไว้) */
public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context c, Intent intent) {
        Prefs.log(c, "ได้รับ " + intent.getAction());
        if (!Prefs.autoStart(c)) { Prefs.log(c, "ปิดการเปิดเองไว้ในหน้าตั้งค่า — ไม่ทำอะไร"); return; }
        // อัปเดตแอป ≠ บูต: แค่เริ่มบริการฟัง standby ใหม่ ไม่ดึงหน้าเล่นขึ้นมา
        // (0.1.1 ถือเป็นบูต → ดึงหน้าเล่นทับหน้าตั้งค่าของทีวีซ้ำ ๆ 3 นาทีหลังติดตั้ง ผู้ใช้เจอ 2569-10-27)
        boolean boot = !Intent.ACTION_MY_PACKAGE_REPLACED.equals(intent.getAction());
        Intent svc = new Intent(c, KeepAliveService.class).putExtra(KeepAliveService.EXTRA_BOOT, boot);
        try {
            if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(svc); else c.startService(svc);
        } catch (RuntimeException e) {
            Prefs.log(c, "เริ่มบริการไม่ได้: " + e);
        }
        if (boot) launch(c, "บูต");
    }

    /** เปิดหน้าเล่น — Android 10+ ทำได้เฉพาะเมื่อได้สิทธิ์ "แสดงทับแอปอื่น" (ดูหน้าตั้งค่า) */
    static void launch(Context c, String why) {
        boolean overlay = Build.VERSION.SDK_INT < 23 || Settings.canDrawOverlays(c);
        try {
            Intent i = new Intent(c, MainActivity.class);
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT);
            c.startActivity(i);
            Prefs.log(c, "สั่งเปิดหน้าเล่น (" + why + ") · สิทธิ์แสดงทับ=" + (overlay ? "มี" : "ไม่มี"));
        } catch (RuntimeException e) {
            Prefs.log(c, "สั่งเปิดหน้าเล่นไม่ได้ (" + why + "): " + e);
        }
    }
}
