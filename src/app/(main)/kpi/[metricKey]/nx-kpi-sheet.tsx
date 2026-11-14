"use client";

import * as React from "react";
import Link from "@/components/ui/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, ChevronLeft, FileDown, Lock, LockOpen, Pencil, Presentation, Sparkles } from "lucide-react";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "@/components/repairs/nx-repair-report.css";
import "@/components/kpi/nx-kpi.css";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useConfirm, usePrompt } from "@/components/ui/use-confirm";
import { KPI_STATUS_META } from "@/components/kpi/kpi-status";
import { NxKpiChart, type NxKpiPoint } from "@/components/kpi/nx-kpi-chart";
import { Status } from "@/components/kpi/nx-kpi-parts";
import { saveKpiEntry, saveKpiNote, lockKpiPeriod, unlockKpiPeriod, updateKpiMetric } from "@/lib/actions/kpi";
import { generateKpiNoteDraft } from "@/lib/actions/kpi-ai";
import { getKpiPeriodRecords } from "@/lib/actions/kpi-records";
import { formatKpiValue, type KpiRecord, type KpiStatus } from "@/lib/kpi/compute";
import { periodLabel, type KpiCadence, type KpiUnit } from "@/lib/kpi/definitions";
import { KpiExportButtons } from "./export-buttons";
import { KpiRecordsTable } from "./kpi-records-table";
import { NX_DLG } from "@/styles/nx-fonts";

export type PeriodRow = {
  month: number;
  inputs: Record<string, number | null>;
  value: number | null;
  status: KpiStatus;
  reason?: string;
  autoKeys?: string[];
  extras?: { key: string; label: string; value: number; hint?: string }[];
  /** จำนวนรายการที่ประกอบเป็นตัวเลขงวดนี้ — เฉพาะ KPI อัตโนมัติที่มี recordColumns (M2/M3/P1/G1/G3/Y1) รายการเต็มโหลดตอนเลือกงวด */
  recordCount: number;
  effective: boolean;
  locked: boolean;
  lockedAt: string | null;
  /** ปลดล็อกแล้วแต่ยังไม่ถูกล็อกซ้ำ — ล้างทิ้งทันทีที่ล็อกซ้ำ (ของถาวรอยู่ที่ /logs) */
  unlockedReason: string | null;
  unlockedBy: string | null;
  note: {
    verifierName: string | null;
    reasonNotMet: string | null;
    rootCause: string | null;
    correctiveAction: string | null;
    owner: string | null;
    dueDate: string | null;
    fixStatus: string | null;
    remark: string | null;
  } | null;
};

export type SheetMetric = {
  id: number;
  key: string;
  code: string;
  name: string;
  cadence: KpiCadence;
  unit: KpiUnit;
  indicator: string | null;
  targetText: string | null;
  targetValue: number | null;
  direction: "higher" | "lower";
  inputs: { key: string; label: string }[];
  /** รูปแบบกราฟ: ratio = แท่งตัวเศษ/ตัวหาร + เส้น % · bars = จำนวนนับ · line = ค่าเดี่ยวอื่น ๆ */
  chartKind: "ratio" | "bars" | "line";
  numeratorKey: string | null;
  denominatorKey: string | null;
  /** คำอธิบายแหล่งข้อมูลอัตโนมัติ — null = กรอกมือทั้งข้อ */
  sourceDescription: string | null;
  /** M1 (onboarding_ontime) เท่านั้นที่มีเกณฑ์วันทำการให้แก้ */
  onboardingWindowDays: number | null | undefined;
};

type RecordsLoaded = { columns: string[]; records: KpiRecord[]; locked: boolean; lockedValue: number | null; liveValue: number | null };
type SaveState = "saving" | "saved" | "error";

const CADENCE_LABEL = { monthly: "ทุกเดือน", quarterly: "ทุกไตรมาส", yearly: "ทุกสิ้นปี" } as const;
/** คำสั้นของรางงวด (ช่องกว้าง ~55px) — ข้อความเต็มของสถานะยังมาจาก KPI_STATUS_META ทุกที่ รวม aria-label ของปุ่มนี้ */
const RAIL_WORD: Record<KpiStatus, string> = {
  pass: "ถึงเป้า", fail: "ไม่ถึง", empty: "ค้างกรอก", annual_target: "นับเข้าปี", no_target: "บันทึก", unavailable: "ไม่มีผล", future: "ยังไม่ถึง", not_effective: "ไม่ใช้",
};
const OUTCOME_ORDER: Record<KpiRecord["outcome"], number> = { missed: 0, excluded: 1, counted: 2 };

/** ผลรวมของช่องค่าดิบ — key รับหลายช่องคั่นด้วย "+" · ช่องใดว่างทั้งหมด = null */
function sumKeys(inputs: Record<string, number | null>, keys: string | null): number | null {
  if (!keys) return null;
  let sum = 0, seen = false;
  for (const k of keys.split("+")) {
    const v = inputs[k.trim()];
    if (v != null) { sum += v; seen = true; }
  }
  return seen ? sum : null;
}

