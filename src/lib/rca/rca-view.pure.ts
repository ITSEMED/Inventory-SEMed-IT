import type { CapaStatus, RcaStatus } from "@prisma/client";
import { CAPA_SETTLED } from "@/lib/rca/status";
import { isCapaOverdue, shiftDateKey } from "@/lib/rca/rca.pure";

/**
 * ตรรกะการแสดงผลของหน้า /rca และ /rca/[caseNo] (ธีม nx) — ขั้นของเรื่อง "ติดอยู่ที่อะไร" คิวมาตรการ แกนเวลาการซ่อม
 * กติกาเปลี่ยนขั้นจริงอยู่ที่ assessCaseTransition()/assessActionTransition() ใน rca.pure.ts (server ใช้ตัดสิน)
 * ไฟล์นี้อ่านเงื่อนไขชุดเดียวกันมาบอกผู้ใช้ล่วงหน้าว่าขาดอะไร — ถ้าแก้กติกาที่นั่น ต้องแก้ caseBlocker()/caseChecklist() ที่นี่คู่กัน
 * (เทสต์ rca-view.pure.test.ts เทียบสองฝั่งให้ตรงกัน) · ไม่แตะ Date ของเครื่อง ใช้ yyyy-mm-dd ที่ server คิดตามเวลาไทยมาแล้ว
 */

/** ขั้นของเรื่องบนกระดาน: เรื่องที่ปิดแล้วแยกเป็น "เฝ้าดูหลังปิด" กับ "พ้นช่วงเฝ้าดู" ตาม recurrenceWatchDays */
export type RcaStage = "analyzing" | "actioning" | "watch" | "settled" | "cancelled";
export const RCA_BOARD_STAGES: Exclude<RcaStage, "cancelled">[] = ["analyzing", "actioning", "watch", "settled"];

/** จำนวนวันระหว่างสองวันที่ (yyyy-mm-dd) — คิดบนปฏิทินล้วน ๆ */
export function daysBetweenKeys(fromKey: string, toKey: string): number {
  const ms = (k: string) => Date.UTC(Number(k.slice(0, 4)), Number(k.slice(5, 7)) - 1, Number(k.slice(8, 10)));
  return Math.round((ms(toKey) - ms(fromKey)) / 86400000);
}

export function caseStage(c: { status: RcaStatus; closedDateKey: string | null }, todayKey: string, watchDays: number): RcaStage {
  if (c.status === "cancelled") return "cancelled";
  if (c.status !== "closed") return c.status;
  // ปิดแล้วแต่ไม่มีวันที่ปิด (ไม่ควรเกิด) ให้ถือว่ายังเฝ้าดูอยู่ ดีกว่าบอกว่าพ้นแล้วทั้งที่ไม่รู้
  if (!c.closedDateKey) return "watch";
  return daysBetweenKeys(c.closedDateKey, todayKey) <= watchDays ? "watch" : "settled";
}

export type BlockerTone = "warn" | "crit" | "info" | "ok" | "muted";
export type CaseBlocker = { text: string; tone: BlockerTone; /** พร้อมไปขั้นถัดไป */ ready: boolean };

export type CaseProgressInput = {
  status: RcaStatus;
  hasRootCause: boolean;
  /** มาตรการที่ไม่ถูกยกเลิก เรียงตามลำดับของเรื่อง */
  actions: { status: CapaStatus; overdue: boolean }[];
  closedDateKey: string | null;
  /** มีใบซ่อมใหม่หลังปิดเรื่อง ภายในช่วงเฝ้าดู */
  recurred: boolean;
};

/** "ติดอยู่ที่อะไร" ของเรื่องหนึ่งเรื่อง — บรรทัดเดียว เรียงตามสิ่งที่ต้องทำก่อน */
export function caseBlocker(c: CaseProgressInput, todayKey: string, watchDays: number): CaseBlocker {
  const live = c.actions;
  if (c.status === "analyzing") {
    if (!c.hasRootCause) return { text: "ยังไม่ได้สรุปสาเหตุราก", tone: "warn", ready: false };
    if (live.length === 0) return { text: "ยังไม่มีมาตรการ ต้องมีอย่างน้อย 1 ข้อ", tone: "warn", ready: false };
    return { text: "พร้อมยืนยันสาเหตุราก", tone: "ok", ready: true };
  }
  if (c.status === "actioning") {
    const late = live.filter((a) => a.overdue).length;
    if (late) return { text: `มาตรการเกินกำหนด ${late} ข้อ`, tone: "crit", ready: false };
    const open = live.filter((a) => a.status === "pending" || a.status === "in_progress").length;
    if (open) return { text: `เหลือ ${open} ข้อยังไม่เสร็จ`, tone: "info", ready: false };
    const awaiting = live.filter((a) => a.status === "done_pending_verify").length;
    if (awaiting) return { text: `รอตรวจผล ${awaiting} ข้อ`, tone: "warn", ready: false };
    if (!live.some((a) => a.status === "verified")) return { text: "ต้องมีมาตรการที่ตรวจผลแล้วอย่างน้อย 1 ข้อ", tone: "warn", ready: false };
    return { text: "พร้อมปิดเรื่อง รอแอดมิน", tone: "ok", ready: true };
  }
  if (c.status === "closed") {
    if (c.recurred) return { text: "เสียอีกครั้งหลังปิดเรื่อง", tone: "crit", ready: false };
    if (!c.closedDateKey) return { text: "ปิดเรื่องแล้ว", tone: "ok", ready: false };
    const day = daysBetweenKeys(c.closedDateKey, todayKey);
    return day <= watchDays
      ? { text: `เฝ้าดูวันที่ ${Math.max(0, day)} จาก ${watchDays}`, tone: "ok", ready: false }
      : { text: `ไม่เกิดซ้ำใน ${watchDays} วัน`, tone: "ok", ready: false };
  }
  return { text: "ยกเลิกแล้ว", tone: "muted", ready: false };
}

