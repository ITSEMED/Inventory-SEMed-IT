"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, Loader2, Lock, LockOpen, Sparkles, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useConfirm, usePrompt } from "@/components/ui/use-confirm";
import { KPI_STATUS_META, KpiStatusBadge } from "@/components/kpi/kpi-status";
import { saveKpiEntry, saveKpiNote, lockKpiPeriod, unlockKpiPeriod } from "@/lib/actions/kpi";
import { generateKpiNoteDraft } from "@/lib/actions/kpi-ai";
import { formatKpiValue, type KpiStatus } from "@/lib/kpi/compute";
import { periodLabel, type KpiCadence, type KpiUnit } from "@/lib/kpi/definitions";
import { cn } from "@/lib/utils";
import { KpiRecordsDialog, type KpiRecordsLoaded } from "./kpi-records-dialog";

/**
 * ตารางกรอกผล KPI รายงวด — โครงเดียวกับ sheet ในไฟล์ FM-MR-16-1
 *
 * กติกา UX ที่ตกลงกับผู้ใช้ (2569-09-02) และเหตุผล:
 *  - **กรอกในตารางตรง ๆ ไม่เปิด dialog ทีละงวด** — เปิด dialog 12 ครั้งต่อ KPI คือสิ่งที่ทำให้
 *    คนเลิกกรอกตั้งแต่ไฟล์ Excel เดิม (กรอกจริงแค่ 3 เดือนแล้วหยุด)
 *  - **บันทึกอัตโนมัติเมื่อออกจากช่อง** ไม่มีปุ่มบันทึกก้อนเดียวท้ายหน้าที่พลาดแล้วเสียทั้งตาราง
 *  - **วางจาก Excel ได้** (หลายเซลล์/หลายแถว) เพราะปีแรกต้องย้ายข้อมูลเดิมเข้าระบบ
 *  - ช่องที่ระบบคำนวณให้ = อ่านอย่างเดียว + ป้ายกำกับ ไม่ให้แก้มือทับจนตัวเลขสองแหล่งขัดกัน
 */

