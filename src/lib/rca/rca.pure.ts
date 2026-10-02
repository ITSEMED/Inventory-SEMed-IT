import type { CapaKind, CapaStatus, RcaStatus } from "@prisma/client";
import { CAPA_SETTLED } from "./status";

/**
 * ตรรกะล้วน (ไม่แตะ Prisma/React/server-only) ของ RCA + CAPA — เทสต์ที่ rca.pure.test.ts
 * ทุกกติกาที่ UI ใช้ปิดปุ่ม/เตือน ต้องถูกบังคับซ้ำฝั่ง server ผ่านฟังก์ชันเหล่านี้ที่เดียวกัน
 * (DESIGN.md §7: ปุ่มเปิดเสมอ + guard ฝั่ง server ข้อความ error อ่านรู้เรื่อง)
 *
 * ผลคืน `string | null` ตามแพทเทิร์น improvement-ideas.pure.ts: string = ข้อความ error, null = ผ่าน
 */

// ── ข้อจำกัดขนาดข้อมูล Json (whys/fishbone) — กันก้อนใหญ่ผิดปกติเข้า DB ─────────────────────────
export const RCA_LIMITS = {
  maxWhys: 10,
  maxFishboneCategories: 12,
  maxCausesPerCategory: 20,
  maxText: 1000,
  maxCategoryName: 60,
} as const;

export type Why = { question: string; answer: string };
export type Fishbone = Record<string, string[]>;

const clip = (s: unknown, n: number): string => (typeof s === "string" ? s.trim().slice(0, n) : "");

/** แปลงค่าที่รับมา (ไม่เชื่อ client) เป็น whys ที่สะอาด — ทิ้งขั้นที่ว่างทั้งคู่ เกินจำนวนตัดทิ้ง */
export function normalizeWhys(input: unknown): Why[] {
  if (!Array.isArray(input)) return [];
  const out: Why[] = [];
  for (const raw of input) {
    if (!raw || typeof raw !== "object") continue;
    const question = clip((raw as Record<string, unknown>).question, RCA_LIMITS.maxText);
    const answer = clip((raw as Record<string, unknown>).answer, RCA_LIMITS.maxText);
    if (!question && !answer) continue;
    out.push({ question, answer });
    if (out.length >= RCA_LIMITS.maxWhys) break;
  }
  return out;
}

/** แปลงก้างปลา: ชื่อหมวดเก็บตามที่ส่งมา ณ ตอนบันทึก · ทิ้งสาเหตุว่าง/หมวดที่ไม่มีสาเหตุเลยก็เก็บไว้ (หมวดที่ตั้งใจคิดแล้วไม่มี) */
export function normalizeFishbone(input: unknown): Fishbone {
  if (!input || typeof input !== "object" || Array.isArray(input)) return {};
  const out: Fishbone = {};
  let n = 0;
  for (const [name, raw] of Object.entries(input as Record<string, unknown>)) {
    const cat = clip(name, RCA_LIMITS.maxCategoryName);
    if (!cat || cat in out) continue;
    const list = Array.isArray(raw) ? raw : [];
    out[cat] = list
      .map((c) => clip(c, RCA_LIMITS.maxText))
      .filter(Boolean)
      .slice(0, RCA_LIMITS.maxCausesPerCategory);
    if (++n >= RCA_LIMITS.maxFishboneCategories) break;
  }
  return out;
}

/** รวมสาเหตุทั้งหมดจากก้างปลา+5 Why เป็นรายการข้อความ — ใช้เป็นตัวเลือก "มาตรการนี้แก้สาเหตุไหน" */
export function listCauses(whys: Why[], fishbone: Fishbone): string[] {
  const out: string[] = [];
  for (const w of whys) if (w.answer) out.push(w.answer);
  for (const [cat, causes] of Object.entries(fishbone)) for (const c of causes) out.push(`${cat}: ${c}`);
  return out;
}

// ── เปลี่ยนสถานะเรื่อง ──────────────────────────────────────────────────────────────────────