export type ChecklistItem = { ok: boolean; text: string; note?: string };

/**
 * สิ่งที่ขั้นถัดไปของเรื่องต้องการ — แสดงในหน้าเรื่องคู่กับปุ่มเปลี่ยนขั้น
 * analyzing → actioning: มีสาเหตุราก + มาตรการอย่างน้อย 1 ข้อ · actioning → closed: มาตรการทุกข้อจบ + มีข้อที่ตรวจผลแล้ว + สรุปผล (กรอกตอนปิด)
 */
export function caseChecklist(c: { status: RcaStatus; hasRootCause: boolean; actionStatuses: CapaStatus[] }): { heading: string; items: ChecklistItem[] } | null {
  if (c.status === "analyzing") {
    const live = c.actionStatuses.filter((s) => s !== "cancelled").length;
    return {
      heading: "จะยืนยันสาเหตุรากได้เมื่อ",
      items: [
        { ok: c.hasRootCause, text: "สรุปสาเหตุรากแล้ว", note: c.hasRootCause ? undefined : "กรอกที่ปลายสายคำถามทำไม แล้วบันทึก" },
        { ok: live > 0, text: "มีมาตรการอย่างน้อย 1 ข้อ", note: live > 0 ? undefined : "เพิ่มได้ที่ สาเหตุ → มาตรการ" },
      ],
    };
  }
  if (c.status === "actioning") {
    const unsettled = c.actionStatuses.filter((s) => !CAPA_SETTLED.includes(s)).length;
    return {
      heading: "จะปิดเรื่องได้เมื่อ",
      items: [
        { ok: unsettled === 0, text: "มาตรการทุกข้อตรวจผลแล้ว หรือยกเลิกพร้อมเหตุผล", note: unsettled ? `เหลืออีก ${unsettled} ข้อ` : undefined },
        { ok: c.actionStatuses.includes("verified"), text: "มีมาตรการที่ตรวจผลแล้วอย่างน้อย 1 ข้อ" },
        { ok: false, text: "เขียนสรุปผลการปิดเรื่อง", note: "กรอกตอนกดปิดเรื่อง" },
      ],
    };
  }
  return null;
}

/** ชนิดช่องของแถบมาตรการ (1 ช่องต่อ 1 ข้อ) */
export type CapaSegment = "verified" | "await" | "late" | "doing" | "todo";
export function capaSegment(a: { status: CapaStatus; overdue: boolean }): CapaSegment {
  if (a.status === "verified") return "verified";
  if (a.status === "done_pending_verify") return "await";
  if (a.overdue) return "late";
  return a.status === "in_progress" ? "doing" : "todo";
}

/** ข้อความสรุปใต้แถบมาตรการ — บอกเรื่องที่ต้องสนใจก่อน (เกินกำหนด → รอตรวจผล → ความคืบหน้า) */
export function capaSummary(actions: { status: CapaStatus; overdue: boolean }[]): { text: string; late: boolean; label: string } {
  const verified = actions.filter((a) => a.status === "verified").length;
  const late = actions.filter((a) => a.overdue).length;
  const awaiting = actions.filter((a) => a.status === "done_pending_verify").length;
  const label = `มาตรการ ${actions.length} ข้อ: ตรวจผลแล้ว ${verified}${awaiting ? ` รอตรวจผล ${awaiting}` : ""}${late ? ` เกินกำหนด ${late}` : ""}`;
  if (late) return { text: `เกินกำหนด ${late} ข้อ`, late: true, label };
  if (awaiting) return { text: `รอตรวจผล ${awaiting} ข้อ`, late: false, label };
  return { text: `ตรวจผลแล้ว ${verified} จาก ${actions.length}`, late: false, label };
}