export type PeriodRow = {
  month: number;
  inputs: Record<string, number | null>;
  value: number | null;
  status: KpiStatus;
  reason?: string;
  autoKeys?: string[];
  extras?: { key: string; label: string; value: number; hint?: string }[];
  /** จำนวนรายการที่ประกอบเป็นตัวเลขงวดนี้ — เฉพาะ KPI อัตโนมัติ 6 ตัวที่มี recordColumns เท่านั้น
   *  (M2/M3/P1/G1/G3/Y1) โหลดรายการเต็มแยกทีหลังตอนกด "ดูรายการ" (ดู KpiRecordsDialog) */
  recordCount?: number;
  effective: boolean;
  locked: boolean;
  lockedAt: string | null;
  /** ปลดล็อกแล้วแต่ยังไม่ถูกล็อกซ้ำ — ล้างทิ้งทันทีที่ล็อกซ้ำ (ของถาวรอยู่ที่ /logs) ดู B6 ใน
   *  vectorized-marinating-thimble.md */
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

type SaveState = "idle" | "saving" | "saved" | "error";

export function KpiEntryTable({
  metricId,
  metricKey,
  metricName,
  metricInfo,
  year,
  cadence,
  unit,
  inputs,
  rows,
  summary,
  yearStatus,
  canWrite,
  canAdmin,
  aiEnabled,
  recordColumns,
}: {
  metricId: number;
  metricKey: string;
  metricName: string;
  metricInfo: { indicator: string | null; targetText: string | null; targetValue: number | null; direction: "higher" | "lower" };
  year: number;
  cadence: KpiCadence;
  unit: KpiUnit;
  inputs: { key: string; label: string }[];
  rows: PeriodRow[];
  summary: { inputs: Record<string, number | null>; value: number | null };
  /** ผล judgeYearSummary() ของยอดรวมทั้งปี — ไม่ null เฉพาะ metric ที่ targetScope==="year" เท่านั้น */
  yearStatus: KpiStatus | null;
  canWrite: boolean;
  canAdmin: boolean;
  /** ปุ่ม "ร่างด้วย AI" ควรโผล่ไหม — false เมื่อไม่ได้ตั้งค่า GEMINI_API_KEY (ไม่ใช่กดแล้ว error) */
  aiEnabled: boolean;
  /** มี = KPI นี้มีปุ่ม "ดูรายการ" ได้ (source.recordColumns) — ไม่มี = ไม่แสดงปุ่มเลย (กรอกมือ/เลิกใช้) */
  recordColumns?: string[];
}) {
  const router = useRouter();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const { prompt, dialog: promptDialog } = usePrompt();
  const [lockBusy, setLockBusy] = React.useState<number | null>(null);
  // ค่าที่กำลังพิมพ์ (ยังไม่บันทึก) — เก็บเป็นข้อความเพื่อให้พิมพ์ "-" หรือค่าว่างระหว่างทางได้
  const [draft, setDraft] = React.useState<Record<string, string>>({});
  const [state, setState] = React.useState<Record<string, SaveState>>({});
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [openNote, setOpenNote] = React.useState<number | null>(null);
  // cache รายการของ KpiRecordsDialog ต่อเดือน — ใช้ร่วมกันทุกแถว กันเปิด 12 งวด = โหลดทั้งปี 12 รอบ
  const [recordsCache, setRecordsCache] = React.useState<Record<number, KpiRecordsLoaded | undefined>>({});

  /** ล็อกงวด = "ส่งรายงานแล้ว" — snapshot ค่าที่เห็นบนจอตอนกดจริง ไม่คำนวณซ้ำฝั่ง server
   *  (กันค่าที่ล็อกขยับตามข้อมูลที่เปลี่ยนทีหลัง ต่างจากตอนคนกดเห็นบนจอ) */
  async function handleLock(row: PeriodRow) {
    const ok = await confirm({
      title: `ล็อกงวด ${periodLabel({ year, month: row.month }, cadence)} ${year + 543}?`,
      description: `บันทึกค่าที่เห็นตอนนี้เป็น "ค่าที่รายงานจริง" (ค่า KPI = ${formatKpiValue(row.value, unit)}) — แก้ไขต่อไม่ได้จนกว่าแอดมินจะปลดล็อก`,
      confirmLabel: "ล็อก",
    });
    if (!ok) return;
    setLockBusy(row.month);
    const res = await lockKpiPeriod({
      metricId, periodYear: year, periodMonth: row.month,
      snapshot: { inputs: row.inputs, value: row.value },
    });
    setLockBusy(null);
    if (res.success) { toast.success("ล็อกงวดแล้ว"); router.refresh(); }
    else toast.error(res.error ?? "ล็อกไม่สำเร็จ");
  }

  async function handleUnlock(row: PeriodRow) {
    const reason = await prompt({
      title: `ปลดล็อกงวด ${periodLabel({ year, month: row.month }, cadence)} ${year + 543}`,
      description: "ต้องระบุเหตุผล — บันทึกลง audit log เพราะเป็นการเปิดแก้บันทึกที่ส่ง QMR ไปแล้ว",
      label: "เหตุผลที่ปลดล็อก",
    });
    if (reason == null) return;
    if (!reason.trim()) { toast.error("ต้องกรอกเหตุผลที่ปลดล็อก"); return; }
    setLockBusy(row.month);
    const res = await unlockKpiPeriod({ metricId, periodYear: year, periodMonth: row.month, reason });
    setLockBusy(null);
    if (res.success) { toast.success("ปลดล็อกแล้ว"); router.refresh(); }
    else toast.error(res.error ?? "ปลดล็อกไม่สำเร็จ");
  }

  const cellId = (month: number, key: string) => `${month}:${key}`;

  /**
   * เขียนช่องเดียวลง DB — ไม่รีเฟรชในนี้เอง (แยกออกมาให้ `handlePaste` เรียกวนหลายเซลล์ได้โดยไม่ยิง
   * `router.refresh()` ทุกรอบ) คืน `true` ถ้าสำเร็จ ให้ผู้เรียกตัดสินใจเองว่าจะรีเฟรชตอนไหน
   */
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
    const res = await saveKpiEntry({ metricId, periodYear: year, periodMonth: month, inputKey: key, value });
    if (res.success) {
      setState((s) => ({ ...s, [id]: "saved" }));
      // ล้าง draft เพื่อให้แถวกลับไปอ่านค่าจาก server หลัง revalidate — กันค่าค้างที่ไม่ตรงฐานข้อมูล
      setDraft((d) => {
        const next = { ...d };
        delete next[id];
        return next;
      });
      return true;
    }
    setState((s) => ({ ...s, [id]: "error" }));
    setErrors((e) => ({ ...e, [id]: res.error ?? "บันทึกไม่สำเร็จ" }));
    return false;
  }

  /** ใช้กับช่องเดียว (onBlur) — บันทึกลง DB แล้วรีเฟรชทันทีให้ตัวเลข/สถานะ/แถวรวมที่จอตรงกับ DB จริง
   *  (บั๊กเดิม: บันทึกสำเร็จจริงแต่จอเด้งกลับค่าเก่าเพราะ draft ถูกลบแล้ว input fallback ไปอ่าน props
   *  เดิมที่ยังไม่รีเฟรช) */
  async function commit(month: number, key: string, raw: string) {
    const ok = await commitOne(month, key, raw);
    if (ok) router.refresh();
  }

  /**
   * วางจาก Excel — รองรับทั้งวางหลายคอลัมน์ (แท็บคั่น) และหลายแถว (ขึ้นบรรทัดใหม่)
   * เริ่มเติมจากช่องที่วางลงไป แล้วไล่ขวา/ลงตามข้อมูลที่วางมา
   */
  function handlePaste(e: React.ClipboardEvent<HTMLInputElement>, month: number, key: string) {
    const text = e.clipboardData.getData("text/plain");
    if (!text.includes("\t") && !text.includes("\n")) return; // เซลล์เดียว ปล่อยให้วางตามปกติ
    e.preventDefault();

    const grid = text.replace(/\r/g, "").split("\n").filter((l) => l !== "").map((l) => l.split("\t"));
    const startCol = inputs.findIndex((i) => i.key === key);
    const startRow = rows.findIndex((r) => r.month === month);
    if (startCol < 0 || startRow < 0) return;

    const patch: Record<string, string> = {};
    grid.forEach((line, r) => {
      const row = rows[startRow + r];
      if (!row || !row.effective || row.locked) return;
      line.forEach((cell, c) => {
        const col = inputs[startCol + c];
        if (!col) return;
        if (row.autoKeys?.includes(col.key)) return; // ช่องที่ระบบคำนวณให้ ห้ามทับ
        patch[cellId(row.month, col.key)] = cell.trim();
      });
    });
    setDraft((d) => ({ ...d, ...patch }));
    // บันทึกทีละช่องตามลำดับ — ปริมาณสูงสุดคือ 12 งวด × 3 ช่อง ไม่คุ้มกับการทำ bulk endpoint แยก
    // ใช้ commitOne() ไม่ใช่ commit() ตรงๆ — กัน router.refresh() ยิงซ้ำทุกเซลล์ (สูงสุด 36 รอบติดกัน
    // ถ้าวางเต็มตาราง) รีเฟรชแค่ครั้งเดียวหลังลูปจบพอ
    void (async () => {
      let anySuccess = false;
      for (const [id, v] of Object.entries(patch)) {
        const [m, k] = id.split(":");
        const ok = await commitOne(Number(m), k, v);
        if (ok) anySuccess = true;
      }
      if (anySuccess) router.refresh();
    })();
  }

  const summaryLabel = cadence === "yearly" ? "ค่าทั้งปี" : "รวม / เฉลี่ย";

  const groupedRows = React.useMemo(() => {
    type G = { kind: "row"; row: PeriodRow } | { kind: "skipped"; rows: PeriodRow[] };
    const out: G[] = [];
    let run: PeriodRow[] = [];
    const flush = () => {
      if (run.length >= 2) out.push({ kind: "skipped", rows: run });
      else run.forEach((r) => out.push({ kind: "row", row: r }));
      run = [];
    };
    for (const r of rows) {
      if (r.status === "not_effective") run.push(r);
      else { flush(); out.push({ kind: "row", row: r }); }
    }
    flush();
    return out;
  }, [rows]);

  return (
    <div className="space-y-3">
      {/* ตาราง 12 แถว × (1 + ช่องค่าดิบ + ค่า KPI + สถานะ + บันทึก) — เลื่อนแนวนอนบนมือถือ
          และตรึงคอลัมน์งวดไว้ซ้าย ไม่งั้นเลื่อนไปกรอกช่องขวาแล้วไม่รู้ว่าอยู่เดือนไหน */}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[44rem] border-collapse text-sm">
          <caption className="sr-only">ตารางกรอกผล KPI รายงวดของปี {year + 543}</caption>
          <thead>
            <tr className="border-b border-border-strong">
              <th scope="col" className="sticky left-0 z-10 bg-card px-3 py-2 text-left text-xs font-semibold text-muted-foreground">
                งวด
              </th>
              {inputs.map((i) => (
                <th key={i.key} scope="col" className="px-2 py-2 text-right text-xs font-semibold text-muted-foreground">
                  {i.label}
                </th>
              ))}
              <th scope="col" className="px-3 py-2 text-right text-xs font-semibold text-muted-foreground">
                ค่า KPI
              </th>
              <th scope="col" className="px-3 py-2 text-left text-xs font-semibold text-muted-foreground">
                สถานะ
              </th>
              <th scope="col" className="px-3 py-2 text-left text-xs font-semibold text-muted-foreground">
                สาเหตุ / การแก้ไข
              </th>
              <th scope="col" className="px-3 py-2 text-left text-xs font-semibold text-muted-foreground">
                ล็อก
              </th>
            </tr>
          </thead>
          <tbody>
            {groupedRows.map((g) => {
              /* งวดที่ไม่ได้บังคับใช้ติดกัน ≥2 งวด ยุบเป็นแถวเดียว — เดิมพิมพ์ข้อความเดียวกันซ้ำทีละงวด (K5)
                 ยุบเฉพาะสถานะ not_effective ด้วยกันเท่านั้น ไม่ยุบสถานะต่างชนิดเข้าด้วยกัน */
              if (g.kind === "skipped") {
                const first = g.rows[0], last = g.rows[g.rows.length - 1];
                return (
                  <tr key={`skip${first.month}`} className="border-b border-border text-muted-foreground">
                    <th scope="row" className="sticky left-0 z-10 whitespace-nowrap bg-card px-3 py-1.5 text-left font-medium">
                      {periodLabel({ year, month: first.month }, cadence, { short: true })}–{periodLabel({ year, month: last.month }, cadence, { short: true })}
                    </th>
                    <td colSpan={inputs.length + 4} className="px-3 py-1.5 text-xs">
                      <span className={cn("mr-2 inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-2xs font-semibold", KPI_STATUS_META.not_effective.className)}>
                        <span className={cn("h-1.5 w-1.5 rounded-full", KPI_STATUS_META.not_effective.dot)} aria-hidden />
                        {KPI_STATUS_META.not_effective.label}
                      </span>
                      {first.reason}
                    </td>
                  </tr>
                );
              }
              const row = g.row;
              const meta = KPI_STATUS_META[row.status];
              const disabled = !canWrite || row.locked || !row.effective || row.status === "future";
              return (
                <tr
                  key={row.month}
                  className={cn(
                    "border-b border-border",
                    !row.effective && "opacity-45",
                    row.status === "empty" && row.effective && "bg-warm/5"
                  )}
                >
                  <th scope="row" className="sticky left-0 z-10 whitespace-nowrap bg-card px-3 py-1.5 text-left font-medium">
                    {periodLabel({ year, month: row.month }, cadence)}
                    {row.locked && (
                      <span className="ml-1.5 inline-flex items-center gap-0.5 text-2xs font-normal text-violet">
                        <Lock className="h-3 w-3" aria-hidden />
                        ส่งแล้ว
                      </span>
                    )}
                    {!row.locked && row.unlockedReason && (
                      <span
                        className="ml-1.5 inline-flex items-center gap-0.5 text-2xs font-normal text-warm"
                        title={`ปลดล็อกโดย ${row.unlockedBy ?? "ไม่ทราบ"} · เหตุผล: ${row.unlockedReason}`}
                      >
                        <LockOpen className="h-3 w-3" aria-hidden />
                        ปลดล็อกแล้ว
                      </span>
                    )}
                  </th>

                  {inputs.map((col) => {
                    const id = cellId(row.month, col.key);
                    const isAuto = row.autoKeys?.includes(col.key) ?? false;
                    const stored = row.inputs[col.key];
                    const shown = draft[id] ?? (stored == null ? "" : String(stored));
                    const st = state[id];
                    return (
                      <td key={col.key} className="px-2 py-1.5 text-right">
                        {isAuto ? (
                          <span
                            className="inline-flex items-center gap-1 tabular-nums text-muted-foreground"
                            title="ระบบคำนวณให้จากข้อมูลในระบบ — แก้มือไม่ได้"
                          >
                            <span aria-hidden>🤖</span>
                            {stored == null ? "—" : stored}
                            <span className="sr-only">(ระบบคำนวณให้)</span>
                          </span>
                        ) : !row.effective ? (
                          <span className="text-muted-foreground/50">—</span>
                        ) : (
                          <span className="relative inline-flex items-center">
                            <input
                              type="text"
                              inputMode="decimal"
                              className={cn(
                                "h-8 w-20 rounded-md border bg-transparent px-2 text-right tabular-nums",
                                "border-input focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary",
                                st === "error" && "border-destructive",
                                disabled && "cursor-not-allowed opacity-60"
                              )}
                              aria-label={`${col.label} ของ${periodLabel({ year, month: row.month }, cadence)}`}
                              aria-invalid={st === "error" || undefined}
                              disabled={disabled}
                              value={shown}
                              onChange={(e) => setDraft((d) => ({ ...d, [id]: e.target.value }))}
                              onPaste={(e) => handlePaste(e, row.month, col.key)}
                              onBlur={(e) => {
                                const current = stored == null ? "" : String(stored);
                                if (e.target.value.trim() === current) return; // ไม่เปลี่ยน ไม่ต้องยิง
                                void commit(row.month, col.key, e.target.value);
                              }}
                            />
                            {st === "saving" && <Loader2 className="ml-1 h-3 w-3 animate-spin text-muted-foreground" aria-label="กำลังบันทึก" />}
                            {st === "saved" && <Check className="ml-1 h-3 w-3 text-primary" aria-label="บันทึกแล้ว" />}
                            {st === "error" && <TriangleAlert className="ml-1 h-3 w-3 text-destructive" aria-label="บันทึกไม่สำเร็จ" />}
                          </span>
                        )}
                      </td>
                    );
                  })}

                  <td className="px-3 py-1.5 text-right font-semibold tabular-nums">
                    {formatKpiValue(row.value, unit)}
                  </td>

                  <td className="px-3 py-1.5">
                    <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-2xs font-semibold", meta.className)}>
                      <span className={cn("h-1.5 w-1.5 rounded-full", meta.dot)} aria-hidden />
                      {meta.label}
                    </span>
                    {row.reason && <p className="mt-0.5 text-2xs text-muted-foreground">{row.reason}</p>}
                    {/* หลายตัว (M2/M3/P1/G1) เคยขึ้นทีละบรรทัด — G1 มีถึง 4 ตัวพร้อมกันทำให้แถวสูงเกินจำเป็น
                        รวมเป็นบรรทัดเดียวคั่นด้วย "·" แทน ยังคง title ต่อรายการไว้ให้ hover ดูรายละเอียดได้ */}
                    {row.extras && row.extras.length > 0 && (
                      <p className="mt-0.5 text-2xs text-muted-foreground">
                        {row.extras.map((x, i) => (
                          <span key={x.key} title={x.hint}>
                            {i > 0 && " · "}
                            {x.label} {x.value}
                          </span>
                        ))}
                      </p>
                    )}
                    {/* เดิมโผล่เฉพาะงวดที่ "ไม่ถึงเป้า" เพราะมีแค่รายการที่ตกให้ดู — ตอนนี้มีรายการ
                        ทุกใบ (ผ่าน/ตก/ตัดออก) จึงโผล่ได้ทุกงวดที่มีข้อมูลจริง ไม่ผูกกับ status อีก */}
                    {recordColumns && row.effective && (row.recordCount ?? 0) > 0 && (
                      <KpiRecordsDialog
                        metricKey={metricKey}
                        year={year}
                        month={row.month}
                        recordCount={row.recordCount ?? 0}
                        unit={unit}
                        cache={recordsCache}
                        setCache={(m, data) => setRecordsCache((prev) => ({ ...prev, [m]: data }))}
                      />
                    )}
                  </td>

                  <td className="px-3 py-1.5">
                    {row.effective && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-7 px-2 text-2xs"
                        onClick={() => setOpenNote(openNote === row.month ? null : row.month)}
                      >
                        {row.note?.reasonNotMet || row.note?.rootCause ? "แก้คำอธิบาย" : "เขียนคำอธิบาย"}
                      </Button>
                    )}
                    {(row.note?.reasonNotMet || row.note?.rootCause) && (
                      <p className="mt-0.5 line-clamp-2 text-2xs text-muted-foreground">{row.note?.reasonNotMet || row.note?.rootCause}</p>
                    )}
                  </td>

                  <td className="px-3 py-1.5">
                    {row.locked ? (
                      canAdmin && (
                        <Button
                          type="button" variant="ghost" size="sm" className="h-7 gap-1 px-2 text-2xs text-violet"
                          loading={lockBusy === row.month} onClick={() => handleUnlock(row)}
                        >
                          <LockOpen className="h-3 w-3" /> ปลดล็อก
                        </Button>
                      )
                    ) : (
                      canWrite && row.effective && row.status !== "future" && (
                        <Button
                          type="button" variant="ghost" size="sm" className="h-7 gap-1 px-2 text-2xs"
                          loading={lockBusy === row.month} onClick={() => handleLock(row)}
                        >
                          <Lock className="h-3 w-3" /> ล็อก
                        </Button>
                      )
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-border-strong font-semibold">
              <th scope="row" className="sticky left-0 z-10 bg-card px-3 py-2 text-left">
                {summaryLabel}
              </th>
              {inputs.map((i) => (
                <td key={i.key} className="px-2 py-2 text-right tabular-nums">
                  {summary.inputs[i.key] ?? "—"}
                </td>
              ))}
              <td className="px-3 py-2 text-right tabular-nums">{formatKpiValue(summary.value, unit)}</td>
              <td className="px-3 py-2">
                {/* เฉพาะ KPI ที่เป้าจริงเป็นรายปี (targetScope: "year") — งวดรายเดือนไม่เคยถูกตัดสิน
                    ผ่าน/ไม่ผ่านเลย มีแค่ยอดรวมทั้งปีตรงนี้ที่ต้องมีป้ายผ่าน/ไม่ผ่านกำกับ */}
                {yearStatus && <KpiStatusBadge status={yearStatus} />}
                {/* Y1 (targetScope:"year") ตัดสินผ่าน/ไม่ผ่านจริงที่แถวนี้ ไม่ใช่แถวงวด — ต้องกดดู
                    รายการรวมทั้งปีได้ตรงนี้ด้วย (หน้ารายงานรวม records ของทุกงวดที่ effective ไว้แล้ว) */}
                {recordColumns && (
                  <a
                    href={`/kpi/${metricKey}/records?year=${year}`}
                    className="ml-2 text-2xs font-normal text-primary underline-offset-4 hover:underline"
                  >
                    ดูรายการทั้งปี →
                  </a>
                )}
              </td>
              <td className="px-3 py-2" />
              <td className="px-3 py-2" />
            </tr>
          </tfoot>
        </table>
      </div>

      {Object.values(errors).some(Boolean) && (
        <p className="text-xs text-destructive">
          {Object.entries(errors)
            .filter(([, v]) => v)
            .map(([k, v]) => `${k}: ${v}`)
            .join(" · ")}
        </p>
      )}

      {openNote !== null && (
        <NoteEditor
          metricId={metricId}
          metricName={metricName}
          metricInfo={metricInfo}
          unit={unit}
          inputs={inputs}
          year={year}
          month={openNote}
          cadence={cadence}
          initial={rows.find((r) => r.month === openNote)?.note ?? null}
          row={rows.find((r) => r.month === openNote) ?? null}
          disabled={!canWrite || (rows.find((r) => r.month === openNote)?.locked ?? false)}
          aiEnabled={aiEnabled}
          onClose={() => setOpenNote(null)}
        />
      )}
      {confirmDialog}
      {promptDialog}
    </div>
  );
}

/**
 * รายการที่ทำให้งวดนี้ "ไม่ถึงเป้า" — ตอบคำถาม "ไม่ถึงเป้าเพราะใบไหน/เหตุผลอะไร" ที่ผู้ใช้ทัก
 * (ก่อนหน้านี้เห็นแค่จำนวน+เปอร์เซ็นต์ ไม่รู้ว่าใบไหนตกหล่นบ้าง) กด "ดูรายการ" ขยายเป็นลิสต์
 * — M3 (เหตุขัดข้องระบบ) ไม่มี href เพราะ /incidents ไม่มีหน้ารายละเอียดรายตัว
 */
/**
 * ช่อง "สาเหตุ/การวิเคราะห์/การแก้ไข" ที่ฟอร์ม ISO บังคับกรอกเมื่อ KPI ไม่ถึงเป้า
 * เปิดใต้ตารางแทน dialog เพื่อให้เห็นตัวเลขของงวดนั้นไปพร้อมกับที่กำลังเขียนคำอธิบาย
 */
function NoteEditor({
  metricId,
  metricName,
  metricInfo,
  unit,
  inputs,
  year,
  month,
  cadence,
  initial,
  row,
  disabled,
  aiEnabled,
  onClose,
}: {
  metricId: number;
  metricName: string;
  metricInfo: { indicator: string | null; targetText: string | null; targetValue: number | null; direction: "higher" | "lower" };
  unit: KpiUnit;
  inputs: { key: string; label: string }[];
  year: number;
  month: number;
  cadence: KpiCadence;
  initial: PeriodRow["note"];
  row: PeriodRow | null;
  disabled: boolean;
  aiEnabled: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const [verifierName, setVerifierName] = React.useState(initial?.verifierName ?? "");
  const [reasonNotMet, setReasonNotMet] = React.useState(initial?.reasonNotMet ?? "");
  const [rootCause, setRootCause] = React.useState(initial?.rootCause ?? "");
  const [correctiveAction, setCorrectiveAction] = React.useState(initial?.correctiveAction ?? "");
  const [owner, setOwner] = React.useState(initial?.owner ?? "");
  const [dueDate, setDueDate] = React.useState(initial?.dueDate ?? "");
  const [fixStatus, setFixStatus] = React.useState(initial?.fixStatus ?? "");
  const [remark, setRemark] = React.useState(initial?.remark ?? "");
  const [saving, setSaving] = React.useState(false);
  const [drafting, setDrafting] = React.useState(false);
  const [error, setError] = React.useState("");

  const handleAiDraft = async () => {
    if (!row) return;
    setDrafting(true);
    setError("");
    const inputSummary = inputs.map((i) => `${i.label}: ${row.inputs[i.key] ?? "—"}`).join(" · ") || "—";
    const res = await generateKpiNoteDraft({
      metricName,
      indicator: metricInfo.indicator,
      periodLabel: `${periodLabel({ year, month }, cadence)} ${year + 543}`,
      unit,
      targetText: metricInfo.targetText,
      targetValue: metricInfo.targetValue,
      value: row.value,
      inputSummary,
      direction: metricInfo.direction,
    });
    setDrafting(false);
    if (!res.success) {
      setError(res.error);
      return;
    }
    setReasonNotMet(res.draft.reasonNotMet);
    setRootCause(res.draft.rootCause);
    setCorrectiveAction(res.draft.correctiveAction);
  };

  return (
    <div className="surface space-y-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">
          คำอธิบายของ{periodLabel({ year, month }, cadence)} {year + 543}
        </h3>
        {aiEnabled && !disabled && (
          <Button type="button" size="sm" variant="outline" disabled={drafting} onClick={handleAiDraft}>
            {drafting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
            {drafting ? "กำลังร่าง…" : "ร่างด้วย AI"}
          </Button>
        )}
      </div>
      {aiEnabled && (
        <p className="text-2xs text-muted-foreground">
          AI ร่างจากตัวเลขที่คำนวณได้เท่านั้น ไม่รู้สาเหตุจริงในโลกจริง — ต้องอ่านและเติมสาเหตุจริงเองก่อนบันทึกเสมอ
        </p>
      )}
      {/* ช่องแรกตรงกับคอลัมน์ "สาเหตุ KPI ไม่ถึงเป้าหมาย" บนกระดาษ (สรุปเหตุผลกว้างๆ) — ต่างจาก
          "สาเหตุราก" ในตารางวิเคราะห์ด้านล่างที่เจาะลึกกว่า (ทั้งสองช่องแยกกันบนฟอร์ม ISO จริง) */}
      <label className="block text-xs font-medium">
        สาเหตุ KPI ไม่ถึงเป้าหมาย
        <Textarea rows={2} value={reasonNotMet} disabled={disabled} onChange={(e) => setReasonNotMet(e.target.value)} className="mt-1" />
      </label>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <label className="block text-xs font-medium">
          สาเหตุราก
          <Textarea rows={3} value={rootCause} disabled={disabled} onChange={(e) => setRootCause(e.target.value)} className="mt-1" />
        </label>
        <label className="block text-xs font-medium">
          การปรับปรุงแก้ไข
          <Textarea rows={3} value={correctiveAction} disabled={disabled} onChange={(e) => setCorrectiveAction(e.target.value)} className="mt-1" />
        </label>
        <label className="block text-xs font-medium">
          ผู้รับผิดชอบ
          <input
            className="mt-1 h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
            value={owner}
            disabled={disabled}
            onChange={(e) => setOwner(e.target.value)}
          />
        </label>
        <label className="block text-xs font-medium">
          สถานะการแก้ไข
          <input
            className="mt-1 h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
            value={fixStatus}
            disabled={disabled}
            onChange={(e) => setFixStatus(e.target.value)}
          />
        </label>
        {/* ผู้ตรวจสอบ/รับรอง + กำหนดเสร็จ ของงวดนี้ — คนละช่องกับ "ผู้ตรวจสอบ/รับรอง" ระดับ KPI ทั้งข้อ
            ที่แสดงในหัวใบ (metric.verifierName เป็นค่าคงที่เดียวของทั้งตัวชี้วัด เช่น "หัวหน้าฝ่าย")
            อันนี้เป็นการบันทึกจริงต่องวดว่าใครตรวจ/กำหนดแก้ไขเสร็จเมื่อไหร่ — คอลัมน์มีอยู่แล้วในฐานข้อมูล
            และ action รองรับอยู่แล้ว แค่ไม่เคยมีช่องกรอกมาก่อน */}
        <label className="block text-xs font-medium">
          ผู้ตรวจสอบ/รับรอง (งวดนี้)
          <input
            className="mt-1 h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
            value={verifierName}
            disabled={disabled}
            onChange={(e) => setVerifierName(e.target.value)}
          />
        </label>
        <label className="block text-xs font-medium">
          กำหนดเสร็จ
          <input
            type="date"
            className="mt-1 h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
            value={dueDate}
            disabled={disabled}
            onChange={(e) => setDueDate(e.target.value)}
          />
        </label>
        <label className="block text-xs font-medium md:col-span-2">
          หมายเหตุ
          <input
            className="mt-1 h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
            value={remark}
            disabled={disabled}
            onChange={(e) => setRemark(e.target.value)}
          />
        </label>
      </div>
      {error && <p className="text-xs text-destructive">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          disabled={disabled || saving}
          onClick={async () => {
            setSaving(true);
            setError("");
            const res = await saveKpiNote({
              metricId,
              periodYear: year,
              periodMonth: month,
              verifierName,
              reasonNotMet,
              rootCause,
              correctiveAction,
              owner,
              dueDate: dueDate || null,
              fixStatus,
              remark,
            });
            setSaving(false);
            if (res.success) {
              // บั๊กเดิม: บันทึกลง DB สำเร็จจริงแต่ revalidatePath("/kpi") ชี้ผิดหน้า (หน้าจริงคือ
              // /kpi/[metricKey]) และไม่มี router.refresh() เลย จอเลยไม่เปลี่ยนจนกว่าจะรีเฟรชเอง
              router.refresh();
              onClose();
            } else {
              setError(res.error ?? "บันทึกไม่สำเร็จ");
            }
          }}
        >
          {saving ? "กำลังบันทึก…" : "บันทึกคำอธิบาย"}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onClose}>
          ปิด
        </Button>
      </div>
    </div>
  );
}
