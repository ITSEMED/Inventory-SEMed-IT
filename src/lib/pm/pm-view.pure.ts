/**
 * ตรรกะการแสดงผลของหน้าแผน PM (/pm) — ไม่แตะ Prisma/React และไม่อ่านนาฬิกาเครื่อง
 * วันที่ทุกตัวเป็น yyyy-mm-dd ที่ server คิดตามเวลาไทยมาแล้ว (ดู thDateKey) · เทสต์ที่ pm-view.pure.test.ts
 *
 * PM = งานที่ IT เดินไปตรวจเองตามรอบ (CONTEXT.md "Maintenance Visit vs PM") หน้าแผนจึงตอบ 3 เรื่อง:
 * ตอนนี้ต้องเดินไปจุดไหน (groupSpots) · ทั้งปีงบวางรอบไว้อย่างไร (fyPct/fyMonthIndex/coverage) · การตรวจเจออะไร (groupFindings)
 * ผลรวมผ่าน/ไม่ผ่านของงานมาจากรายข้อ (evaluateClose ใน pm-item-result.ts) ไฟล์นี้รับผลมาเป็น failed อย่างเดียว
 */

export type PmStatusValue = "pending" | "in_progress" | "done";

/** สถานะของเครื่องหนึ่งเครื่อง: ok ตรวจแล้วผ่าน · bad ตรวจแล้วไม่ผ่าน · live ตรวจค้างไว้ · late เลยกำหนดยังไม่ตรวจ · plan มีแผนรอตรวจ */
export type PmCell = "ok" | "bad" | "live" | "late" | "plan";
export const PM_CELL_LABEL: Record<PmCell, string> = {
  ok: "ตรวจแล้ว ผ่าน", bad: "ตรวจแล้ว ไม่ผ่าน", live: "ตรวจค้างไว้", late: "เลยกำหนด ยังไม่ตรวจ", plan: "มีแผน รอตรวจ",
};

export type PmTone = "ok" | "warn" | "crit" | "info" | "muted";

/** จำนวนวันระหว่างสองวันที่ (yyyy-mm-dd) — คิดบนปฏิทินล้วน ๆ */
export function daysBetweenKeys(fromKey: string, toKey: string): number {
  const ms = (k: string) => Date.UTC(Number(k.slice(0, 4)), Number(k.slice(5, 7)) - 1, Number(k.slice(8, 10)));
  return Math.round((ms(toKey) - ms(fromKey)) / 86400000);
}

const MON_TH = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
/** "2027-01-20" → "20 ม.ค. 70" — จัดรูปจาก key ตรง ๆ ไม่ผ่าน Date จึงไม่ขึ้นกับเขตเวลาของเครื่อง */
export function shortDate(key: string): string {
  return `${Number(key.slice(8, 10))} ${MON_TH[Number(key.slice(5, 7)) - 1]} ${String(Number(key.slice(0, 4)) + 543).slice(2)}`;
}
/** ชื่อเดือนของปีงบตามลำดับ 0 = ต.ค. … 11 = ก.ย. */
export const FY_MONTH_LABELS = [...MON_TH.slice(9), ...MON_TH.slice(0, 9)];

export function cellOf(t: { status: PmStatusValue; failed: boolean; dueKey: string }, todayKey: string): PmCell {
  if (t.status === "done") return t.failed ? "bad" : "ok";
  if (t.status === "in_progress") return "live";
  return t.dueKey < todayKey ? "late" : "plan";
}

// ── ปีงบประมาณ (พ.ศ.) — 1 ต.ค. ของปีก่อนหน้า ถึง 30 ก.ย. ──
export function fiscalYearKeys(fyBE: number): { startKey: string; endKey: string } {
  const greg = fyBE - 543;
  return { startKey: `${greg - 1}-10-01`, endKey: `${greg}-09-30` };
}
export function inFiscalYear(dateKey: string, fyBE: number): boolean {
  const { startKey, endKey } = fiscalYearKeys(fyBE);
  return dateKey >= startKey && dateKey <= endKey;
}
/** ลำดับเดือนในปีงบ 0 = ต.ค. … 11 = ก.ย. · นอกปีงบ = -1 */
export function fyMonthIndex(dateKey: string, fyBE: number): number {
  if (!inFiscalYear(dateKey, fyBE)) return -1;
  return (Number(dateKey.slice(5, 7)) + 2) % 12;
}
/** ตำแหน่งบนแกนปีงบเป็น % (0–100) — วันที่นอกปีงบถูกดันมาชิดขอบ */
export function fyPct(dateKey: string, fyBE: number): number {
  const { startKey, endKey } = fiscalYearKeys(fyBE);
  const span = daysBetweenKeys(startKey, endKey) + 1;
  const p = (daysBetweenKeys(startKey, dateKey) / span) * 100;
  return Math.round(Math.max(0, Math.min(100, p)) * 100) / 100;
}