export type CaseTransitionInput = {
  from: RcaStatus;
  to: RcaStatus;
  rootCause: string | null;
  /** มาตรการทั้งหมดของเรื่อง (สถานะเท่านั้น) */
  actionStatuses: CapaStatus[];
  /** ผู้กดเป็นแอดมินไหม — ปิดเรื่องได้เฉพาะแอดมิน (ตัดสินใจ 2569-10-02: แอดมิน 2 คน) */
  isAdmin: boolean;
  closeSummary?: string | null;
  /** เหตุผล — บังคับเมื่อถอยขั้น/เปิดซ้ำ/ยกเลิก */
  reason?: string | null;
};

const ALLOWED: Record<RcaStatus, RcaStatus[]> = {
  analyzing: ["actioning", "cancelled"],
  // actioning→analyzing = พบว่าสาเหตุที่ยืนยันไว้ผิด (ถอยขั้น)
  actioning: ["analyzing", "closed", "cancelled"],
  // closed→actioning = เปิดซ้ำ (เช่น ติดตามผลแล้วยังเกิดซ้ำ) · ห้ามกลับไป analyzing ตรง ๆ
  closed: ["actioning"],
  // ยกเลิกแล้วกู้กลับมาวิเคราะห์ใหม่ได้
  cancelled: ["analyzing"],
};

export function assessCaseTransition(i: CaseTransitionInput): string | null {
  const { from, to } = i;
  if (from === to) return "สถานะนี้เป็นสถานะปัจจุบันอยู่แล้ว";
  if (!ALLOWED[from].includes(to)) return "เปลี่ยนสถานะตามนี้ไม่ได้จากขั้นปัจจุบัน";

  const needsReason = (from === "actioning" && to === "analyzing") || from === "closed" || to === "cancelled" || from === "cancelled";
  if (needsReason && !(i.reason ?? "").trim()) return "กรอกเหตุผลของการเปลี่ยนสถานะนี้";

  if (to === "actioning" && from === "analyzing") {
    if (!(i.rootCause ?? "").trim()) return "ยังไม่ได้กรอกสาเหตุราก — กรอกก่อนจึงยืนยันได้";
    const live = i.actionStatuses.filter((s) => s !== "cancelled");
    if (live.length === 0) return "ยังไม่มีมาตรการ — เพิ่มมาตรการแก้ไข/ป้องกันอย่างน้อย 1 ข้อก่อนยืนยันสาเหตุราก";
  }

  if (to === "closed") {
    if (!i.isAdmin) return "ปิดเรื่องได้เฉพาะแอดมิน";
    const unsettled = i.actionStatuses.filter((s) => !CAPA_SETTLED.includes(s)).length;
    if (unsettled > 0) return `ยังมีมาตรการที่ไม่จบ ${unsettled} ข้อ — ต้องตรวจผลแล้ว หรือยกเลิกพร้อมเหตุผล`;
    // ยกเลิกมาตรการทิ้งหมดโดยไม่มีข้อไหนตรวจผลผ่านเลย = ไม่มีหลักฐานว่าแก้ได้จริง
    if (!i.actionStatuses.includes("verified")) return "ต้องมีมาตรการที่ตรวจผลแล้วอย่างน้อย 1 ข้อ จึงปิดเรื่องได้";
    if (!(i.closeSummary ?? "").trim()) return "กรอกสรุปผลการปิดเรื่อง (สาเหตุรากถูกแก้แล้วจริงหรือไม่)";
  }
  return null;
}

/** ยกเลิกเรื่อง → มาตรการที่ยังไม่จบทุกข้อต้องถูกยกเลิกตามใน transaction เดียว (คืนรายการ id ที่ต้องยกเลิก) */
export function actionsToCancelWithCase(actions: { id: number; status: CapaStatus }[]): number[] {
  return actions.filter((a) => a.status !== "verified" && a.status !== "cancelled").map((a) => a.id);
}

// ── เปลี่ยนสถานะมาตรการ ────────────────────────────────────────────────────────────────────

