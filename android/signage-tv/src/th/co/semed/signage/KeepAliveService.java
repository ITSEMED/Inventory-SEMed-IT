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
 * 2) หลังบูต ลองเปิดหน้าเล่นซ้ำหลายรอบ — ทดสอบบน TCL Google TV (Android 14) แล้วพบว่าบูตใหม่จากการถอดปลั๊ก
 *    หน้าเล่นไม่ขึ้น ทั้งที่ตื่นจาก standby ขึ้นปกติ (คาดว่าหน้าแรกของทีวีโหลดทีหลังแล้วบัง)
 */
public class KeepAliveService extends Service {
    static final String EXTRA_BOOT = "boot";
    private static final Object BOOT_TOKEN = new Object();
    private static final String CHANNEL = "signage";
    /** วินาทีหลังบูตที่จะเช็กแล้วดึงหน้าเล่นขึ้นมา ถ้ายังไม่อยู่บนจอ */
    private static final int[] BOOT_RETRY_SEC = {3, 10, 20, 40, 60, 90, 120, 180};
    private final Handler handler = new Handler(Looper.getMainLooper());
    private BroadcastReceiver screenOn;
    private boolean retrying;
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
                if (Prefs.autoStart(c) && !MainActivity.visible) BootReceiver.launch(c, "จอเปิด");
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
        if (intent != null && intent.getBooleanExtra(EXTRA_BOOT, false) && !retrying) {
            retrying = true;
            for (int i = 0; i < BOOT_RETRY_SEC.length; i++) {
                final int n = i + 1, sec = BOOT_RETRY_SEC[i];
                handler.postDelayed(new Runnable() {
                    @Override public void run() {
                        if (!Prefs.autoStart(KeepAliveService.this)) return;
                        // ขึ้นจอได้ครั้งหนึ่งแล้ว = งานหลังบูตจบ — ห้ามดึงกลับถ้าคนกดออกไปใช้อย่างอื่น
                        if (MainActivity.visible || MainActivity.shownSinceBoot) {
                            handler.removeCallbacksAndMessages(BOOT_TOKEN);
                            Prefs.log(KeepAliveService.this, "หน้าเล่นขึ้นจอแล้ว · หยุดลองซ้ำ (" + sec + " วิหลังบูต)");
                            return;
                        }
                        BootReceiver.launch(KeepAliveService.this, "ลองซ้ำครั้งที่ " + n + " · " + sec + " วิหลังบูต");
                    }
                }, BOOT_TOKEN, sec * 1000L);
            }
        }
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        handler.removeCallbacksAndMessages(null);
        if (screenOn != null) unregisterReceiver(screenOn);
        super.onDestroy();
    }

    @Override public IBinder onBind(Intent intent) { return null; }
}
