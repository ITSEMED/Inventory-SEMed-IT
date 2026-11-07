import { ALERT_CATEGORIES, type AlertCategoryKey, type AlertSeverity } from "@/lib/alerts/registry";

/**
 * ลำดับและสีของกลุ่มใน "ต้องทำวันนี้" ของกระดิ่ง (UX กลุ่ม ก. ข้อ 3 — 2569-11-07)
 *
 * เดิมสีของแต่ละกลุ่มตั้งเองในโค้ดกระดิ่ง (คำขอสิทธิ์รออนุมัติเป็นสีแดงเท่ากับ NAS RAID เสีย) และเรียงตามลำดับที่เขียน
 * — เรื่องเสียหาย/เลยกำหนดจมอยู่ใต้งานรอรับ ตอนนี้ระดับมาจาก `severity` ใน registry ที่เดียว:
 *   critical → ขึ้นส่วน "ด่วน" บนสุด สีแดง · warning → อำพัน · info → ฟ้า
 * เลขแดงบนกระดิ่งไม่เปลี่ยน (ยังนับทุกกลุ่มใน "ต้องทำวันนี้") — เปลี่ยนแค่ลำดับ ป้าย และสี
 *
 * กลุ่มที่ไม่อยู่ในแผนที่นี้ (เช่น "ประกัน / SIM / แบต UPS ใกล้หมด" ที่รวมหลายหมวด) คงสีเดิมและไม่ขึ้นส่วนด่วน
 */
export const BELL_GROUP_CATEGORY: Record<string, AlertCategoryKey> = {
  requests: "pendingRequests", hisRequests: "hisPendingRequests", crmRequests: "crmPendingRequests",
  facilityRequests: "facilityPendingRequests", accessRequests: "pendingAccessRequests",
  designPending: "designPendingRequests", designOverdue: "designOverdue",
  repair: "overdueRepair", repairToday: "dueTodayRepair", loan: "overdueLoan",
  pm: "pmOverdue", pmToday: "pmDueToday", outofstock: "outOfStock",
  nasDegraded: "nasDegraded", nasOffline: "nasOffline", nasLowSpace: "nasLowSpace",
  screenOffline: "screenOffline", pdpaBreach: "pdpaBreachUnreported", pdpaRequest: "pdpaRequestDue",
};

const SEVERITY = new Map(ALERT_CATEGORIES.map((c) => [c.key, c.severity] as const));
const TONE: Record<AlertSeverity, "red" | "amber" | "sky"> = { critical: "red", warning: "amber", info: "sky" };

type RankableGroup = { key: string; tier: "today" | "backlog"; tone: "red" | "amber" | "sky" | "slate"; urgent?: boolean };

/** ใส่ urgent + สีตามระดับให้กลุ่ม "ต้องทำวันนี้" แล้วเลื่อนกลุ่มด่วนขึ้นก่อน (ลำดับเดิมภายในแต่ละส่วนคงไว้) · กองสะสมไม่แตะ */
export function rankBellGroups<G extends RankableGroup>(groups: G[]): G[] {
  const ranked = groups.map((g) => {
    if (g.tier !== "today") return g;
    const cat = BELL_GROUP_CATEGORY[g.key];
    const sev = cat ? SEVERITY.get(cat) : undefined;
    return sev ? { ...g, tone: TONE[sev], urgent: sev === "critical" } : g;
  });
  const today = ranked.filter((g) => g.tier === "today");
  return [...today.filter((g) => g.urgent), ...today.filter((g) => !g.urgent), ...ranked.filter((g) => g.tier !== "today")];
}
