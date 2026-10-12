"use client";

import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { Lock } from "lucide-react";
import { getMyPopupSettings, savePopupCategories, resetPopupCategoriesToDefault, type PopupSettings } from "@/lib/actions/notify-popup";
import { subscribePush, unsubscribePush, isEndpointSubscribed } from "@/lib/actions/push-subscriptions";
import { POPUP_CATEGORY_META, type PopupCategoryKey } from "@/lib/notify-popup";
import { saveMyBellScope } from "@/lib/actions/notify-scope";
import { BELL_SCOPE_KEYS, BELL_SCOPE_META, type BellScopeKey } from "@/lib/notify-scope";
import { NxSwitchRow } from "./nx-switch-row";

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i++) outputArray[i] = rawData.charCodeAt(i);
  return outputArray;
}

type PushStatus = "unsupported" | "checking" | "off" | "on" | "denied";

/**
 * การแจ้งเตือนของตัวเอง (ธีม nx) — แบบที่อนุมัติ: docs/mockups/profile-nx-minimal.html
 * 3 ชั้น: กระดิ่ง/จุดแดงที่เมนู (กลุ่มงาน) · ป๊อปอัปกลางจอ · แจ้งเตือนนอกเว็บของเบราว์เซอร์นี้
 * สวิตช์ทุกตัวบันทึกทันทีที่กด (ผู้ใช้เลือก 2569-10-12 — เดิมมีปุ่มบันทึกแยก 2 ปุ่ม)
 */