/**
 * ใบ KPI รายตัว (/kpi/[metricKey]) — แบบ B "กระดานงวด" ธีม nx: รางงวด → แผงของงวดเดียว (ตัวเลข + รายการที่นับ | คำอธิบาย)
 *
 * กติกาที่ตกลงกับผู้ใช้ตั้งแต่หน้าเดิม (2569-09-02) ยังอยู่ครบ:
 *  - บันทึกอัตโนมัติเมื่อออกจากช่อง ไม่มีปุ่มบันทึกก้อนเดียวท้ายหน้า · วางจาก Excel ได้ (หลายช่อง/หลายงวด)
 *  - ช่องที่ระบบคำนวณให้อ่านอย่างเดียว ไม่ให้แก้มือทับจนตัวเลขสองแหล่งขัดกัน
 *  - ล็อกงวด = snapshot ค่าที่เห็นบนจอตอนกดจริง ไม่คำนวณซ้ำฝั่ง server
 */
export function NxKpiSheet({ metric, year, rows, summary, yearStatus, canWrite, canAdmin, aiEnabled, recordColumns, pdfHref, facts, prints }: {
  metric: SheetMetric;
  year: number;
  rows: PeriodRow[];
  summary: { inputs: Record<string, number | null>; value: number | null };
  /** ผล judgeYearSummary() ของยอดรวมทั้งปี — ไม่ null เฉพาะ metric ที่ targetScope==="year" */
  yearStatus: KpiStatus | null;
  canWrite: boolean;
  canAdmin: boolean;
  /** false เมื่อไม่ได้ตั้งค่า GEMINI_API_KEY — ซ่อนปุ่ม "ร่างด้วย AI" */
  aiEnabled: boolean;
  /** มี = KPI นี้มีรายการอ้างอิงให้ดู · ไม่มี = กรอกมือหรือเลิกใช้แล้ว */
  recordColumns?: string[];
  pdfHref?: string;
  facts: { label: string; value: string | null }[];
  prints: { id: number; when: string; by: string | null; url: string | null }[];
}) {
  const router = useRouter();
  const rootRef = React.useRef<HTMLDivElement>(null);
  const { confirm, dialog: confirmDialog } = useConfirm();
  const { prompt, dialog: promptDialog } = usePrompt();
  const be = year + 543;
  const { cadence, unit } = metric;
  const full = (m: number) => periodLabel({ year, month: m }, cadence);
  const short = (m: number) => periodLabel({ year, month: m }, cadence, { short: true });

  const due = rows.filter((r) => r.effective && r.status !== "future");
  const hasNote = (r: PeriodRow) => Boolean(r.note?.reasonNotMet || r.note?.rootCause);
  const isManual = (r: PeriodRow) => metric.inputs.some((i) => !r.autoKeys?.includes(i.key));

  /** ขั้นถัดไปของใบ = งวดแรกที่ยังไม่ล็อก: กรอกผล → เขียนคำอธิบาย (เมื่อไม่ถึงเป้า) → ส่งรายงาน · งวดอัตโนมัติที่ยังไม่มีผลไม่ชวนให้ล็อก */
  const next = React.useMemo(() => {
    if (!canWrite) return null;
    const r = due.find((x) => !x.locked);
    if (!r) return null;
    if (r.status === "empty" || r.status === "unavailable") return isManual(r) ? { kind: "fill" as const, row: r } : null;
    if (r.status === "fail" && !hasNote(r)) return { kind: "note" as const, row: r };
    return { kind: "lock" as const, row: r };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, canWrite]);

  const [sel, setSel] = React.useState<number>(() => next?.row.month ?? due[due.length - 1]?.month ?? rows.find((r) => r.effective)?.month ?? rows[0]?.month ?? 1);
  const row = rows.find((r) => r.month === sel) ?? rows[0];
  const [lockBusy, setLockBusy] = React.useState(false);
  // ค่าที่กำลังพิมพ์ (ยังไม่บันทึก) — เก็บเป็นข้อความเพื่อให้พิมพ์ "-" หรือค่าว่างระหว่างทางได้
  const [draft, setDraft] = React.useState<Record<string, string>>({});
  const [state, setState] = React.useState<Record<string, SaveState>>({});
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  // รายการของงวด — เก็บตามเดือน เลือกงวดเดิมซ้ำไม่โหลดใหม่
  const [recs, setRecs] = React.useState<Record<number, RecordsLoaded | "error" | undefined>>({});
  const [recsOpen, setRecsOpen] = React.useState(false);
  const cellId = (month: number, key: string) => `${month}:${key}`;

  React.useEffect(() => {
    if (!recordColumns || !row || !row.effective || row.recordCount <= 0 || recs[row.month] !== undefined) return;
    let alive = true;
    const month = row.month;
    void getKpiPeriodRecords({ metricKey: metric.key, year, month }).then((res) => {
      if (alive) setRecs((p) => ({ ...p, [month]: res.success && res.data ? res.data : "error" }));
    });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sel]);

  async function handleLock(r: PeriodRow) {
    const ok = await confirm({
      title: `ล็อกงวด ${full(r.month)} ${be}?`,
      description: `บันทึกค่าที่เห็นตอนนี้เป็น "ค่าที่รายงานจริง" (ค่า KPI = ${formatKpiValue(r.value, unit)}) — แก้ไขต่อไม่ได้จนกว่าแอดมินจะปลดล็อก`,
      confirmLabel: "ล็อก",
    });
    if (!ok) return;
    setLockBusy(true);
    const res = await lockKpiPeriod({ metricId: metric.id, periodYear: year, periodMonth: r.month, snapshot: { inputs: r.inputs, value: r.value } });
    setLockBusy(false);
    if (res.success) { toast.success("ล็อกงวดแล้ว"); router.refresh(); }
    else toast.error(res.error ?? "ล็อกไม่สำเร็จ");
  }

  async function handleUnlock(r: PeriodRow) {
    const reason = await prompt({
      title: `ปลดล็อกงวด ${full(r.month)} ${be}`,
      description: "ต้องระบุเหตุผล — บันทึกลง audit log เพราะเป็นการเปิดแก้บันทึกที่ส่ง QMR ไปแล้ว",
      label: "เหตุผลที่ปลดล็อก",
      confirmLabel: "ปลดล็อก",
    });
    // ช่องว่าง usePrompt ขึ้น error ใต้ช่องเองและไม่ปิดหน้าต่าง — null = กดยกเลิก
    if (reason == null) return;
    setLockBusy(true);
    const res = await unlockKpiPeriod({ metricId: metric.id, periodYear: year, periodMonth: r.month, reason });
    setLockBusy(false);
    if (res.success) { toast.success("ปลดล็อกแล้ว"); router.refresh(); }
    else toast.error(res.error ?? "ปลดล็อกไม่สำเร็จ");
  }

  /** เขียนช่องเดียวลง DB — ไม่รีเฟรชในนี้ (ให้ handlePaste วนหลายช่องได้โดยไม่ยิง router.refresh() ทุกรอบ) */
  async function commitOne(month: number, key: string, raw: string): Promise<boolean> {
    const id = cellId(month, key);
    const trimmed = raw.trim();
    const value = trimmed === "" ? null : Number(trimmed);
    if (value !== null && !Number.isFinite(value)) {
      setErrors((e) => ({ ...e, [id]: "ต้องเป็นตัวเลข" }));
      setState((s) => ({ ...s, [id]: "error" }));
      return false;
    }
    setErrors((e) => ({ ...e, [id]: "" }));
    setState((s) => ({ ...s, [id]: "saving" }));
    const res = await saveKpiEntry({ metricId: metric.id, periodYear: year, periodMonth: month, inputKey: key, value });
    if (res.success) {
      setState((s) => ({ ...s, [id]: "saved" }));
      // ล้าง draft ให้ช่องกลับไปอ่านค่าจาก server หลังรีเฟรช — กันค่าค้างที่ไม่ตรงฐานข้อมูล
      setDraft((d) => { const n = { ...d }; delete n[id]; return n; });
      return true;
    }
    setState((s) => ({ ...s, [id]: "error" }));
    setErrors((e) => ({ ...e, [id]: res.error ?? "บันทึกไม่สำเร็จ" }));
    return false;
  }

  async function commit(month: number, key: string, raw: string) {
    if (await commitOne(month, key, raw)) router.refresh();
  }

  /** วางจาก Excel — หลายคอลัมน์ (แท็บคั่น) เติมช่องถัดไปของงวดนี้ หลายแถว (ขึ้นบรรทัดใหม่) เติมงวดถัดไปตามลำดับ */
  function handlePaste(e: React.ClipboardEvent<HTMLInputElement>, month: number, key: string) {
    const text = e.clipboardData.getData("text/plain");
    if (!text.includes("\t") && !text.includes("\n")) return; // ช่องเดียว ปล่อยให้วางตามปกติ
    e.preventDefault();
    const grid = text.replace(/\r/g, "").split("\n").filter((l) => l !== "").map((l) => l.split("\t"));
    const startCol = metric.inputs.findIndex((i) => i.key === key);
    const startRow = rows.findIndex((r) => r.month === month);
    if (startCol < 0 || startRow < 0) return;
    const patch: Record<string, string> = {};
    grid.forEach((line, r) => {
      const target = rows[startRow + r];
      if (!target || !target.effective || target.locked || target.status === "future") return;
      line.forEach((cell, c) => {
        const col = metric.inputs[startCol + c];
        if (!col || target.autoKeys?.includes(col.key)) return; // ช่องที่ระบบคำนวณให้ ห้ามทับ
        patch[cellId(target.month, col.key)] = cell.trim();
      });
    });
    setDraft((d) => ({ ...d, ...patch }));
    void (async () => {
      let any = false;
      for (const [id, v] of Object.entries(patch)) {
        const [m, k] = id.split(":");
        if (await commitOne(Number(m), k, v)) any = true;
      }
      if (any) {
        const months = new Set(Object.keys(patch).map((id) => id.split(":")[0]));
        if (months.size > 1) toast.success(`วางค่าแล้ว ${months.size} งวด`);
        router.refresh();
      }
    })();
  }

  function runNext() {
    if (!next) return;
    setSel(next.row.month);
    if (next.kind === "lock") { void handleLock(next.row); return; }
    const target = next.kind === "fill" ? `[data-kpi-in="${next.row.month}"]` : ".nxkpi-note textarea";
    // รอให้แผงของงวดที่เลือกวาดเสร็จก่อนค่อยโฟกัส · หาในกล่องของหน้านี้เท่านั้น (Next เก็บหน้าก่อนหน้าไว้แบบซ่อน id ซ้ำกันได้)
    // ใช้ setTimeout ไม่ใช่ requestAnimationFrame — แท็บที่อยู่เบื้องหลังไม่ยิง rAF ปุ่มจะดูเหมือนไม่ทำงาน
    window.setTimeout(() => {
      const el = rootRef.current?.querySelector<HTMLElement>(target);
      el?.scrollIntoView({ block: "center", behavior: "smooth" });
      el?.focus({ preventScroll: true });
    }, 60);
  }

  const nCount = (s: KpiStatus[]) => due.filter((r) => s.includes(r.status)).length;
  const jump = (s: KpiStatus[], label: string) => {
    const hit = due.find((r) => s.includes(r.status));
    if (hit) { setSel(hit.month); rootRef.current?.querySelector(".nxkpi-rail")?.scrollIntoView({ block: "nearest" }); }
    else toast.info(`ไม่มีงวดที่${label}`);
  };

  // งวดที่ไม่ได้บังคับใช้ติดกัน รวมเป็นบรรทัดเดียวพร้อมเหตุผล (เดิมเป็นแถวยุบในตาราง)
  const skipped: { from: number; to: number; reason?: string }[] = [];
  for (const r of rows) {
    if (r.effective) continue;
    const last = skipped[skipped.length - 1];
    if (last && last.to === r.month - 1 && last.reason === r.reason) last.to = r.month;
    else skipped.push({ from: r.month, to: r.month, reason: r.reason });
  }

  // กราฟ — เฉพาะงวดที่บังคับใช้ ตัดงวดนอกช่วงทิ้งตั้งแต่ต้น
  const eff = rows.filter((r) => r.effective);
  const ratio = metric.chartKind === "ratio";
  const points: NxKpiPoint[] = eff.map((r) => {
    const num = ratio ? sumKeys(r.inputs, metric.numeratorKey) : metric.chartKind === "bars" ? r.value : null;
    const den = ratio ? sumKeys(r.inputs, metric.denominatorKey) : null;
    return {
      label: short(r.month), v: metric.chartKind === "bars" ? null : r.value, status: r.status, num, den,
      tip: `${full(r.month)}: ${formatKpiValue(r.value, unit)}${ratio && den != null ? ` (${num ?? 0} จาก ${den})` : ""} · ${KPI_STATUS_META[r.status].label}`,
    };
  });
  const hasChart = cadence !== "yearly" && eff.some((r) => r.value != null);
  const peak = Math.max(1, metric.targetValue ?? 0, ...eff.map((r) => r.value ?? 0));
  const niceMax = unit === "percent" ? 100 : Math.ceil((peak * 1.15) / (peak > 20 ? 10 : 1)) * (peak > 20 ? 10 : 1);
  const barMax = ratio ? Math.max(1, ...points.map((p) => Math.max(p.num ?? 0, p.den ?? 0))) : niceMax;
  const ticks = [...new Set([0, unit === "percent" ? 50 : metric.targetValue ?? Math.round(niceMax / 2), niceMax])].sort((a, b) => a - b);

  const latest = [...due].reverse().find((r) => r.value != null) ?? null;
  const data = row ? recs[row.month] : undefined;
  const disabled = !row || !canWrite || row.locked || !row.effective || row.status === "future";
  const gaugeMax = unit === "percent" ? 100 : Math.max((metric.targetValue ?? 0) * 2, (row?.value ?? 0) * 1.15, 1);
  const pct = (v: number) => Math.max(0, Math.min(100, (v / gaugeMax) * 100));
  const tPct = metric.targetValue != null ? pct(metric.targetValue) : 0;

  return (
    <div className="nxr nxrp nxkpi" ref={rootRef}>
      <div className="nxr-wrap nx-enter">
        <div className="nxkpi-crumb">
          <Link href={`/kpi?year=${year}`}><ChevronLeft aria-hidden="true" />ตัวชี้วัด KPI</Link>
          <span>ใบบันทึก KPI ปี {be} · {CADENCE_LABEL[cadence]}</span>
        </div>

        <div className="nxrp-title">
          <div style={{ display: "flex", gap: 14, alignItems: "center", minWidth: 0 }}>
            <span className="nxkpi-code" style={{ height: 44, minWidth: 56, fontSize: 15 }}>{metric.code}</span>
            <div>
              <h1>{metric.name}</h1>
              <p>
                {metric.sourceDescription ? "ระบบคำนวณให้จากข้อมูลในระบบ" : "กรอกผลเอง · บันทึกเองเมื่อออกจากช่อง · วางจาก Excel ได้หลายช่อง"}
                {latest ? ` · ล่าสุด ${short(latest.month)} ${formatKpiValue(latest.value, unit)}` : ""}
              </p>
            </div>
          </div>
          <div className="nxkpi-tools">
            {metric.cadence === "monthly" && <Link className="nxr-btn" href={`/kpi/present?year=${year}&k=${metric.key}`}><Presentation aria-hidden="true" />นำเสนอ</Link>}
            <KpiExportButtons metricKey={metric.key} year={year} pdfHref={pdfHref} />
            {next && (
              <button type="button" className="nxr-btn pri" disabled={lockBusy} onClick={runNext}>
                {next.kind === "lock" ? <Lock aria-hidden="true" /> : <Pencil aria-hidden="true" />}
                {next.kind === "fill" ? "กรอกผลงวด " : next.kind === "note" ? "เขียนคำอธิบายงวด " : "ส่งรายงานงวด "}{short(next.row.month)}
              </button>
            )}
          </div>
        </div>

        {!canWrite && <p className="nxkpi-hint">บัญชีของคุณไม่มีสิทธิ์กรอกผล KPI (ต้องมีสิทธิ์ kpi:update) ดูได้อย่างเดียว</p>}

        <div className="nxkpi-rail" role="group" aria-label="เลือกงวดของใบนี้" style={rows.length === 12 ? undefined : { gridTemplateColumns: `repeat(${rows.length || 1}, minmax(0, 1fr))` }}>
          {rows.map((r) => r.effective ? (
            <button key={r.month} type="button" className={`nxkpi-mo${r.status === "future" ? " fut" : ""}`} aria-pressed={sel === r.month} onClick={() => setSel(r.month)}
              aria-label={`${full(r.month)}: ${KPI_STATUS_META[r.status].label}${r.value != null ? ` ${formatKpiValue(r.value, unit)}` : ""}${r.locked ? " ส่งรายงานแล้ว" : ""}`}>
              <b>{short(r.month)}{r.locked && <Lock aria-hidden="true" />}</b>
              <strong>{formatKpiValue(r.value, unit)}</strong>
              <small data-s={r.status}>{r.locked ? "ส่งแล้ว" : RAIL_WORD[r.status]}</small>
            </button>
          ) : (
            <button key={r.month} type="button" className="nxkpi-mo fut" disabled aria-label={`${full(r.month)}: ไม่ได้บังคับใช้`}>
              <b>{short(r.month)}</b><strong>·</strong><small>ไม่ใช้</small>
            </button>
          ))}
        </div>

        {row && row.effective && (
          <div className="nxkpi-pan">
            <section className="nx-card nx-still nxkpi-pc">
              <div className="nxkpi-h">
                <h2>{full(row.month)} {be}</h2>
                <span title={!row.locked && row.unlockedReason ? `เหตุผล: ${row.unlockedReason}` : undefined}>
                  {row.locked ? "ส่งรายงานแล้ว (ล็อกค่า)" : row.unlockedReason ? `ปลดล็อกโดย ${row.unlockedBy ?? "ไม่ทราบ"}` : row.status === "future" ? "ยังไม่ถึงงวด" : "ยังไม่ได้ส่งรายงาน"}
                </span>
              </div>

              <div className="nxkpi-ins">
                {metric.inputs.map((col, idx) => {
                  const id = cellId(row.month, col.key);
                  const stored = row.inputs[col.key];
                  const st = state[id];
                  if (row.autoKeys?.includes(col.key)) {
                    return <div key={col.key} className="nxkpi-in" title="ระบบคำนวณให้จากข้อมูลในระบบ — แก้มือไม่ได้">{col.label}<b>{stored ?? "—"}</b><span>ระบบคำนวณให้</span></div>;
                  }
                  return (
                    <label key={col.key} className="nxkpi-in">
                      {col.label}
                      <input
                        type="text" inputMode="decimal" data-kpi-in={idx === 0 ? row.month : undefined}
                        aria-invalid={st === "error" || undefined} disabled={disabled}
                        value={draft[id] ?? (stored == null ? "" : String(stored))}
                        onChange={(e) => setDraft((d) => ({ ...d, [id]: e.target.value }))}
                        onPaste={(e) => handlePaste(e, row.month, col.key)}
                        onBlur={(e) => {
                          if (e.target.value.trim() === (stored == null ? "" : String(stored))) return; // ไม่เปลี่ยน ไม่ต้องยิง
                          void commit(row.month, col.key, e.target.value);
                        }}
                      />
                      {st === "error" && <em role="alert">{errors[id] || "บันทึกไม่สำเร็จ"}</em>}
                      {st === "saving" && <span>กำลังบันทึก…</span>}
                      {st === "saved" && <em className="ok">บันทึกแล้ว</em>}
                    </label>
                  );
                })}
              </div>

              <div>
                <div className="nxkpi-bv">
                  <strong>{formatKpiValue(row.value, unit)}</strong>
                  <Status status={row.status} />
                </div>
                {row.reason && <p className="nxkpi-hint">{row.reason}</p>}
                {row.extras && row.extras.length > 0 && (
                  <p className="nxkpi-hint">{row.extras.map((x, i) => <span key={x.key} title={x.hint}>{i > 0 && " · "}{x.label} {x.value}</span>)}</p>
                )}
                {metric.targetValue != null && (
                  <div className={`nxkpi-gauge${tPct > 85 ? " r" : tPct < 15 ? " l" : ""}`} data-s={row.status} role="img" aria-label={`ค่าของงวดเทียบเป้า ${metric.targetText ?? ""}`}>
                    <i style={{ width: `${pct(row.value ?? 0)}%` }} />
                    <b style={{ left: `${tPct}%` }} data-l={`เป้า ${metric.targetText ?? formatKpiValue(metric.targetValue, unit)}`} />
                  </div>
                )}
              </div>

              {row.status !== "future" && (row.locked ? canAdmin : canWrite) && (
                <div className="nxkpi-acts" style={{ justifyContent: "flex-start" }}>
                  {row.locked
                    ? <button type="button" className="nxr-btn" disabled={lockBusy} onClick={() => handleUnlock(row)}><LockOpen aria-hidden="true" />ปลดล็อก</button>
                    : <button type="button" className="nxr-btn" disabled={lockBusy} onClick={() => handleLock(row)}><Lock aria-hidden="true" />ล็อกงวดนี้ (ส่งรายงาน)</button>}
                </div>
              )}

              {recordColumns && row.recordCount > 0 && (
                <div className="nxkpi-recs">
                  <div className="nxkpi-h">
                    <h2>รายการที่นับ · {row.recordCount} รายการ</h2>
                    <button type="button" className="nxr-btn" onClick={() => setRecsOpen(true)}>ดูทั้งหมด</button>
                  </div>
                  {data === undefined && <p className="nxkpi-hint">กำลังโหลดรายการ…</p>}
                  {data === "error" && <p className="nxkpi-err">ดึงรายการไม่สำเร็จ ลองเลือกงวดนี้ใหม่อีกครั้ง</p>}
                  {data && data !== "error" && (
                    <ul className="nxkpi-mini">
                      {[...data.records].sort((a, b) => OUTCOME_ORDER[a.outcome] - OUTCOME_ORDER[b.outcome]).slice(0, 4).map((r) => (
                        <li key={r.id}>
                          <span>{r.label}</span>
                          <Status status={r.outcome} label={r.outcomeLabel} />
                          <span>{r.cells.filter(Boolean).slice(0, 3).join(" · ")}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
              {!metric.sourceDescription && <p className="nxkpi-hint">ตัวเลขนี้กรอกมือ ไม่มีรายการอ้างอิงในระบบ</p>}
              {metric.sourceDescription && !recordColumns && <p className="nxkpi-hint">ตัวชี้วัดนี้ไม่ได้บังคับใช้แล้ว จึงไม่มีรายการให้ดู</p>}
            </section>

            <section className="nx-card nx-still nxkpi-pc">
              <NoteForm key={row.month} metric={metric} year={year} row={row} title={`คำอธิบายของ${full(row.month)} ${be}`} periodText={`${full(row.month)} ${be}`}
                disabled={!canWrite || row.locked} locked={row.locked} aiEnabled={aiEnabled} />
            </section>
          </div>
        )}

        <div className="nxkpi-skeys">
          {recordColumns ? (
            <Link className="nxkpi-key" href={`/kpi/${metric.key}/records?year=${year}`} style={{ textDecoration: "none", color: "inherit" }}>
              <b>{formatKpiValue(summary.value, unit)}</b>
              <span>{cadence === "yearly" ? "ค่าทั้งปี" : "รวม / เฉลี่ยทั้งปี"} · ดูรายการทั้งปี</span>
            </Link>
          ) : (
            <div className="nxkpi-key"><b>{formatKpiValue(summary.value, unit)}</b><span>{cadence === "yearly" ? "ค่าทั้งปี" : "รวม / เฉลี่ยทั้งปี"}</span></div>
          )}
          <button type="button" className="nxkpi-key" data-s="pass" onClick={() => jump(["pass"], "ผ่าน")}><b>{nCount(["pass"])}</b><span><i />งวดที่ผ่าน</span></button>
          <button type="button" className="nxkpi-key" data-s="fail" onClick={() => jump(["fail"], "ไม่ผ่าน")}><b>{nCount(["fail"])}</b><span><i />งวดที่ไม่ผ่าน</span></button>
          <button type="button" className="nxkpi-key" data-s="empty" onClick={() => jump(["empty", "unavailable"], "รอผลหรือค้างกรอก")}><b>{nCount(["empty", "unavailable"])}</b><span><i />รอผล / ค้างกรอก</span></button>
        </div>
        <p className="nxkpi-hint">
          {metric.inputs.map((i) => `${i.label} ทั้งปี ${summary.inputs[i.key] ?? "—"}`).join(" · ")}
          {metric.targetText ? ` · เป้า ${metric.targetText}` : " · ไม่ได้ตั้งเป้า"}
          {yearStatus && <> · ผลทั้งปี: <Status status={yearStatus} /></>}
        </p>

        {hasChart && (
          <section className="nx-card nx-still nxkpi-box">
            <div className="nxkpi-h">
              <h2>แนวโน้ม</h2>
              <span>{ratio ? "แท่ง = ตัวเศษจากตัวหาร · เส้น = ค่า KPI" : metric.chartKind === "bars" ? "แท่ง = ค่าของงวด" : "เส้น = ค่า KPI"}{metric.targetValue != null ? " · เส้นประ = เป้า" : ""}</span>
            </div>
            <NxKpiChart points={points} max={niceMax} ticks={ticks} suffix={unit === "percent" ? "%" : ""} line={metric.chartKind !== "bars"} bars={metric.chartKind !== "line"} barMax={barMax}
              target={metric.targetValue} ariaLabel="แนวโน้มค่า KPI รายงวด" />
          </section>
        )}

        {skipped.map((s) => (
          <p key={s.from} className="nxkpi-hint">
            {s.from === s.to ? short(s.from) : `${short(s.from)}–${short(s.to)}`}: {KPI_STATUS_META.not_effective.label}{s.reason ? ` · ${s.reason}` : ""}
          </p>
        ))}

        {/* หัวใบตามฟอร์ม ISO — เรียงลำดับช่องเหมือนกระดาษเพื่อให้เทียบกับใบจริงได้ทันที */}
        <section className="nx-card nx-still nxkpi-box">
          <details className="nxkpi-old">
            <summary>หัวใบ ตามแบบฟอร์ม FM-MR-16-1<span>วัตถุประสงค์ · วิธีคำนวณ · ผู้อนุมัติ · กางดู</span></summary>
            <dl className="nxkpi-facts">
              {facts.map((f) => <div key={f.label}><dt>{f.label}</dt><dd style={{ whiteSpace: "pre-wrap" }}>{f.value?.trim() ? f.value : "—"}</dd></div>)}
            </dl>
            {metric.sourceDescription && (
              <div className="nxkpi-auto">
                <b style={{ fontWeight: 500, color: "var(--nx-text)" }}>ระบบคำนวณให้อัตโนมัติ</b> — {metric.sourceDescription}
                {metric.onboardingWindowDays !== undefined && <OnboardingWindow metricId={metric.id} currentDays={metric.onboardingWindowDays} canAdmin={canAdmin} />}
              </div>
            )}
          </details>
        </section>

        {prints.length > 0 && (
          <section className="nx-card nx-still nxkpi-box">
            <div className="nxkpi-h"><h2>ประวัติการพิมพ์ PDF</h2><span>{prints.length} ครั้งล่าสุดของปีนี้</span></div>
            <ul className="nxkpi-prints">
              {prints.map((p) => (
                <li key={p.id}>
                  <span>{p.when}{p.by ? ` · ${p.by}` : ""}</span>
                  {p.url
                    ? <a className="nxkpi-link" href={p.url} target="_blank" rel="noopener noreferrer"><FileDown aria-hidden="true" style={{ width: 15, height: 15, marginRight: 6 }} />เปิดไฟล์</a>
                    : <span className="nxkpi-hint">ไฟล์ไม่พร้อมใช้งาน</span>}
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      {/* รายการเต็มของงวด — หน้าต่างวาดนอก .nasx (portal) ตารางจึงใช้คลาสกลางได้ตามเดิม */}
      <Dialog open={recsOpen} onOpenChange={setRecsOpen}>
        <DialogContent className={`${NX_DLG} max-w-4xl`}>
          <DialogHeader>
            <DialogTitle>รายการที่ประกอบเป็นตัวเลขงวด {row ? full(row.month) : ""}</DialogTitle>
            <DialogDescription>ทุกใบที่ถูกนับ ไม่นับ หรือตัดออก พร้อมเหตุผล</DialogDescription>
          </DialogHeader>
          {data === undefined && <p className="py-8 text-center text-sm text-muted-foreground">กำลังโหลด…</p>}
          {data === "error" && <p className="py-4 text-center text-sm text-destructive">ดึงรายการไม่สำเร็จ</p>}
          {data && data !== "error" && row && (
            // min-w-0: DialogContent เป็น grid — ไม่ใส่แล้วตารางกว้างดันกล่องเกินและถูกตัดเงียบ ๆ แทนที่จะเลื่อนแนวนอน
            <div className="min-w-0 space-y-3">
              {data.locked && (
                <p className="rounded-lg border border-warm/30 bg-warm/10 p-3 text-sm text-warm">
                  งวดนี้ล็อกแล้ว — ตัวเลขที่รับรองคือค่าที่บันทึกไว้ตอนส่งรายงาน ({formatKpiValue(data.lockedValue, unit)}) รายการด้านล่างคำนวณสดจากข้อมูลปัจจุบัน ({formatKpiValue(data.liveValue, unit)}) จึงอาจไม่ตรงกัน
                </p>
              )}
              <KpiRecordsTable columns={data.columns} records={data.records} />
              <Link href={`/kpi/${metric.key}/records?year=${year}&m=${row.month}`} className="inline-flex min-h-11 items-center text-sm text-primary underline-offset-4 hover:underline">
                ดูรายการทั้งปี (พิมพ์ได้) →
              </Link>
            </div>
          )}
        </DialogContent>
      </Dialog>
      {confirmDialog}
      {promptDialog}
    </div>
  );
}

/**
 * ช่อง "สาเหตุ/การวิเคราะห์/การแก้ไข" ที่ฟอร์ม ISO บังคับกรอกเมื่อ KPI ไม่ถึงเป้า — เปิดอยู่เสมอข้างตัวเลขของงวดนั้น
 * (เดิมต้องกด "เขียนคำอธิบาย" แล้วฟอร์มไปโผล่ใต้ตาราง) · ใส่ key เป็นเดือนที่ตัวเรียก เพื่อเริ่มค่าใหม่เมื่อเปลี่ยนงวด
 */
function NoteForm({ metric, year, row, title, periodText, disabled, locked, aiEnabled }: {
  metric: SheetMetric; year: number; row: PeriodRow; title: string; periodText: string; disabled: boolean; locked: boolean; aiEnabled: boolean;
}) {
  const router = useRouter();
  const n = row.note;
  const [v, setV] = React.useState({
    reasonNotMet: n?.reasonNotMet ?? "", rootCause: n?.rootCause ?? "", correctiveAction: n?.correctiveAction ?? "", owner: n?.owner ?? "",
    fixStatus: n?.fixStatus ?? "", verifierName: n?.verifierName ?? "", dueDate: n?.dueDate ?? "", remark: n?.remark ?? "",
  });
  const [saving, setSaving] = React.useState(false);
  const [drafting, setDrafting] = React.useState(false);
  const [error, setError] = React.useState("");
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setV((p) => ({ ...p, [k]: e.target.value }));

  async function aiDraft() {
    setDrafting(true);
    setError("");
    const res = await generateKpiNoteDraft({
      metricName: metric.name, indicator: metric.indicator, periodLabel: periodText, unit: metric.unit,
      targetText: metric.targetText, targetValue: metric.targetValue, value: row.value,
      inputSummary: metric.inputs.map((i) => `${i.label}: ${row.inputs[i.key] ?? "—"}`).join(" · ") || "—",
      direction: metric.direction,
    });
    setDrafting(false);
    if (!res.success) { setError(res.error); return; }
    setV((p) => ({ ...p, reasonNotMet: res.draft.reasonNotMet, rootCause: res.draft.rootCause, correctiveAction: res.draft.correctiveAction }));
  }

  async function save() {
    setSaving(true);
    setError("");
    const res = await saveKpiNote({ metricId: metric.id, periodYear: year, periodMonth: row.month, ...v, dueDate: v.dueDate || null });
    setSaving(false);
    if (res.success) { toast.success("บันทึกคำอธิบายแล้ว"); router.refresh(); }
    else setError(res.error ?? "บันทึกไม่สำเร็จ");
  }

  const area = (k: keyof typeof v, label: string, rows: number, wide?: boolean) => (
    <label className={`nxkpi-fld${wide ? " w2" : ""}`}>{label}<textarea rows={rows} value={v[k]} disabled={disabled} onChange={set(k)} /></label>
  );
  const text = (k: keyof typeof v, label: string, wide?: boolean, type = "text") => (
    <label className={`nxkpi-fld${wide ? " w2" : ""}`}>{label}<input type={type} value={v[k]} disabled={disabled} onChange={set(k)} /></label>
  );

  return (
    <div className="nxkpi-note">
      <div className="nxkpi-h">
        <h2>{title}</h2>
        {locked ? <span>งวดนี้ล็อกแล้ว อ่านได้อย่างเดียว</span> : aiEnabled && !disabled && (
          <button type="button" className="nxr-btn" disabled={drafting} onClick={aiDraft}><Sparkles aria-hidden="true" />{drafting ? "กำลังร่าง…" : "ร่างด้วย AI"}</button>
        )}
      </div>
      {aiEnabled && !disabled && <p className="nxkpi-hint">AI ร่างจากตัวเลขที่คำนวณได้เท่านั้น ไม่รู้สาเหตุจริง ต้องอ่านและเติมสาเหตุจริงเองก่อนบันทึกเสมอ</p>}
      <div className="nxkpi-grid">
        {/* ช่องแรกตรงกับคอลัมน์ "สาเหตุ KPI ไม่ถึงเป้าหมาย" บนกระดาษ (สรุปกว้าง ๆ) ต่างจาก "สาเหตุราก" ที่เจาะลึกกว่า — สองช่องแยกกันบนฟอร์ม ISO จริง */}
        {area("reasonNotMet", "สาเหตุ KPI ไม่ถึงเป้าหมาย", 2, true)}
        {area("rootCause", "สาเหตุราก", 3)}
        {area("correctiveAction", "การปรับปรุงแก้ไข", 3)}
        {text("owner", "ผู้รับผิดชอบ")}
        {text("fixStatus", "สถานะการแก้ไข")}
        {/* ผู้ตรวจสอบ/กำหนดเสร็จของงวดนี้ — คนละช่องกับ "ผู้ตรวจสอบ/รับรอง" ระดับ KPI ทั้งข้อที่อยู่ในหัวใบ */}
        {text("verifierName", "ผู้ตรวจสอบ/รับรอง (งวดนี้)")}
        {text("dueDate", "กำหนดเสร็จ", false, "date")}
        {text("remark", "หมายเหตุ", true)}
      </div>
      {error && <p className="nxkpi-err" role="alert">{error}</p>}
      {!disabled && (
        <div className="nxkpi-acts">
          <button type="button" className="nxr-btn" disabled={saving} onClick={save}><Check aria-hidden="true" />{saving ? "กำลังบันทึก…" : "บันทึกคำอธิบาย"}</button>
        </div>
      )}
    </div>
  );
}

/**
 * เกณฑ์ "ทันเวลา" ของ M1 (onboarding_ontime) — เดิม hardcode 1 วันทำการ ผู้ใช้ขอให้แก้เองได้ (2569-09-02)
 * เฉพาะ kpi:admin แก้ได้ (กระทบตัวตัดสินผ่าน/ไม่ผ่านของทุกงวดที่ยังไม่ล็อก)
 */
function OnboardingWindow({ metricId, currentDays, canAdmin }: { metricId: number; currentDays: number | null; canAdmin: boolean }) {
  const router = useRouter();
  const [editing, setEditing] = React.useState(false);
  const [value, setValue] = React.useState(String(currentDays ?? 1));
  const [saving, setSaving] = React.useState(false);
  const [msg, setMsg] = React.useState("");

  if (!editing) {
    return (
      <p style={{ marginTop: 8, display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
        เกณฑ์ทันเวลาปัจจุบัน: {currentDays ?? 1} วันทำการ
        {canAdmin ? <button type="button" className="nxr-btn" onClick={() => setEditing(true)}><Pencil aria-hidden="true" />แก้เกณฑ์</button> : " (แก้ได้เฉพาะแอดมิน)"}
      </p>
    );
  }
  return (
    <div style={{ marginTop: 8, display: "flex", flexWrap: "wrap", alignItems: "end", gap: 10 }}>
      <label className="nxkpi-in">
        เกณฑ์ทันเวลา (วันทำการ)
        <input type="number" min={1} step={1} value={value} aria-invalid={msg ? true : undefined} onChange={(e) => setValue(e.target.value)} />
        {msg && <em role="alert">{msg}</em>}
      </label>
      <button type="button" className="nxr-btn" disabled={saving}
        onClick={async () => {
          setSaving(true);
          setMsg("");
          const res = await updateKpiMetric({ id: metricId, onboardingWindowDays: Number(value) });
          setSaving(false);
          if (res.success) { setEditing(false); router.refresh(); }
          else setMsg(res.error ?? "บันทึกไม่สำเร็จ");
        }}>
        <Check aria-hidden="true" />{saving ? "กำลังบันทึก…" : "บันทึก"}
      </button>
      <button type="button" className="nxr-btn" disabled={saving} onClick={() => { setEditing(false); setValue(String(currentDays ?? 1)); setMsg(""); }}>ยกเลิก</button>
    </div>
  );
}