export type ActionTransitionInput = {
  from: CapaStatus;
  to: CapaStatus;
  kind: CapaKind;
  evidenceNote?: string | null;
  attachmentCount?: number;
  successCriteria?: string | null;
  verifyAfterDateKey?: string | null; // yyyy-mm-dd
  todayKey: string; // yyyy-mm-dd เวลาไทย
  note?: string | null; // หมายเหตุตรวจผล / เหตุผลไม่ผ่าน / เหตุผลยกเลิก
  /** ผ่าน/ไม่ผ่าน เมื่อ to = verified หรือ ย้อนกลับ in_progress จาก done_pending_verify */
  caseStatus: RcaStatus;
};

const ACTION_ALLOWED: Record<CapaStatus, CapaStatus[]> = {
  pending: ["in_progress", "cancelled"],
  in_progress: ["done_pending_verify", "cancelled", "pending"],
  done_pending_verify: ["verified", "in_progress", "cancelled"],
  verified: ["in_progress"], // เปิดทบทวนใหม่ได้ (ต้องมีเหตุผล) เช่น พบว่ายังเกิดซ้ำ
  cancelled: ["pending"],
};

export function assessActionTransition(i: ActionTransitionInput): string | null {
  const { from, to } = i;
  if (i.caseStatus === "closed" || i.caseStatus === "cancelled") return "เรื่องนี้ปิดหรือยกเลิกแล้ว — เปิดเรื่องซ้ำก่อนจึงแก้มาตรการได้";
  if (from === to) return "สถานะนี้เป็นสถานะปัจจุบันอยู่แล้ว";
  if (!ACTION_ALLOWED[from].includes(to)) return "เปลี่ยนสถานะมาตรการตามนี้ไม่ได้จากขั้นปัจจุบัน";

  const note = (i.note ?? "").trim();
  if (to === "cancelled" && !note) return "กรอกเหตุผลที่ยกเลิกมาตรการนี้";
  if ((from === "done_pending_verify" && to === "in_progress") && !note) return "กรอกเหตุผลที่ตรวจผลไม่ผ่าน";
  if (from === "verified" && to === "in_progress" && !note) return "กรอกเหตุผลที่เปิดมาตรการนี้ทบทวนใหม่";

  if (to === "done_pending_verify") {
    // หลักฐานว่าทำจริง — ผู้ตรวจ ISO ขอดูเสมอ: หมายเหตุหรือไฟล์แนบอย่างใดอย่างหนึ่ง
    if (!(i.evidenceNote ?? "").trim() && !(i.attachmentCount && i.attachmentCount > 0)) {
      return "ใส่หลักฐานว่าทำจริง — เขียนหมายเหตุหลักฐานหรือแนบไฟล์/รูปอย่างน้อย 1 อย่าง";
    }
  }
  if (to === "verified") {
    if (i.kind === "preventive") {
      if (!(i.successCriteria ?? "").trim()) return "มาตรการป้องกันต้องมีเกณฑ์ว่าอะไรคือ \"ได้ผล\" — กรอกเกณฑ์ก่อนตรวจผล";
      // ตรวจก่อนถึงวันที่กำหนดล่วงหน้าได้ แต่ต้องอธิบายว่าทำไมไม่รอ
      if (i.verifyAfterDateKey && i.todayKey < i.verifyAfterDateKey && !note) {
        return `ยังไม่ถึงวันตรวจผลที่กำหนด (${i.verifyAfterDateKey}) — ถ้าจะตรวจก่อน กรอกหมายเหตุว่าทำไมไม่รอ`;
      }
    }
    if (!note) return "กรอกหมายเหตุผลการตรวจประสิทธิผล";
  }
  return null;
}

