import "server-only";
import { cache } from "react";
import { prisma } from "@/lib/prisma";
import { getRequestStreams } from "@/lib/stream-config";
import { getTicketConfig } from "@/lib/ticket-config";
import { POPUP_CATEGORY_KEYS, type PopupCategoryKey } from "@/lib/notify-popup";
import { operatorCaps, type Operator } from "@/lib/actions/_session";
import { getDesignDefaultAssigneeSetting, resolveDesignDefaultAssignee } from "@/lib/design/default-assignee";
import { POPUP_CATEGORY_SCOPE, resolveBellScope } from "@/lib/notify-scope";

/**
 * ค่าเริ่มต้นของ "หมวดที่เปิดป๊อปอัป/push ไว้" สำหรับผู้ใช้ที่ยังไม่เคยตั้งเอง (popupCustomized=false)
 *
 * - pendingRequests (คำร้อง IT): เปิดให้ staff/admin ทุกคน — คิวหลักที่ทุกคนช่วยกันรับได้
 * - hisPendingRequests / crmPendingRequests: เปิดเฉพาะคนที่เป็นเจ้าของ/สำรองของ stream นั้นจริง
 *   (RequestStream.defaultAssigneeEmail/backupAssigneeEmail ตั้งที่ /settings/service-desk)
 * - designPendingRequests: เปิดเฉพาะผู้รับเรื่องเริ่มต้นของงานกราฟิก (ตั้งที่ /settings/design-work-types)
 *   คนอื่นไปเปิดเองที่ /profile
 */
export async function defaultPopupCategories(email: string, op: Pick<Operator, "isActive" | "isSystemAdmin" | "roleIds">): Promise<PopupCategoryKey[]> {
  if (!op.isActive) return [];
  // ผู้รับเรื่องงานกราฟิกไม่จำเป็นต้องมีสิทธิ์คำร้อง IT — เช็กแยกก่อนด่าน repair:update ด้านล่าง
  // อ่านค่าที่ตั้งไว้ตรง ๆ (query เดียวด้วย primary key) — ฟังก์ชันนี้ถูกเรียกจาก getAlertPulse ทุก 60 วิต่อผู้ใช้
  const designOwner = await getDesignDefaultAssigneeSetting().catch(() => null);
  const design: PopupCategoryKey[] = designOwner?.toLowerCase() === email.toLowerCase() ? ["designPendingRequests"] : [];
  // คิวคำร้อง IT เปิดให้ทุกคนที่รับ/จัดการคำร้องได้ (สิทธิ์ repair:update) — เดิมคือ "ไม่ใช่ viewer"
  if (!(await operatorCaps(op)).has("repair:update")) return design;
  const cats: PopupCategoryKey[] = ["pendingRequests", ...design];
  try {
    const cfg = await getTicketConfig();
    const streams = await getRequestStreams(cfg);
    const e = email.toLowerCase();
    const owns = (code: string) => {
      const s = streams.find((s) => s.code === code);
      if (!s) return false;
      return s.defaultAssigneeEmail?.toLowerCase() === e || s.backupAssigneeEmail?.toLowerCase() === e;
    };
    if (owns("his")) cats.push("hisPendingRequests");
    if (owns("crm")) cats.push("crmPendingRequests");
    if (owns("facility")) cats.push("facilityPendingRequests");
  } catch {
    /* stream lookup ล้มไม่ควรพังทั้งฟังก์ชัน — เหลือแค่ pendingRequests ค่าเริ่มต้น */
  }
  return cats;
}

/**
 * อ่านแถว NotifyState ของอีเมลนี้ — สร้างให้อัตโนมัติถ้ายังไม่มี (clearedAt=now กันของเก่าย้อนมาเด้งรัว)
 * ครอบ React cache(): ต่อหนึ่งคำขอ อ่านครั้งเดียว — getAlertPulse เรียกตรงและเรียกผ่าน effectivePopupCategories ซ้อนกัน
 * (ไม่มีผู้เรียกที่เขียนแถวนี้แล้วอ่านซ้ำในคำขอเดียวกัน — ถ้าจะเพิ่ม ต้องอ่านด้วย prisma ตรง ๆ แทน)
 */
export const getOrCreateNotifyState = cache(async function getOrCreateNotifyState(email: string) {
  const existing = await prisma.notifyState.findUnique({ where: { userEmail: email } });
  if (existing) return existing;
  try {
    return await prisma.notifyState.create({ data: { userEmail: email } });
  } catch {
    // แพ้ race กับ request อื่นที่สร้างพร้อมกัน — อ่านซ้ำ
    const retry = await prisma.notifyState.findUnique({ where: { userEmail: email } });
    if (retry) return retry;
    throw new Error("ไม่สามารถสร้างสถานะแจ้งเตือนได้");
  }
});