export function NotificationPreferencesCard() {
  const [settings, setSettings] = useState<PopupSettings | null>(null);
  const [checked, setChecked] = useState<Set<PopupCategoryKey>>(new Set());
  const [scope, setScope] = useState<Set<BellScopeKey>>(new Set());
  const [pushStatus, setPushStatus] = useState<PushStatus>("checking");
  const [pending, startTransition] = useTransition();
  const [pushBusy, setPushBusy] = useState(false);
  const [saved, setSaved] = useState(false);

  function apply(s: PopupSettings) {
    setSettings(s);
    setChecked(new Set(s.effective));
    setScope(new Set(s.bellScope));
  }

  useEffect(() => {
    getMyPopupSettings().then(apply);
  }, []);

  // เช็คสถานะ push ของเบราว์เซอร์นี้จริง ๆ (permission + subscription ที่มีอยู่) — แยกจากการตั้งค่า
  // หมวดป๊อปอัปข้างบนโดยสิ้นเชิง (เปิดหมวดไว้แต่ยังไม่เปิดสวิตช์นอกเว็บ ก็ยังไม่มี push จริง)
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
        setPushStatus(sub && (await isEndpointSubscribed(sub.endpoint)) ? "on" : "off");
      } catch {
        setPushStatus("off");
      }
    })();
  }, []);

  /** บันทึกแล้วโหลดค่าจริงกลับมาเสมอ — บันทึกไม่สำเร็จสวิตช์จะกลับไปตามค่าในระบบ */
  function commit(work: () => Promise<void>) {
    setSaved(false);
    startTransition(async () => {
      try {
        await work();
        setSaved(true);
      } catch {
        toast.error("บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง");
      }
      apply(await getMyPopupSettings());
    });
  }

  // หมวดป๊อปอัปที่อยู่นอกกลุ่มงานจะไม่เด้ง — รายการป๊อปอัปด้านล่างเปลี่ยนตามกลุ่มงานชุดใหม่หลังบันทึก
  function toggleScope(key: BellScopeKey) {
    if (pending) return;
    const next = new Set(scope);
    if (next.has(key)) next.delete(key); else next.add(key);
    setScope(next);
    commit(() => saveMyBellScope(BELL_SCOPE_KEYS.filter((k) => next.has(k))));
  }

  function togglePopup(key: PopupCategoryKey) {
    if (pending) return;
    const next = new Set(checked);
    if (next.has(key)) next.delete(key); else next.add(key);
    setChecked(next);
    commit(() => savePopupCategories(Array.from(next)));
  }

  function resetDefault() {
    if (pending) return;
    commit(() => resetPopupCategoriesToDefault());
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
      setSettings(await getMyPopupSettings());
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
      setSettings(await getMyPopupSettings());
      toast.success("ปิดแจ้งเตือนนอกเว็บสำหรับเบราว์เซอร์นี้แล้ว");
    } catch {
      toast.error("ปิดแจ้งเตือนไม่สำเร็จ");
    } finally {
      setPushBusy(false);
    }
  }

  if (!settings) {
    return <section className="nx-card nx-still nxme-sec nxme-skel" aria-busy="true" aria-label="กำลังโหลดการตั้งค่าแจ้งเตือน" />;
  }

  const devices = settings.pushDeviceCount > 0 ? ` · เปิดไว้ทั้งหมด ${settings.pushDeviceCount} เครื่อง` : "";
  const pushOff =
    !settings.pushConfigured ? "ระบบยังไม่ได้เปิดใช้ ผู้ดูแลระบบต้องตั้งค่าเซิร์ฟเวอร์ก่อน"
    : pushStatus === "unsupported" ? "เบราว์เซอร์นี้ไม่รองรับการแจ้งเตือนนอกเว็บ"
    : pushStatus === "denied" ? "คุณเคยปฏิเสธสิทธิ์แจ้งเตือนไว้ ไปเปิดเองที่การตั้งค่าเว็บไซต์ในเบราว์เซอร์"
    : pushStatus === "checking" ? "กำลังตรวจสถานะของเบราว์เซอร์นี้"
    : null;

  return (
    <section className="nx-card nx-still nxme-sec" aria-label="การแจ้งเตือน">
      <div className="nxme-sh">
        <h2>การแจ้งเตือน</h2>
        <p className="nxme-note">หน้าแจ้งเตือนและหน้างานประจำวันแสดงครบทุกหมวดเสมอ ตรงนี้ตั้งเฉพาะสิ่งที่เรียกคุณ</p>
      </div>

      <div className="nxme-sub" style={{ borderTop: 0, paddingTop: 0 }}>
        <div className="nxme-subh">
          <h3>กระดิ่งและจุดแดงที่เมนู</h3>
          <span className="nxme-stat" role="status">{pending ? "กำลังบันทึก" : saved ? "บันทึกแล้ว" : ""}</span>
        </div>
        {settings.isAdmin ? (
          <div className="nxme-lock"><Lock aria-hidden="true" />ผู้ดูแลระบบเห็นทุกหมวดเสมอ ปิดไม่ได้</div>
        ) : (
          <div className="nxme-rows">
            {BELL_SCOPE_META.map((m) => (
              <NxSwitchRow key={m.key} checked={scope.has(m.key)} onToggle={() => toggleScope(m.key)} label={m.title} desc={m.desc} />
            ))}
          </div>
        )}
      </div>

      {settings.available.length > 0 && (
        <div className="nxme-sub">
          <div className="nxme-subh">
            <h3>ป๊อปอัปกลางจอเมื่อมีเรื่องใหม่</h3>
            {settings.customized && (
              <button type="button" className="nxme-link" onClick={resetDefault}>กลับไปใช้ค่าเริ่มต้น</button>
            )}
          </div>
          <div className="nxme-rows">
            {settings.available.map((key) => (
              <NxSwitchRow
                key={key}
                checked={checked.has(key)}
                onToggle={() => togglePopup(key)}
                label={POPUP_CATEGORY_META[key].label}
                tag={settings.autoDefault.includes(key) && !settings.customized ? "ค่าเริ่มต้นของคุณ" : undefined}
              />
            ))}
          </div>
        </div>
      )}

      <div className="nxme-sub">
        <div className="nxme-subh"><h3>แจ้งเตือนนอกเว็บ บนเบราว์เซอร์นี้</h3></div>
        <div className="nxme-rows one">
          <NxSwitchRow
            checked={pushOff === null && pushStatus === "on"}
            disabled={pushOff !== null || pushBusy}
            onToggle={() => (pushStatus === "on" ? disablePush() : enablePush())}
            label="เด้งที่มุมจอแม้ปิดแท็บนี้ไว้"
            desc={pushOff ?? (pushStatus === "on" ? `เปิดอยู่บนเบราว์เซอร์นี้${devices}` : `ยังไม่ได้เปิด · ต้องเปิดแยกทุกเบราว์เซอร์และทุกเครื่องที่ใช้${devices}`)}
          />
        </div>
      </div>
    </section>
  );
}
