import "server-only";
import { prisma } from "@/lib/prisma";
import { getRequestStreams } from "@/lib/stream-config";
import { getTicketConfig } from "@/lib/ticket-config";
import { POPUP_CATEGORY_KEYS, type PopupCategoryKey } from "@/lib/notify-popup";
import { operatorCaps, type Operator } from "@/lib/actions/_session";

/**
 * ค่าเริ่มต้นของ "หมวดที่เปิดป๊อปอัป/push ไว้" สำหรับผู้ใช้ที่ยังไม่เคยตั้งเอง (popupCustomized=false)
 *
 * - pendingRequests (คำร้อง IT): เปิดให้ staff/admin ทุกคน — คิวหลักที่ทุกคนช่วยกันรับได้
 * - hisPendingRequests / crmPendingRequests: เปิดเฉพาะคนที่เป็นเจ้าของ/สำรองของ stream นั้นจริง
 *   (RequestStream.defaultAssigneeEmail/backupAssigneeEmail ตั้งที่ /settings/request-streams)
 * - designPendingRequests: ไม่มีสัญญาณอัตโนมัติ (ไม่มีรายชื่อ "ทีมกราฟิก" เก็บไว้ที่ไหน) ปล่อยปิดไว้ก่อน
 *   ให้แต่ละคนไปเปิดเองที่ /profile
 */
export async function defaultPopupCategories(email: string, op: Pick<Operator, "isActive" | "isSystemAdmin" | "roleIds">): Promise<PopupCategoryKey[]> {
  // คิวคำร้อง IT เปิดให้ทุกคนที่รับ/จัดการคำร้องได้ (สิทธิ์ repair:update) — เดิมคือ "ไม่ใช่ viewer"
  if (!op.isActive || !(await operatorCaps(op)).has("repair:update")) return [];
  const cats: PopupCategoryKey[] = ["pendingRequests"];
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
  } catch {
    /* stream lookup ล้มไม่ควรพังทั้งฟังก์ชัน — เหลือแค่ pendingRequests ค่าเริ่มต้น */
  }
  return cats;
}

/** อ่านแถว NotifyState ของอีเมลนี้ — สร้างให้อัตโนมัติถ้ายังไม่มี (clearedAt=now กันของเก่าย้อนมาเด้งรัว) */
export async function getOrCreateNotifyState(email: string) {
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
}

/** หมวดที่มีผลจริงสำหรับผู้ใช้คนนี้ (custom ถ้าตั้งเองแล้ว ไม่งั้นใช้ default อัตโนมัติ) */
export async function effectivePopupCategories(email: string, op: Pick<Operator, "isActive" | "isSystemAdmin" | "roleIds">): Promise<PopupCategoryKey[]> {
  const state = await getOrCreateNotifyState(email);
  if (state.popupCustomized) {
    return state.popupCategories.filter((c): c is PopupCategoryKey =>
      (POPUP_CATEGORY_KEYS as readonly string[]).includes(c)
    );
  }
  return defaultPopupCategories(email, op);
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
    prisma.notifyState.findMany({ select: { userEmail: true, popupCategories: true, popupCustomized: true } }),
    getTicketConfig(),
  ]);
  const streams = await getRequestStreams(cfg).catch(() => []);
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
    if (st?.popupCustomized) {
      if (st.popupCategories.includes(category)) out.push(u.email);
      continue;
    }
    if (!u.roleAssignments.some((a) => a.role.isSystemAdmin || a.role.capabilities.length > 0)) continue;
    const isDefaultOn =
      category === "pendingRequests" ||
      (category === "hisPendingRequests" && streamOwns("his", u.email)) ||
      (category === "crmPendingRequests" && streamOwns("crm", u.email));
    // designPendingRequests ไม่มี default อัตโนมัติ — ต้องเปิดเองผ่าน popupCustomized เท่านั้น
    if (isDefaultOn) out.push(u.email);
  }
  return out;
}
