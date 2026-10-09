"use client";

import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { Bell, BellOff, BellRing, Loader2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { getMyPopupSettings, savePopupCategories, resetPopupCategoriesToDefault, type PopupSettings } from "@/lib/actions/notify-popup";
import { subscribePush, unsubscribePush, isEndpointSubscribed } from "@/lib/actions/push-subscriptions";
import { POPUP_CATEGORY_META, type PopupCategoryKey } from "@/lib/notify-popup";
import { saveMyBellScope } from "@/lib/actions/notify-scope";
import { BELL_SCOPE_KEYS, BELL_SCOPE_META, type BellScopeKey } from "@/lib/notify-scope";

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i++) outputArray[i] = rawData.charCodeAt(i);
  return outputArray;
}

type PushStatus = "unsupported" | "checking" | "off" | "on" | "denied";

export function NotificationPreferencesCard() {
  const [settings, setSettings] = useState<PopupSettings | null>(null);
  const [checked, setChecked] = useState<Set<PopupCategoryKey>>(new Set());
  const [scope, setScope] = useState<Set<BellScopeKey>>(new Set());
  const [pushStatus, setPushStatus] = useState<PushStatus>("checking");
  const [pending, startTransition] = useTransition();
  const [pushBusy, setPushBusy] = useState(false);

  useEffect(() => {
    getMyPopupSettings().then((s) => {
      setSettings(s);
      setChecked(new Set(s.effective));
      setScope(new Set(s.bellScope));
    });
  }, []);

  // เช็คสถานะ push ของเบราว์เซอร์นี้จริง ๆ (permission + subscription ที่มีอยู่) — แยกจากการตั้งค่า
  // หมวดป๊อปอัปข้างบนโดยสิ้นเชิง (เปิดหมวดไว้แต่ยังไม่กด "เปิดแจ้งเตือนนอกเว็บ" ก็ยังไม่มี push จริง)
  useEffect(() => {
    (async () => {
      if (typeof window === "undefined" || !("serviceWorker" in navigator) || !("PushManager" in window)) {
        setPushStatus("unsupported");
        return;
      }
      if (Notification.permission === "denied") { setPushStatus("denied"); return; }
      try {
        const reg = await navigator.serviceWorker.register("/sw.js");
        const sub = await reg.pushManager.getSubscription();
        if (sub && (await isEndpointSubscribed(sub.endpoint))) {
          setPushStatus("on");
        } else {
          setPushStatus("off");
        }
      } catch {
        setPushStatus("off");
      }
    })();
  }, []);

  function toggle(key: PopupCategoryKey) {
    setChecked((cur) => {
      const next = new Set(cur);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  }

  function toggleScope(key: BellScopeKey) {
    setScope((cur) => {
      const next = new Set(cur);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  }

  // หมวดป๊อปอัปที่อยู่นอกกลุ่มงานจะไม่เด้ง — โหลดใหม่หลังบันทึกเพื่อให้รายการป๊อปอัปด้านล่างตรงกับกลุ่มงานชุดใหม่
  function saveScope() {
    startTransition(async () => {
      try {
        await saveMyBellScope(BELL_SCOPE_KEYS.filter((k) => scope.has(k)));
        const s = await getMyPopupSettings();
        setSettings(s);
        setChecked(new Set(s.effective));
        setScope(new Set(s.bellScope));
        toast.success("บันทึกหมวดแจ้งเตือนของคุณแล้ว");
      } catch {
        toast.error("บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง");
      }
    });
  }

  function save() {
    startTransition(async () => {
      await savePopupCategories(Array.from(checked));
      toast.success("บันทึกการตั้งค่าแจ้งเตือนแล้ว");
      const s = await getMyPopupSettings();
      setSettings(s);
    });
  }

  function resetDefault() {
    startTransition(async () => {
      await resetPopupCategoriesToDefault();
      const s = await getMyPopupSettings();
      setSettings(s);
      setChecked(new Set(s.effective));
      toast.success("กลับไปใช้ค่าเริ่มต้นอัตโนมัติแล้ว");
    });
  }

  async function enablePush() {
    if (!settings?.pushConfigured || !settings.vapidPublicKey) return;
    setPushBusy(true);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setPushStatus(permission === "denied" ? "denied" : "off");
        return;
      }
      const reg = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(settings.vapidPublicKey) as BufferSource,
        });
      }
      const json = sub.toJSON();
      await subscribePush({
        endpoint: sub.endpoint,
        p256dh: json.keys?.p256dh ?? "",
        auth: json.keys?.auth ?? "",
        userAgent: navigator.userAgent,
      });
      setPushStatus("on");
      const s = await getMyPopupSettings();
      setSettings(s);
      toast.success("เปิดแจ้งเตือนนอกเว็บสำหรับเบราว์เซอร์นี้แล้ว");
    } catch {
      toast.error("เปิดแจ้งเตือนนอกเว็บไม่สำเร็จ ลองใหม่อีกครั้ง");
    } finally {
      setPushBusy(false);
    }
  }

  async function disablePush() {
    setPushBusy(true);
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        await unsubscribePush(sub.endpoint);
        await sub.unsubscribe();
      }
      setPushStatus("off");
      const s = await getMyPopupSettings();
      setSettings(s);
      toast.success("ปิดแจ้งเตือนนอกเว็บสำหรับเบราว์เซอร์นี้แล้ว");
    } catch {
      toast.error("ปิดแจ้งเตือนไม่สำเร็จ");
    } finally {
      setPushBusy(false);
    }
  }

  if (!settings) {
    return (
      <Card className="flex items-center justify-center gap-2 p-6 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> กำลังโหลดการตั้งค่าแจ้งเตือน...
      </Card>
    );
  }

  return (
    <Card className="space-y-4 p-5">
      <div>
        <h3 className="flex items-center gap-2 font-manrope text-sm font-semibold text-foreground">
          <Bell className="h-4 w-4 text-primary" /> การแจ้งเตือน
        </h3>
        <p className="mt-1 text-xs text-muted-foreground">
          หมวดงานที่กระดิ่งและจุดแดงที่เมนูของคุณนับ — หน้าแจ้งเตือนและหน้างานวันนี้ยังแสดงครบทุกหมวดเสมอ
        </p>
      </div>

      {settings.isAdmin ? (
        <p className="text-sm text-muted-foreground">ผู้ดูแลระบบเห็นทุกหมวดเสมอ</p>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {BELL_SCOPE_META.map((m) => (
              <label key={m.key} className="flex items-start gap-2.5 rounded-xl border border-border px-3 py-2.5 text-sm hover:border-primary/30">
                <input
                  type="checkbox"
                  checked={scope.has(m.key)}
                  onChange={() => toggleScope(m.key)}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-primary"
                />
                <span className="min-w-0 flex-1">
                  <span className="block font-medium text-foreground">{m.title}</span>
                  <span className="block text-xs text-muted-foreground">{m.desc}</span>
                </span>
              </label>
            ))}
          </div>
          <div>
            <Button type="button" size="sm" variant="outline" disabled={pending} onClick={saveScope}>
              บันทึกหมวดแจ้งเตือน
            </Button>
          </div>
        </>
      )}

      {settings.available.length > 0 && (
      <div className="space-y-4 border-t border-border pt-4">
      <div>
        <h4 className="text-sm font-semibold text-foreground">ป๊อปอัปกลางจอ</h4>
        <p className="mt-1 text-xs text-muted-foreground">
          เลือกหมวดคำร้อง/งานที่อยากให้เด้งป๊อปอัปกลางจอทันทีที่มีเรื่องใหม่เข้ามา — ค่าเริ่มต้นคำนวณให้
          อัตโนมัติตามสิทธิ์และประเภทคำร้องที่คุณดูแล เลือกเองได้เสมอ
        </p>
      </div>

      <div className="space-y-2">
        {settings.available.map((key) => {
          const meta = POPUP_CATEGORY_META[key];
          const isDefault = settings.autoDefault.includes(key);
          return (
            <label key={key} className="flex items-center gap-2.5 rounded-xl border border-border px-3 py-2.5 text-sm hover:border-primary/30">
              <input
                type="checkbox"
                checked={checked.has(key)}
                onChange={() => toggle(key)}
                className="h-4 w-4 shrink-0 accent-primary"
              />
              <span className="flex-1">
                <span className="font-medium text-foreground">{meta.emoji} {meta.label}</span>
                {isDefault && !settings.customized && (
                  <span className="ml-1.5 text-2xs text-primary/70">(ค่าเริ่มต้นของคุณ)</span>
                )}
              </span>
            </label>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" disabled={pending} onClick={save}>
          บันทึก
        </Button>
        {settings.customized && (
          <Button type="button" size="sm" variant="outline" disabled={pending} onClick={resetDefault}>
            กลับไปใช้ค่าเริ่มต้น
          </Button>
        )}
      </div>
      </div>
      )}

      <div className="border-t border-border pt-4">
        <h4 className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <BellRing className="h-4 w-4 text-primary" /> แจ้งเตือนนอกเว็บ (เบราว์เซอร์นี้)
        </h4>
        <p className="mt-1 text-xs text-muted-foreground">
          เด้งแจ้งเตือนที่มุมจอแบบ Windows/Chrome ได้แม้ปิดแท็บเว็บนี้ไว้ — ต้องเปิดแยกต่างหากทุกเบราว์เซอร์/อุปกรณ์ที่ใช้
        </p>

        {!settings.pushConfigured ? (
          <p className="mt-2 text-xs text-muted-foreground">ระบบยังไม่ได้เปิดใช้ฟีเจอร์นี้ (แอดมินต้องตั้งค่าเซิร์ฟเวอร์ก่อน)</p>
        ) : pushStatus === "unsupported" ? (
          <p className="mt-2 text-xs text-muted-foreground">เบราว์เซอร์นี้ไม่รองรับการแจ้งเตือนนอกเว็บ</p>
        ) : pushStatus === "denied" ? (
          <p className="mt-2 text-xs text-destructive">คุณเคยปฏิเสธสิทธิ์แจ้งเตือนไว้ — ไปเปิดเองที่การตั้งค่าเว็บไซต์ในเบราว์เซอร์</p>
        ) : (
          <div className="mt-2 flex items-center gap-2">
            {pushStatus === "on" ? (
              <Button type="button" size="sm" variant="outline" disabled={pushBusy} onClick={disablePush}>
                {pushBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <BellOff className="h-3.5 w-3.5" />} ปิดแจ้งเตือนนอกเว็บ
              </Button>
            ) : (
              <Button type="button" size="sm" disabled={pushBusy} onClick={enablePush}>
                {pushBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <BellRing className="h-3.5 w-3.5" />} เปิดแจ้งเตือนนอกเว็บ
              </Button>
            )}
            <span className={`text-xs ${pushStatus === "on" ? "text-primary" : "text-muted-foreground"}`}>
              {pushStatus === "on" ? "เปิดอยู่บนเบราว์เซอร์นี้" : "ยังไม่ได้เปิด"}
            </span>
          </div>
        )}
        {settings.pushDeviceCount > 0 && (
          <p className="mt-1.5 text-2xs text-muted-foreground">เปิดไว้ทั้งหมด {settings.pushDeviceCount} เบราว์เซอร์/อุปกรณ์</p>
        )}
      </div>
    </Card>
  );
}
