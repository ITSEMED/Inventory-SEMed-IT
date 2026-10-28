package th.co.semed.signage;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;

/**
 * บริการเบื้องหลัง 2 งาน
 * 1) ฟังจังหวะ "ทีวีตื่นจาก standby" (ACTION_SCREEN_ON) — ทีวีส่วนใหญ่แค่เข้า standby ไม่ได้รีบูต
 *    ACTION_SCREEN_ON ลงทะเบียนใน manifest ไม่ได้ ต้องลงทะเบียนสดจากบริการที่รันค้างอยู่
 * 2) หลังบูตและหลังตื่นจาก standby ตรวจซ้ำหลายรอบแล้วดึงหน้าเล่นกลับขึ้นมาถ้าถูกบัง
 *    log จริงบน TCL G13 (Google TV, Android 14) 2569-10-28: ตื่นจาก standby → หน้าเล่นขึ้น →
 *    อีก 0.4 วิ Google TV เปิดหน้าหลักทับ (launcherx HomeActivity) แล้วหน้าเล่นค้างอยู่ข้างหลัง
 *    0.2.0 สั่งเปิดครั้งเดียวตอนตื่น และหยุดลองซ้ำหลังบูตทันทีที่เคยขึ้นจอแม้เสี้ยววินาที จึงแพ้ทั้งสองทาง
 *    → หยุดเมื่อหน้าเล่นอยู่บนจอต่อเนื่อง SETTLED_MS หรือคนกดรีโมท/กดออกเอง (MainActivity.userActedAt)
 */
public class KeepAliveService extends Service {
    static final String EXTRA_BOOT = "boot";
    private static final Object PULL_TOKEN = new Object();
    private static final String CHANNEL = "signage";
    /** วินาทีหลังจังหวะเริ่ม (บูต/ตื่น) ที่จะเช็กแล้วดึงหน้าเล่นขึ้นมา ถ้ายังไม่อยู่บนจอ */
    private static final int[] RETRY_SEC = {1, 3, 6, 10, 20, 40, 60, 90, 120, 180};
    /** หน้าเล่นอยู่บนจอต่อเนื่องนานเท่านี้ = ขึ้นจอแล้วจริง ไม่ถูกบังแล้ว */
    private static final long SETTLED_MS = 8_000L;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private BroadcastReceiver screenOn;
    /** ทุก 1 นาที: ออกจากหน้าเล่นไปเกิน autoReturnMin นาที → ดึงกลับ (ทำได้เพราะเป็นหน้าแรกของทีวี หรือมีสิทธิ์แสดงทับ) */
    private final Runnable autoReturn = new Runnable() {
        @Override public void run() {
            int min = Prefs.autoReturnMin(KeepAliveService.this);
            if (min > 0 && !MainActivity.visible && MainActivity.leftAt > 0
                    && System.currentTimeMillis() - MainActivity.leftAt > min * 60_000L) {
                MainActivity.leftAt = System.currentTimeMillis(); // ไม่ยิงซ้ำทุกนาทีถ้าถูกบล็อก
                BootReceiver.launch(KeepAliveService.this, "ออกจากหน้าเล่นเกิน " + min + " นาที");
            }
            handler.postDelayed(this, 60_000L);
        }
    };

    @Override
    public void onCreate() {
        super.onCreate();
        startForeground(1, buildNotification());
        screenOn = new BroadcastReceiver() {
            @Override public void onReceive(Context c, Intent i) {
                Prefs.log(c, "ได้รับ " + i.getAction());
                if (!Prefs.autoStart(c)) return;
                if (!MainActivity.visible) BootReceiver.launch(c, "จอเปิด");
                // USER_PRESENT ตามมาหลัง SCREEN_ON ในการตื่นครั้งเดียวกัน — เริ่มนับใหม่ก็ได้ผลเหมือนกัน
                pullUp("ตื่นจาก standby");
            }
        };
        IntentFilter f = new IntentFilter(Intent.ACTION_SCREEN_ON);
        f.addAction(Intent.ACTION_USER_PRESENT);
        registerReceiver(screenOn, f);
        handler.postDelayed(autoReturn, 60_000L);
    }

    private Notification buildNotification() {
        Notification.Builder b;
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            nm.createNotificationChannel(new NotificationChannel(CHANNEL, "จอประชาสัมพันธ์", NotificationManager.IMPORTANCE_MIN));
            b = new Notification.Builder(this, CHANNEL);
        } else {
            b = new Notification.Builder(this);
        }
        return b.setContentTitle("SEMed Signage").setContentText("พร้อมเปิดหน้าเล่นเมื่อทีวีเปิด")
                .setSmallIcon(android.R.drawable.ic_media_play).setOngoing(true).build();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        // บริการถูกสั่งเริ่มซ้ำได้หลายทาง (MainActivity.onCreate ทุกครั้ง) — นับเฉพาะครั้งที่มาจากบูต
        if (intent != null && intent.getBooleanExtra(EXTRA_BOOT, false)) pullUp("บูต");
        return START_STICKY;
    }

    /**
     * ตรวจตาม RETRY_SEC แล้วดึงหน้าเล่นขึ้นมาถ้าถูกบัง — เรียกซ้ำ = ยกเลิกชุดเก่าแล้วเริ่มนับใหม่
     * หยุดเมื่อ: อยู่บนจอต่อเนื่อง SETTLED_MS · คนกดรีโมท/กดออกเองหลังจังหวะเริ่ม · ปิดการเปิดเองในหน้าตั้งค่า
     */
    private void pullUp(final String why) {
        handler.removeCallbacksAndMessages(PULL_TOKEN);
        final long startedAt = System.currentTimeMillis();
        for (int i = 0; i < RETRY_SEC.length; i++) {
            final int n = i + 1, sec = RETRY_SEC[i];
            handler.postDelayed(new Runnable() {
                @Override public void run() {
                    Context c = KeepAliveService.this;
                    if (!Prefs.autoStart(c)) { handler.removeCallbacksAndMessages(PULL_TOKEN); return; }
                    if (MainActivity.userActedAt > startedAt) {
                        handler.removeCallbacksAndMessages(PULL_TOKEN);
                        Prefs.log(c, "มีคนกดรีโมท/ออกเอง · หยุดดึงหน้าเล่น (" + why + " +" + sec + " วิ)");
                        return;
                    }
                    if (MainActivity.visible && System.currentTimeMillis() - MainActivity.visibleSince >= SETTLED_MS) {
                        handler.removeCallbacksAndMessages(PULL_TOKEN);
                        Prefs.log(c, "หน้าเล่นอยู่บนจอแล้ว · หยุดลองซ้ำ (" + why + " +" + sec + " วิ)");
                        return;
                    }
                    if (!MainActivity.visible) BootReceiver.launch(c, "ลองซ้ำครั้งที่ " + n + " · " + why + " +" + sec + " วิ");
                }
            }, PULL_TOKEN, sec * 1000L);
        }
    }

    @Override
    public void onDestroy() {
        handler.removeCallbacksAndMessages(null);
        if (screenOn != null) unregisterReceiver(screenOn);
        super.onDestroy();
    }

    @Override public IBinder onBind(Intent intent) { return null; }
}