// ── งานที่รอตรวจ ──
export type OpenTask = { id: number; status: PmStatusValue; dueKey: string; place: string; assignedToName: string | null; batchNo: string | null; answered: number; total: number };

/** ข้อความกำหนดของงานที่ยังไม่ปิด — ใช้ทั้งแถวจุดเดินตรวจและรายเครื่อง */
export function dueText(t: Pick<OpenTask, "status" | "dueKey" | "answered" | "total">, todayKey: string): { tone: PmTone; text: string } {
  const d = daysBetweenKeys(todayKey, t.dueKey);
  if (t.status === "in_progress") return { tone: "info", text: `ตรวจค้างไว้ ${t.answered} จาก ${t.total} ข้อ` };
  if (d < 0) return { tone: "crit", text: `เลยกำหนด ${-d} วัน` };
  if (d === 0) return { tone: "warn", text: "ถึงกำหนดวันนี้" };
  return { tone: d <= 7 ? "warn" : "muted", text: `อีก ${d} วัน` };
}

export type QueueFilter = "all" | "late" | "soon" | "live" | "mine";
export function matchQueue(t: Pick<OpenTask, "status" | "dueKey" | "assignedToName">, f: QueueFilter, todayKey: string, meName: string | null): boolean {
  const d = daysBetweenKeys(todayKey, t.dueKey);
  if (f === "late") return d < 0;
  if (f === "soon") return d >= 0 && d <= 7;
  if (f === "live") return t.status === "in_progress";
  if (f === "mine") return !!meName && t.assignedToName === meName;
  return true;
}

export type WalkSpot<T extends OpenTask> = { place: string; tasks: T[]; late: number; live: number; firstDueKey: string; tone: PmTone; note: string };

/**
 * จัดงานที่รอตรวจเป็น "จุดเดินตรวจ" ตามสถานที่ — จุดที่มีเครื่องเลยกำหนดมากสุดขึ้นก่อน แล้วตามกำหนดใกล้สุด
 * งานในจุดเรียงตามกำหนด (ใกล้สุดก่อน) แล้วตาม id
 */
export function groupSpots<T extends OpenTask>(tasks: T[], todayKey: string): WalkSpot<T>[] {
  const by = new Map<string, T[]>();
  for (const t of tasks) {
    const list = by.get(t.place);
    if (list) list.push(t);
    else by.set(t.place, [t]);
  }
  const spots = [...by.entries()].map(([place, list]) => {
    const sorted = [...list].sort((a, b) => a.dueKey.localeCompare(b.dueKey) || a.id - b.id);
    const late = sorted.filter((t) => t.dueKey < todayKey).length;
    const live = sorted.filter((t) => t.status === "in_progress").length;
    const firstDueKey = sorted[0].dueKey;
    const d = daysBetweenKeys(todayKey, firstDueKey);
    const tone: PmTone = late ? "crit" : d <= 7 ? "warn" : "muted";
    const note = late
      ? `เลยกำหนด ${late} เครื่อง${live ? ` · ตรวจค้างไว้ ${live}` : ""}`
      : live ? `ตรวจค้างไว้ ${live} เครื่อง` : d === 0 ? "ถึงกำหนดวันนี้" : `ถึงกำหนดในอีก ${d} วัน`;
    return { place, tasks: sorted, late, live, firstDueKey, tone, note };
  });
  return spots.sort((a, b) => b.late - a.late || a.firstDueKey.localeCompare(b.firstDueKey) || a.place.localeCompare(b.place, "th"));
}