/** ข้อมูลมาตรการที่ต้องมีตั้งแต่สร้าง/แก้ — preventive ต้องมีเกณฑ์สำเร็จ + วันตรวจผล */
export function assessActionDraft(i: {
  kind: CapaKind; title: string; ownerEmail: string; dueDateKey: string | null;
  successCriteria?: string | null; verifyAfterDateKey?: string | null;
}): string | null {
  if (!i.title.trim()) return "กรอกชื่อมาตรการ";
  if (!i.ownerEmail.trim()) return "เลือกผู้รับผิดชอบ";
  if (!i.dueDateKey || !/^\d{4}-\d{2}-\d{2}$/.test(i.dueDateKey)) return "ระบุกำหนดเสร็จ";
  if (i.kind === "preventive") {
    if (!(i.successCriteria ?? "").trim()) return "มาตรการป้องกันต้องมีเกณฑ์ที่ถือว่า \"ได้ผล\" (เช่น ไม่เสียซ้ำใน 90 วัน)";
    if (!i.verifyAfterDateKey || !/^\d{4}-\d{2}-\d{2}$/.test(i.verifyAfterDateKey)) return "มาตรการป้องกันต้องกำหนดวันที่ตรวจผล";
    if (i.verifyAfterDateKey < i.dueDateKey) return "วันตรวจผลต้องไม่ก่อนกำหนดเสร็จ";
  }
  return null;
}

/** ตรวจผลตัวเอง (ผู้ตรวจ = เจ้าของมาตรการ) — แสดงป้ายเตือน/บน PDF · derive ล้วน ไม่มีคอลัมน์แยก */
export function isSelfVerified(a: { ownerEmail: string; verifiedByEmail: string | null }): boolean {
  return !!a.verifiedByEmail && a.verifiedByEmail.toLowerCase() === a.ownerEmail.toLowerCase();
}

/** เกินกำหนด = ยังไม่ทำเสร็จ (pending/in_progress) และกำหนดเสร็จผ่านไปแล้ว (เทียบวันที่ไทย) — done_pending_verify ไม่นับ */
export function isCapaOverdue(a: { status: CapaStatus; dueDateKey: string }, todayKey: string): boolean {
  return (a.status === "pending" || a.status === "in_progress") && a.dueDateKey < todayKey;
}

/** รอตรวจประสิทธิผล: ทำเสร็จแล้ว (done_pending_verify) */
export function isAwaitingVerify(a: { status: CapaStatus }): boolean {
  return a.status === "done_pending_verify";
}

/** เพิ่มประวัติเลื่อนกำหนด — คืน array ใหม่ (ไม่แก้ของเดิม) · ไม่เปลี่ยนวันที่ = ไม่เพิ่ม */
export type DueHistoryEntry = { from: string; to: string; byEmail: string; at: string; reason?: string };
export function appendDueHistory(history: unknown, entry: DueHistoryEntry): DueHistoryEntry[] {
  const list = Array.isArray(history) ? (history as DueHistoryEntry[]) : [];
  if (entry.from === entry.to) return list;
  return [...list, entry];
}

// ── "ควรทำ RCA" / เกิดซ้ำหลังปิด ───────────────────────────────────────────────────────────

export type RepairEvent = { assetId: number; dateKey: string; ticketNo: string };

/**
 * เครื่องที่ซ่อมซ้ำ: ≥ minCount ครั้งในช่วง windowDays วันล่าสุด (นับใบซ่อมทั้งเครื่อง+ชิ้นส่วน ไม่รวมใบที่ยกเลิก)
 * และยังไม่มีเรื่อง RCA ที่เปิดอยู่ผูกกับเครื่องนั้น · คืนเรียงจากซ่อมบ่อยสุด
 */
export function findRepeatFailureAssets(
  events: RepairEvent[],
  opts: { todayKey: string; minCount: number; windowDays: number; assetsWithOpenCase: Set<number> },
): { assetId: number; count: number; lastTicketNo: string; lastDateKey: string }[] {
  const since = shiftDateKey(opts.todayKey, -opts.windowDays);
  const byAsset = new Map<number, RepairEvent[]>();
  for (const e of events) {
    if (e.dateKey < since || e.dateKey > opts.todayKey) continue;
    if (opts.assetsWithOpenCase.has(e.assetId)) continue;
    (byAsset.get(e.assetId) ?? byAsset.set(e.assetId, []).get(e.assetId)!).push(e);
  }
  return [...byAsset.entries()]
    .filter(([, list]) => list.length >= opts.minCount)
    .map(([assetId, list]) => {
      const last = [...list].sort((a, b) => b.dateKey.localeCompare(a.dateKey))[0];
      return { assetId, count: list.length, lastTicketNo: last.ticketNo, lastDateKey: last.dateKey };
    })
    .sort((a, b) => b.count - a.count || b.lastDateKey.localeCompare(a.lastDateKey));
}

