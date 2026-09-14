"use server";

import { prisma } from "@/lib/prisma";
import { requireAuth } from "./_session";
import { isPopupCategoryKey, type PopupCategoryKey } from "@/lib/notify-popup";
import { getOrCreateNotifyState, defaultPopupCategories } from "@/lib/notify-preference";
import { getVapidPublicKey, isPushConfigured } from "@/lib/push-vapid";

export type PopupSettings = {
  /** หมวดที่มีผลจริงตอนนี้ (custom ถ้าตั้งเองแล้ว ไม่งั้น default อัตโนมัติ) */
  effective: PopupCategoryKey[];
  /** default อัตโนมัติที่ระบบคำนวณให้ (โชว์เทียบให้ผู้ใช้เห็นว่าอะไรเป็นค่าตั้งต้น) */
  autoDefault: PopupCategoryKey[];
  customized: boolean;
  pushConfigured: boolean;
  vapidPublicKey: string | null;
  pushDeviceCount: number;
};

/** ตั้งค่าป๊อปอัป/push ของผู้ใช้ปัจจุบัน — เรียกจากการ์ดใน /profile */
export async function getMyPopupSettings(): Promise<PopupSettings> {
  const op = await requireAuth();
  const email = op.email!;
  const [state, autoDefault, deviceCount] = await Promise.all([
    getOrCreateNotifyState(email),
    defaultPopupCategories(email, op.role),
    prisma.pushSubscription.count({ where: { userEmail: email } }),
  ]);
  const effective = state.popupCustomized
    ? state.popupCategories.filter(isPopupCategoryKey)
    : autoDefault;
  return {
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
  await prisma.notifyState.upsert({
    where: { userEmail: op.email! },
    create: { userEmail: op.email! },
    update: { clearedAt: new Date() },
  });
}
