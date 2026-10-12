import type { KpiStatus } from "./compute";

/**
 * ตรรกะของหน้าภาพรวม KPI (/kpi) ที่ไม่แตะฐานข้อมูล — แยกไว้ให้เทสต์ได้
 * ตัวเลขผ่าน/ไม่ผ่านของแต่ละงวดมาจาก loadKpiYear() เสมอ ไฟล์นี้แค่ "จัดเรียงเพื่อแสดง" ห้ามตัดสินผลเอง
 */

/** รหัสบนใบ: ส่วนหน้าของคีย์ (m2_ticket_sla → M2) · ชุดเดิม (legacy_*) ไม่มีรหัส */
export function kpiCode(key: string): string {
  return key.startsWith("legacy_") ? "เก่า" : key.split("_")[0].toUpperCase();
}

export type KpiOverviewCell = {
  month: number;
  /** ชื่องวดเต็ม ("ตุลาคม" / "ไตรมาส 3") และแบบย่อ ("ต.ค.") */
  label: string;
  short: string;
  status: KpiStatus;
  effective: boolean;
  locked: boolean;
  valueText: string | null;
};

export type KpiOverviewRow = {
  id: number;
  key: string;
  code: string;
  name: string;
  role: string;
  cadence: "monthly" | "quarterly" | "yearly";
  targetText: string | null;
  /** ระบบคำนวณให้ (มี autoSourceKey) — ข้อที่ "ยังไม่กรอก" แบบนี้ต้องไปตรวจข้อมูลต้นทาง ไม่ใช่กรอกเลข */
  auto: boolean;
  /** สิ้นสุดบังคับใช้ไปแล้วก่อนเดือนนี้ */
  retired: boolean;
  totalText: string;
  /** ผลตัดสินยอดรวมทั้งปี — เฉพาะ KPI ที่เป้าเป็นรายปี (targetScope: "year") */
  yearStatus: KpiStatus | null;
  cells: KpiOverviewCell[];
};

export type KpiTodo = {
  key: string;
  code: string;
  name: string;
  kind: "fail_streak" | "empty";
  /** ชื่องวดแบบย่อ เรียงตามเวลา */
  periods: string[];
  auto: boolean;
  retired: boolean;
};

/**
 * เรื่องที่ต้องทำต่อของทั้งปี รวมสองแถบของหน้าเดิมเป็นรายการเดียว:
 *  - "ไม่ถึงเป้าติดกัน ≥2 เดือน" — กติกาเดียวกับ getConcerningMetrics() (เฉพาะรายเดือน · สถานะอื่นคั่นกลางตัดสาย)
 *  - "ยังไม่กรอก" — ทุกงวดที่บังคับใช้และถึงกำหนดแล้วแต่ยังไม่มีค่า
 * ชุดปัจจุบันขึ้นก่อนชุดที่สิ้นสุดแล้ว และข้อที่ไม่ถึงเป้าขึ้นก่อนข้อที่ยังไม่กรอก
 */
export function buildKpiTodos(rows: KpiOverviewRow[]): KpiTodo[] {
  const out: (KpiTodo & { weight: number })[] = [];
  for (const r of rows) {
    const cells = r.cells.filter((c) => c.effective).sort((a, b) => a.month - b.month);
    if (r.cadence === "monthly") {
      let streak: KpiOverviewCell[] = [];
      let best: KpiOverviewCell[] = [];
      for (const c of cells) {
        if (c.status === "fail") {
          streak = [...streak, c];
          if (streak.length > best.length) best = streak;
        } else streak = [];
      }
      if (best.length >= 2) {
        out.push({ key: r.key, code: r.code, name: r.name, kind: "fail_streak", periods: best.map((c) => c.short), auto: r.auto, retired: r.retired, weight: r.retired ? 2 : 0 });
      }
    }
    const empty = cells.filter((c) => c.status === "empty");
    if (empty.length > 0) {
      out.push({ key: r.key, code: r.code, name: r.name, kind: "empty", periods: empty.map((c) => c.short), auto: r.auto, retired: r.retired, weight: r.retired ? 3 : 1 });
    }
  }
  return out.sort((a, b) => a.weight - b.weight).map((t) => ({ key: t.key, code: t.code, name: t.name, kind: t.kind, periods: t.periods, auto: t.auto, retired: t.retired }));
}

/** นับสถานะของทุกงวดที่บังคับใช้ — ตัวเลขชุดเดียวกับการ์ดสรุปของหน้าเดิมและ PDF ภาพรวม */
export function countKpiCells(rows: KpiOverviewRow[]): { pass: number; fail: number; empty: number; locked: number } {
  const n = { pass: 0, fail: 0, empty: 0, locked: 0 };
  for (const r of rows) {
    for (const c of r.cells) {
      if (!c.effective) continue;
      if (c.status === "pass") n.pass++;
      else if (c.status === "fail") n.fail++;
      else if (c.status === "empty") n.empty++;
      if (c.locked) n.locked++;
    }
  }
  return n;
}

/** ข้อความของรายการ "ยังไม่กรอก": ไม่เกิน 3 งวดไล่ชื่อ มากกว่านั้นบอกจำนวนกับช่วง */
export function periodsText(periods: string[]): string {
  if (periods.length <= 3) return periods.join(", ");
  return `${periods.length} งวด (${periods[0]}–${periods[periods.length - 1]})`;
}