/** ลำดับของมาตรการในตาราง: งานที่ต้องทำขึ้นก่อน (เกินกำหนด → กำลังทำ/รอเริ่ม → รอตรวจผล → ยกเลิก → ตรวจผลแล้ว) */
export function capaRank(a: { status: CapaStatus; overdue: boolean; caseStatus: RcaStatus }): number {
  if (a.overdue) return 0;
  if (a.caseStatus === "actioning" && (a.status === "pending" || a.status === "in_progress")) return 1;
  if (a.status === "done_pending_verify") return 2;
  return a.status === "verified" ? 4 : 3;
}

/** ข้อความใต้วันกำหนดเสร็จ — งานที่ยังเปิดอยู่บอกว่าเหลือ/เกินกี่วัน งานที่รอตรวจบอกวันที่ตรวจได้ */
export function capaDueNote(a: { status: CapaStatus; dueDateKey: string; caseStatus: RcaStatus }, todayKey: string): { text: string; late: boolean } | null {
  if (a.caseStatus !== "actioning" || (a.status !== "pending" && a.status !== "in_progress")) return null;
  const late = isCapaOverdue(a, todayKey);
  const d = daysBetweenKeys(todayKey, a.dueDateKey);
  return { text: late ? `เกินมา ${-d} วัน` : d === 0 ? "ครบกำหนดวันนี้" : `อีก ${d} วัน`, late };
}

// ── แกนเวลาการซ่อม ────────────────────────────────────────────────────────────

export type AxisMark = { x: number; count: number };

/**
 * ตำแหน่งจุดบนแกนเวลา (0–100) ของวันที่ซ่อมในช่วง fromKey–toKey — วันที่ชิดกันจนจุดซ้อน (ห่างกันไม่ถึง `mergeWithin` %)
 * ถูกรวมเป็นจุดเดียวที่มีจำนวนครั้ง (เจอจริง: ส่งซ่อม 25 และ 26 ส.ค. ดูเป็นครั้งเดียว)
 */
export function axisMarks(dateKeys: string[], fromKey: string, toKey: string, mergeWithin = 5): AxisMark[] {
  const span = Math.max(1, daysBetweenKeys(fromKey, toKey));
  const xs = dateKeys.map((k) => Math.min(100, Math.max(0, (daysBetweenKeys(fromKey, k) / span) * 100))).sort((a, b) => a - b);
  const out: AxisMark[] = [];
  for (const x of xs) {
    const last = out[out.length - 1];
    if (last && x - last.x < mergeWithin) last.count++;
    else out.push({ x, count: 1 });
  }
  return out;
}

/** ช่วงของแกนเวลา: สัญญาณซ่อมซ้ำ = windowDays วันล่าสุดถึงวันนี้ · เกิดซ้ำหลังปิด = วันปิดเรื่องถึงครบช่วงเฝ้าดู */
export function repeatAxisRange(todayKey: string, windowDays: number): { fromKey: string; toKey: string } {
  return { fromKey: shiftDateKey(todayKey, -windowDays), toKey: todayKey };
}
export function recurrenceAxisRange(closedDateKey: string, watchDays: number): { fromKey: string; toKey: string } {
  return { fromKey: closedDateKey, toKey: shiftDateKey(closedDateKey, watchDays) };
}

// ── สาเหตุ → มาตรการ ──────────────────────────────────────────────────────────

export type CauseGroup<T> = { cause: string | null; actions: T[] };

/**
 * จัดมาตรการตามสาเหตุที่มันแก้ (CapaAction.addressesCause เป็นข้อความอิสระ) — กลุ่มเรียงตามลำดับที่มาตรการข้อแรกของกลุ่มปรากฏ
 * มาตรการที่ไม่ได้ระบุสาเหตุอยู่กลุ่มท้าย (cause = null) · `uncovered` = สาเหตุจาก 5 Why/ก้างปลาที่ยังไม่มีมาตรการไหนอ้างถึง
 */
export function groupActionsByCause<T extends { addressesCause: string | null; status: CapaStatus }>(actions: T[], causes: string[]): { groups: CauseGroup<T>[]; uncovered: string[] } {
  const norm = (s: string) => s.trim();
  const groups: CauseGroup<T>[] = [];
  const free: T[] = [];
  for (const a of actions) {
    const cause = a.addressesCause ? norm(a.addressesCause) : "";
    if (!cause) { free.push(a); continue; }
    const g = groups.find((x) => x.cause === cause);
    if (g) g.actions.push(a);
    else groups.push({ cause, actions: [a] });
  }
  if (free.length) groups.push({ cause: null, actions: free });
  // มาตรการที่ยกเลิกแล้วไม่นับว่าสาเหตุนั้นมีมาตรการรองรับ
  const covered = new Set(actions.filter((a) => a.status !== "cancelled" && a.addressesCause).map((a) => norm(a.addressesCause as string)));
  const seen = new Set<string>();
  const uncovered = causes.map(norm).filter((c) => c && !covered.has(c) && !seen.has(c) && seen.add(c));
  return { groups, uncovered };
}
