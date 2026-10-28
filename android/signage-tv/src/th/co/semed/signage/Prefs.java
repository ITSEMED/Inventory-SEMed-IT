package th.co.semed.signage;

import android.content.Context;
import android.content.SharedPreferences;

/** ค่าตั้งของแอป — ลิงก์หน้าเล่น และสวิตช์เปิดเองเมื่อทีวีเปิด */
final class Prefs {
    /** ลิงก์ตั้งต้น = หน้าเล่นระบบจริงบน Vercel (ตั้งแต่ 0.2.0) — เปลี่ยนได้ในหน้าตั้งค่า */
    static final String DEFAULT_URL = "https://inventory-se-med-it.vercel.app/tv";

    private static SharedPreferences sp(Context c) {
        return c.getSharedPreferences("signage", Context.MODE_PRIVATE);
    }

    static String url(Context c) { return sp(c).getString("url", DEFAULT_URL); }
    static void setUrl(Context c, String v) { sp(c).edit().putString("url", v).apply(); }

    /** ออกจากหน้าเล่นไปเกินกี่นาทีแล้วดึงกลับเอง (0 = ปิด) — กันพนักงานเปิด YouTube ทิ้งไว้ */
    static int autoReturnMin(Context c) { return sp(c).getInt("autoReturnMin", 60); }
    static void setAutoReturnMin(Context c, int v) { sp(c).edit().putInt("autoReturnMin", Math.max(0, v)).apply(); }

    static boolean autoStart(Context c) { return sp(c).getBoolean("autoStart", true); }
    static void setAutoStart(Context c, boolean v) { sp(c).edit().putBoolean("autoStart", v).apply(); }

    /** บันทึกเหตุการณ์ 30 บรรทัดล่าสุด (เวลาเครื่อง) — ดูในหน้าตั้งค่า ใช้วินิจฉัยว่าทำไมไม่เปิดเองหลังบูต */
    static synchronized void log(Context c, String msg) {
        // ส่งออก logcat ด้วย — อ่านผ่าน adb ได้ (`adb logcat -s SemedSignage`) เพราะแอปไม่ใช่ debuggable อ่าน prefs ตรงไม่ได้
        android.util.Log.i("SemedSignage", msg);
        String line = new java.text.SimpleDateFormat("dd/MM HH:mm:ss", java.util.Locale.US).format(new java.util.Date()) + "  " + msg;
        String[] old = sp(c).getString("log", "").split("\n");
        StringBuilder b = new StringBuilder(line);
        for (int i = 0, n = 1; i < old.length && n < 30; i++) {
            if (old[i].isEmpty()) continue;
            b.append('\n').append(old[i]);
            n++;
        }
        sp(c).edit().putString("log", b.toString()).commit();
    }
    static String log(Context c) { return sp(c).getString("log", "(ยังไม่มี)"); }

    private Prefs() {}
}