/** หมวดที่มีผลจริงสำหรับผู้ใช้คนนี้ (custom ถ้าตั้งเองแล้ว ไม่งั้นใช้ default อัตโนมัติ) */
export async function effectivePopupCategories(email: string, op: Pick<Operator, "isActive" | "isSystemAdmin" | "roleIds">): Promise<PopupCategoryKey[]> {
  const state = await getOrCreateNotifyState(email);
  const cats = state.popupCustomized
    ? state.popupCategories.filter((c): c is PopupCategoryKey => (POPUP_CATEGORY_KEYS as readonly string[]).includes(c))
    : await defaultPopupCategories(email, op);
  // แจ้งเตือนรายคน: ป๊อปอัป/push ไม่เด้งหมวดที่อยู่นอกกลุ่มงานของคนนี้ (src/lib/notify-scope.ts)
  const scope = resolveBellScope({ isSystemAdmin: op.isSystemAdmin, scoped: state.bellScoped, keys: state.bellScope });
  return cats.filter((c) => scope.has(POPUP_CATEGORY_SCOPE[c]));
}

/** ผู้ใช้ทุกคนที่ (จะ) เปิดหมวดนี้ไว้ ณ ขณะนี้ — ใช้ตอนหาปลายทางที่ต้องยิง Web Push
 *  ดึง stream config ครั้งเดียวแล้ววนเช็คเอง (ไม่เรียก defaultPopupCategories ต่อคน — เลี่ยง N+1 query
 *  เพราะฟังก์ชันนี้ถูกเรียกทุกครั้งที่มีคำร้อง/งานใหม่เข้ามา) */
export async function popupRecipientsFor(category: PopupCategoryKey): Promise<string[]> {
  const [users, states, cfg] = await Promise.all([
    prisma.appUser.findMany({
      where: { isActive: true },
      select: { email: true, roleAssignments: { select: { role: { select: { isSystemAdmin: true, capabilities: { where: { capability: "repair:update" }, select: { capability: true } } } } } } },
    }),
    prisma.notifyState.findMany({ select: { userEmail: true, popupCategories: true, popupCustomized: true, bellScope: true, bellScoped: true } }),
    getTicketConfig(),
  ]);
  const streams = await getRequestStreams(cfg).catch(() => []);
  const designOwner = category === "designPendingRequests" ? (await resolveDesignDefaultAssignee().catch(() => null))?.toLowerCase() ?? null : null;
  const stateByEmail = new Map(states.map((s) => [s.userEmail.toLowerCase(), s]));
  const streamOwns = (code: string, email: string) => {
    const s = streams.find((s) => s.code === code);
    if (!s) return false;
    const e = email.toLowerCase();
    return s.defaultAssigneeEmail?.toLowerCase() === e || s.backupAssigneeEmail?.toLowerCase() === e;
  };

  const out: string[] = [];
  for (const u of users) {
    const st = stateByEmail.get(u.email.toLowerCase());
    // นอกกลุ่มงานของคนนี้ = ไม่ส่ง ไม่ว่าจะเปิดหมวดไว้เองหรือเป็นค่าเริ่มต้น (ต้องตรงกับ effectivePopupCategories)
    const scope = resolveBellScope({ isSystemAdmin: u.roleAssignments.some((a) => a.role.isSystemAdmin), scoped: st?.bellScoped ?? false, keys: st?.bellScope ?? [] });
    if (!scope.has(POPUP_CATEGORY_SCOPE[category])) continue;
    if (st?.popupCustomized) {
      if (st.popupCategories.includes(category)) out.push(u.email);
      continue;
    }
    // งานกราฟิก: ค่าเริ่มต้นเปิดให้ผู้รับเรื่องเริ่มต้นคนเดียว (ไม่ผ่านด่านสิทธิ์คำร้อง IT ด้านล่าง)
    if (category === "designPendingRequests") {
      if (designOwner && u.email.toLowerCase() === designOwner) out.push(u.email);
      continue;
    }
    if (!u.roleAssignments.some((a) => a.role.isSystemAdmin || a.role.capabilities.length > 0)) continue;
    const isDefaultOn =
      category === "pendingRequests" ||
      (category === "hisPendingRequests" && streamOwns("his", u.email)) ||
      (category === "crmPendingRequests" && streamOwns("crm", u.email)) ||
      (category === "facilityPendingRequests" && streamOwns("facility", u.email));
    if (isDefaultOn) out.push(u.email);
  }
  return out;
}