// ── ความครอบคลุมของปีงบ: เครื่องที่ตั้ง pmRequired ตรวจไปถึงไหน ──
export type CoverageState = PmCell | "none";
export type CoverageDept = { id: number | null; name: string; total: number; done: number; bad: number; wait: number; late: number; none: number };
export type Coverage = { total: number; done: number; bad: number; wait: number; late: number; none: number; depts: CoverageDept[] };

const RANK: Record<PmCell, number> = { ok: 5, bad: 5, live: 4, late: 3, plan: 2 };

/**
 * สถานะของเครื่องหนึ่งในปีงบ จากงาน PM ทุกใบของเครื่องนั้นที่กำหนดอยู่ในปีงบ
 * ตรวจแล้วชนะทุกอย่าง (หลายใบที่ปิดแล้ว เอาใบที่ปิดล่าสุด) รองลงมาคือ ตรวจค้างไว้ → เลยกำหนด → มีแผน
 */
export function assetState(tasks: { status: PmStatusValue; failed: boolean; dueKey: string; doneKey: string | null }[], todayKey: string): CoverageState {
  let best: { cell: PmCell; at: string } | null = null;
  for (const t of tasks) {
    const cell = cellOf(t, todayKey);
    const at = t.doneKey ?? t.dueKey;
    if (!best || RANK[cell] > RANK[best.cell] || (RANK[cell] === RANK[best.cell] && at > best.at)) best = { cell, at };
  }
  return best?.cell ?? "none";
}

export function summarizeCoverage(assets: { deptId: number | null; deptName: string | null; state: CoverageState }[]): Coverage {
  const by = new Map<string, CoverageDept>();
  const total: Coverage = { total: 0, done: 0, bad: 0, wait: 0, late: 0, none: 0, depts: [] };
  for (const a of assets) {
    const key = a.deptId == null ? "-" : String(a.deptId);
    let d = by.get(key);
    if (!d) { d = { id: a.deptId, name: a.deptName ?? "ไม่ระบุแผนก", total: 0, done: 0, bad: 0, wait: 0, late: 0, none: 0 }; by.set(key, d); }
    for (const x of [d, total]) {
      x.total++;
      if (a.state === "ok" || a.state === "bad") x.done++;
      if (a.state === "bad") x.bad++;
      if (a.state === "live" || a.state === "late" || a.state === "plan") x.wait++;
      if (a.state === "late") x.late++;
      if (a.state === "none") x.none++;
    }
  }
  total.depts = [...by.values()].sort((a, b) => b.none - a.none || b.total - a.total || a.name.localeCompare(b.name, "th"));
  return total;
}

// ── สิ่งที่การตรวจพบ: ข้อที่ไม่ผ่าน รวมตามชื่อข้อ ──
export type Finding = { label: string; count: number; withTicket: number };
export function groupFindings(tasks: { failLabels: string[]; ticketNo: string | null }[]): Finding[] {
  const by = new Map<string, Finding>();
  for (const t of tasks) {
    for (const label of new Set(t.failLabels)) {
      let f = by.get(label);
      if (!f) { f = { label, count: 0, withTicket: 0 }; by.set(label, f); }
      f.count++;
      if (t.ticketNo) f.withTicket++;
    }
  }
  return [...by.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, "th"));
}

// ── รอบ PM บนแกนปีงบ ──
export type RoundMark = { done: number; total: number; bad: number; late: number; full: boolean; tone: PmTone; note: string; overdue: boolean };
export function roundMark(cells: PmCell[], dueKey: string, todayKey: string): RoundMark {
  const total = cells.length;
  const done = cells.filter((c) => c === "ok" || c === "bad").length;
  const bad = cells.filter((c) => c === "bad").length;
  const late = cells.filter((c) => c === "late").length;
  const full = total > 0 && done === total;
  const d = daysBetweenKeys(todayKey, dueKey);
  const tone: PmTone = full ? (bad ? "crit" : "ok") : late ? "crit" : d < 0 ? "info" : "muted";
  const note = full
    ? (bad ? `ครบแล้ว · ไม่ผ่าน ${bad}` : "ครบแล้ว ผ่านทุกเครื่อง")
    : late ? `เลยกำหนด ${late} เครื่อง` : d > 0 ? `อีก ${d} วัน` : d === 0 ? "ถึงกำหนดวันนี้" : "กำลังตรวจ";
  return { done, total, bad, late, full, tone, note, overdue: !full && d < 0 };
}