/** เครื่องที่เคยปิด RCA แล้ว แต่มีใบซ่อมใหม่หลังวันปิด ภายใน watchDays วัน → เกิดซ้ำหลังปิด */
export function findRecurrenceAfterClose(
  closedCases: { caseId: number; assetId: number; closedDateKey: string }[],
  events: RepairEvent[],
  opts: { watchDays: number; todayKey: string },
): { caseId: number; assetId: number; ticketNo: string; dateKey: string }[] {
  const out: { caseId: number; assetId: number; ticketNo: string; dateKey: string }[] = [];
  for (const c of closedCases) {
    const until = shiftDateKey(c.closedDateKey, opts.watchDays);
    const hit = events
      .filter((e) => e.assetId === c.assetId && e.dateKey > c.closedDateKey && e.dateKey <= until && e.dateKey <= opts.todayKey)
      .sort((a, b) => a.dateKey.localeCompare(b.dateKey))[0];
    if (hit) out.push({ caseId: c.caseId, assetId: c.assetId, ticketNo: hit.ticketNo, dateKey: hit.dateKey });
  }
  return out;
}

/** บวก/ลบวันกับ yyyy-mm-dd (คำนวณด้วย UTC ล้วน ไม่ยุ่งเขตเวลา) */
export function shiftDateKey(key: string, days: number): string {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

// ── ตั้งค่า (AppSetting JSON) — ค่าพังต้องใช้ default ไม่ throw ───────────────────────────────

export const DEFAULT_FISHBONE_CATEGORIES = ["คน", "ฮาร์ดแวร์", "ซอฟต์แวร์", "เครือข่าย", "ขั้นตอนการทำงาน", "สภาพแวดล้อม"];

export type RcaSettings = {
  fishboneCategories: string[];
  repeatMinCount: number;
  repeatWindowDays: number;
  recurrenceWatchDays: number;
  /** FMEA: RPN ตั้งแต่ค่านี้ขึ้นไป = ความเสี่ยงสูง ต้องมีมาตรการ */
  fmeaRpnThreshold: number;
};

export const DEFAULT_RCA_SETTINGS: RcaSettings = {
  fishboneCategories: DEFAULT_FISHBONE_CATEGORIES,
  repeatMinCount: 2,
  repeatWindowDays: 180,
  recurrenceWatchDays: 90,
  fmeaRpnThreshold: 200,
};

const clampInt = (v: unknown, min: number, max: number, dflt: number): number => {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : dflt;
};

export function parseRcaSettings(raw: unknown): RcaSettings {
  let o: Record<string, unknown> = {};
  if (typeof raw === "string") {
    try { const p = JSON.parse(raw); if (p && typeof p === "object") o = p as Record<string, unknown>; } catch { /* ใช้ default */ }
  } else if (raw && typeof raw === "object") {
    o = raw as Record<string, unknown>;
  }
  const cats = Array.isArray(o.fishboneCategories)
    ? [...new Set((o.fishboneCategories as unknown[]).map((c) => clip(c, RCA_LIMITS.maxCategoryName)).filter(Boolean))].slice(0, RCA_LIMITS.maxFishboneCategories)
    : [];
  return {
    fishboneCategories: cats.length > 0 ? cats : DEFAULT_FISHBONE_CATEGORIES,
    repeatMinCount: clampInt(o.repeatMinCount, 2, 20, DEFAULT_RCA_SETTINGS.repeatMinCount),
    repeatWindowDays: clampInt(o.repeatWindowDays, 30, 730, DEFAULT_RCA_SETTINGS.repeatWindowDays),
    recurrenceWatchDays: clampInt(o.recurrenceWatchDays, 7, 730, DEFAULT_RCA_SETTINGS.recurrenceWatchDays),
    fmeaRpnThreshold: clampInt(o.fmeaRpnThreshold, 20, 1000, DEFAULT_RCA_SETTINGS.fmeaRpnThreshold),
  };
}
