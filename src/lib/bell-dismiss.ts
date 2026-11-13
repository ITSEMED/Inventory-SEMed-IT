import type { AlertItem } from "@/lib/alerts";
import type { BellScopeKey } from "@/lib/notify-scope";
import { isRedTier } from "@/lib/utils/alert-throttle";

/**
 * ปุ่ม "ล้าง" ในกระดิ่งแบบรายคน (ผู้ใช้สั่ง 2569-10-16): จำลายนิ้วมือของรายการที่กระดิ่งของคนนี้แสดง/นับอยู่ตอนกด
 * แล้วซ่อนจากกระดิ่งและหักออกจากเลขแดงของคนนี้คนเดียว — ไม่ใช่ระบบ "รับทราบ" (alert_acks ใช้ร่วมทั้งทีมและกระทบ /alerts /today)
 *
 * ลายนิ้วมือ = "<หมวด>:<entityId>:<conditionParts>" — conditionParts เปลี่ยนเมื่อสถานะของรายการเปลี่ยน (เลยกำหนดเพิ่มขั้น ข้อมูล NAS ชุดใหม่หาย ฯลฯ)
 * รายการนั้นจึงกลับมาเตือนเอง · รายการใหม่มีลายนิ้วมือใหม่ = ขึ้นเลขทันที
 *
 * แหล่งของแต่ละกลุ่มงานต้องตรงกับที่ getAlertPulse นับ (redByScope ใน src/lib/actions/alerts.ts) — ไม่งั้นกดล้างแล้วเลขไม่ถึง 0
 * (เช่น คำขอเบิก/ยืมนับในเลขแดงแต่ไม่มีกลุ่มใน popover)
 */
export type BellAlertLists = Record<
  | "pendingRequests" | "hisPendingRequests" | "crmPendingRequests" | "facilityPendingRequests" | "designPendingRequests" | "designOverdue" | "pendingAccessRequests"
  | "overdueRepair" | "dueTodayRepair" | "pmOverdue" | "pmDueToday" | "outOfStock" | "overdueLoan" | "pendingProcurementRequests" | "pendingLoanRequests"
  | "nasDegraded" | "nasOffline" | "nasLowSpace" | "warranty" | "upsBattery" | "sim" | "software" | "componentWarranty" | "ispContract" | "contractExpiring"
  | "noOwner" | "warrantyExpired" | "lowStock" | "pdpaBreachUnreported" | "pdpaRequestDue" | "screenOffline" | "serviceDown" | "domainExpiring",
  AlertItem[]
>;

export const bellFingerprint = (category: string, it: Pick<AlertItem, "entityId" | "conditionParts">): string => `${category}:${it.entityId}:${it.conditionParts}`;

/** หมวดที่เลขแดงของแต่ละกลุ่มงานนับ (ต้องตรงกับ redByScope) — red = เฉพาะที่เข้าเกณฑ์แดงของหมวดนับถอยหลัง */
const COUNTED: Record<Exclude<BellScopeKey, "backlog">, [keyof BellAlertLists, "red"?][]> = {
  it: [["pendingRequests"]], his: [["hisPendingRequests"]], crm: [["crmPendingRequests"]],
  facility: [["facilityPendingRequests"]],
  design: [["designPendingRequests"], ["designOverdue"]], access: [["pendingAccessRequests"]],
  repair: [["overdueRepair"], ["dueTodayRepair"], ["pmOverdue"], ["pmDueToday"]],
  stock: [["outOfStock"], ["overdueLoan"], ["pendingProcurementRequests"], ["pendingLoanRequests"]],
  nas: [["nasDegraded"], ["nasOffline"], ["nasLowSpace"]],
  expiry: [["warranty", "red"], ["upsBattery", "red"], ["sim", "red"]],
  pdpa: [["pdpaBreachUnreported"], ["pdpaRequestDue"]],
  signage: [["screenOffline"]],
  monitor: [["serviceDown"]],
};
/** หมวดที่แสดงใน popover แต่ไม่บวกเลขแดง (ล้างแล้วซ่อนด้วย) */
const SHOWN_ONLY: { k: BellScopeKey; cat: keyof BellAlertLists; tier?: "red" | "later" }[] = [
  { k: "expiry", cat: "software", tier: "red" }, { k: "expiry", cat: "componentWarranty", tier: "red" }, { k: "expiry", cat: "ispContract", tier: "red" }, { k: "expiry", cat: "contractExpiring", tier: "red" }, { k: "expiry", cat: "domainExpiring", tier: "red" }, { k: "backlog", cat: "noOwner" }, { k: "backlog", cat: "warrantyExpired" }, { k: "backlog", cat: "lowStock" }, { k: "backlog", cat: "warranty", tier: "later" }, { k: "backlog", cat: "componentWarranty", tier: "later" }, { k: "backlog", cat: "software", tier: "later" }, { k: "backlog", cat: "ispContract", tier: "later" }, { k: "backlog", cat: "contractExpiring", tier: "later" }, { k: "backlog", cat: "domainExpiring", tier: "later" },
];

const pick = (items: AlertItem[] | undefined, red: number, tier?: "red" | "later") =>
  (items ?? []).filter((x) => (tier === "red" ? isRedTier(x.days, red) : tier === "later" ? !isRedTier(x.days, red) : true));

/** ลายนิ้วมือที่กลุ่มงานนี้นับในเลขแดง (ยังค้างอยู่ตอนนี้) */
/** `red` = policy.redTierDays (เส้นเลขแดง) */
export function countedFingerprints(a: Partial<BellAlertLists>, scope: Exclude<BellScopeKey, "backlog">, red: number): string[] {
  return COUNTED[scope].flatMap(([cat, tier]) => pick(a[cat], red, tier).map((x) => bellFingerprint(cat, x)));
}

/** ทุกลายนิ้วมือที่กระดิ่งของคนนี้นับหรือแสดง — ใช้ตอนกด "ล้าง" */
export function bellFingerprints(a: Partial<BellAlertLists>, scope: Set<BellScopeKey>, red: number): string[] {
  const out: string[] = [];
  for (const k of Object.keys(COUNTED) as Exclude<BellScopeKey, "backlog">[]) if (scope.has(k)) out.push(...countedFingerprints(a, k, red));
  for (const { k, cat, tier } of SHOWN_ONLY) if (scope.has(k)) out.push(...pick(a[cat], red, tier).map((x) => bellFingerprint(cat, x)));
  return [...new Set(out)];
}

/** จำนวนรายการที่ล้างไว้และยังค้างอยู่ ต่อกลุ่มงาน — getAlertPulse หักออกจากเลขแดง */
export function dismissedStillCounted(a: Partial<BellAlertLists>, dismissed: ReadonlySet<string>, red: number): Partial<Record<BellScopeKey, number>> {
  const out: Partial<Record<BellScopeKey, number>> = {};
  if (!dismissed.size) return out;
  for (const k of Object.keys(COUNTED) as Exclude<BellScopeKey, "backlog">[]) out[k] = countedFingerprints(a, k, red).filter((f) => dismissed.has(f)).length;
  return out;
}

/** ตัดรายการที่ล้างไว้ออกจากรายการของหมวดหนึ่ง (popover) */
export const withoutDismissed = (category: string, items: AlertItem[], dismissed: ReadonlySet<string>): AlertItem[] =>
  dismissed.size ? items.filter((x) => !dismissed.has(bellFingerprint(category, x))) : items;

/** เพดานจำนวนลายนิ้วมือที่เก็บต่อคน (กองงานสะสมบางหมวดมีหลายร้อยรายการ) */
export const BELL_DISMISS_MAX = 5000;
