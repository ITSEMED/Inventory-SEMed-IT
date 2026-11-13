"use server";

import { prisma } from "@/lib/prisma";
import { requireAuth } from "./_session";
import { isPopupCategoryKey, type PopupCategoryKey } from "@/lib/notify-popup";
import { getOrCreateNotifyState, defaultPopupCategories } from "@/lib/notify-preference";
import { getVapidPublicKey, isPushConfigured } from "@/lib/push-vapid";
import { BELL_SCOPE_KEYS, POPUP_CATEGORY_SCOPE, resolveBellScope, type BellScopeKey } from "@/lib/notify-scope";
import { POPUP_CATEGORY_KEYS } from "@/lib/notify-popup";
import { getAlerts } from "@/lib/alerts";
import { BELL_DISMISS_MAX, bellFingerprints, type BellAlertLists } from "@/lib/bell-dismiss";
import { getPolicy } from "@/lib/policy/policy-server";

export type PopupSettings = {
  /** หมวดที่มีผลจริงตอนนี้ (custom ถ้าตั้งเองแล้ว ไม่งั้น default อัตโนมัติ) */
  effective: PopupCategoryKey[];
  /** default อัตโนมัติที่ระบบคำนวณให้ (โชว์เทียบให้ผู้ใช้เห็นว่าอะไรเป็นค่าตั้งต้น) */
  autoDefault: PopupCategoryKey[];
  customized: boolean;
  pushConfigured: boolean;
  vapidPublicKey: string | null;
  pushDeviceCount: number;
  /** หมวดป๊อปอัปที่อยู่ในกลุ่มงานของคนนี้ — หมวดนอกกลุ่มไม่เด้งและไม่ต้องแสดงให้เลือก (src/lib/notify-scope.ts) */
  available: PopupCategoryKey[];
  /** กลุ่มงานที่กระดิ่ง/จุดแดงที่เมนูของคนนี้นับ · ผู้ดูแลระบบเห็นทุกกลุ่มเสมอ แก้ไม่ได้ */
  bellScope: BellScopeKey[];
  isAdmin: boolean;
};

/** ตั้งค่าป๊อปอัป/push ของผู้ใช้ปัจจุบัน — เรียกจากการ์ดใน /profile */
export async function getMyPopupSettings(): Promise<PopupSettings> {
  const op = await requireAuth();
  const email = op.email!;
  const [state, autoDefault, deviceCount] = await Promise.all([
    getOrCreateNotifyState(email),
    defaultPopupCategories(email, op),
    prisma.pushSubscription.count({ where: { userEmail: email } }),
  ]);
  const scope = resolveBellScope({ isSystemAdmin: op.isSystemAdmin, scoped: state.bellScoped, keys: state.bellScope });
  const inScope = (c: PopupCategoryKey) => scope.has(POPUP_CATEGORY_SCOPE[c]);
  const effective = (state.popupCustomized ? state.popupCategories.filter(isPopupCategoryKey) : autoDefault).filter(inScope);
  return {
    available: POPUP_CATEGORY_KEYS.filter(inScope),
    bellScope: BELL_SCOPE_KEYS.filter((k) => scope.has(k)),
    isAdmin: op.isSystemAdmin,
    effective,
    autoDefault,
    customized: state.popupCustomized,
    pushConfigured: isPushConfigured(),
    vapidPublicKey: getVapidPublicKey(),
    pushDeviceCount: deviceCount,
  };
}

/** บันทึกหมวดที่เลือกเอง — จากนี้ไปจะไม่ใช้ default อัตโนมัติอีก (แม้ภายหลังจะถูกตั้งเป็นเจ้าของ stream ใหม่ก็ตาม) */
export async function savePopupCategories(categories: string[]): Promise<void> {
  const op = await requireAuth();
  const clean = categories.filter(isPopupCategoryKey);
  await prisma.notifyState.upsert({
    where: { userEmail: op.email! },
    create: { userEmail: op.email!, popupCategories: clean, popupCustomized: true },
    update: { popupCategories: clean, popupCustomized: true },
  });
}

/** กลับไปใช้ค่าเริ่มต้นอัตโนมัติ (คำนวณจาก role + เจ้าของ stream) แทนค่าที่เคยตั้งเอง */
export async function resetPopupCategoriesToDefault(): Promise<void> {
  const op = await requireAuth();
  await prisma.notifyState.upsert({
    where: { userEmail: op.email! },
    create: { userEmail: op.email! },
    update: { popupCategories: [], popupCustomized: false },
  });
}

/**
 * "ล้างการแจ้งเตือน" ที่กระดิ่ง — sync ทุกเครื่องที่ล็อกอินบัญชีเดียวกันโดยอัตโนมัติ (เขียนลง DB
 * ไม่ใช่ localStorage) รีเซ็ตแค่จุดตัด "อะไรถือว่าใหม่" สำหรับป๊อปอัป/badge เท่านั้น — ไม่ลบ/ไม่ปิดงาน
 * จริงใด ๆ รายการที่ยังต้องทำ (เกินกำหนด/ของหมด ฯลฯ) ยังอยู่ครบที่ /alerts เหมือนเดิมทุกประการ
 */
export async function clearNotifications(): Promise<void> {
  const op = await requireAuth();
  // ล้างรายคน (ผู้ใช้สั่ง 2569-10-16): จำลายนิ้วมือของทุกรายการที่กระดิ่งของคนนี้นับ/แสดงตอนนี้ — ซ่อนจากกระดิ่ง หักออกจากเลขแดง
  // ข้อมูลสด (getAlerts ไม่ผ่านแคช) ให้ตรงกับที่ผู้ใช้เพิ่งเห็น · เขียนทับทั้งชุด (รายการที่ยังค้างและเคยล้างไว้อยู่ในชุดใหม่อยู่แล้ว)
  const [a, state] = await Promise.all([getAlerts(), getOrCreateNotifyState(op.email!)]);
  const scope = resolveBellScope({ isSystemAdmin: op.isSystemAdmin, scoped: state.bellScoped, keys: state.bellScope });
  const bellDismissed = bellFingerprints(a as unknown as Partial<BellAlertLists>, scope, (await getPolicy()).redTierDays).slice(0, BELL_DISMISS_MAX);
  await prisma.notifyState.upsert({
    where: { userEmail: op.email! },
    create: { userEmail: op.email!, bellDismissed },
    update: { clearedAt: new Date(), bellDismissed },
  });
}
