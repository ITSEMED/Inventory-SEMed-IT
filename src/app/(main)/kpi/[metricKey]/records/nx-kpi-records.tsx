"use client";

import { useState } from "react";
import Link from "@/components/ui/link";
import { toast } from "sonner";
import { Check, ChevronLeft, ChevronRight, Download, FileDown, MoreHorizontal, Printer } from "lucide-react";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "@/components/repairs/nx-repair-report.css";
import "@/components/kpi/nx-kpi.css";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Status } from "@/components/kpi/nx-kpi-parts";
import { downloadCsv } from "@/lib/export/csv";
import type { ReportSpec } from "@/lib/export/report-document";
import { REPORT_FONT_PT_CHOICES } from "@/lib/export/report-font";
import { useInkSaver } from "@/lib/export/use-ink-saver";
import { useReportFontPt } from "@/lib/export/use-report-font-pt";
import type { KpiRecord, KpiRecordOutcome, KpiStatus } from "@/lib/kpi/compute";

export type RecordsPeriod = {
  month: number;
  label: string;
  short: string;
  status: KpiStatus;
  statusLabel: string;
  valueText: string;
  extras: { key: string; label: string; value: number }[];
  records: KpiRecord[];
};

const OUTCOMES: { key: KpiRecordOutcome; label: string }[] = [
  { key: "missed", label: "ไม่ถึงเป้า" },
  { key: "excluded", label: "ตัดออก / รอผล" },
  { key: "counted", label: "นับเข้าเป้า" },
];
const ORDER: Record<KpiRecordOutcome, number> = { missed: 0, excluded: 1, counted: 2 };
const PAGE = 25;

/**
 * รายการที่นับของ KPI ทั้งปี (/kpi/[metricKey]/records) — แบบ B ธีม nx: ตารางเดียว เลือกงวดและกรองตามผล แบ่งหน้า
 * (เดิมแยกเป็นกล่องต่องวด ต้องเลื่อนผ่านทุกงวดเพื่อหาใบที่ไม่ถึงเป้า)
 * CSV ได้ครบทุกแถวเสมอ · หน้าจอและ PDF จำกัดงวดละ maxPerPeriod แถว (ใบซ่อมทั้งปีอาจหลักพันแถว)
 */
export function NxKpiRecords({ metricKey, metricName, code, year, columns, periods, pdfSpec, pdfName, maxPerPeriod, initialMonth }: {
  metricKey: string;
  metricName: string;
  code: string;
  year: number;
  columns: string[];
  periods: RecordsPeriod[];
  pdfSpec: ReportSpec;
  pdfName: string;
  maxPerPeriod: number;
  /** ?m= จากปุ่ม "ดูรายการทั้งปี" ในหน้าต่างของงวด — เปิดมาที่งวดนั้นเลย */
  initialMonth: number | null;
}) {
  const [month, setMonth] = useState<number | null>(initialMonth != null && periods.some((p) => p.month === initialMonth) ? initialMonth : null);
  const [outcome, setOutcome] = useState<KpiRecordOutcome | "">("");
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState<"" | "download" | "print">("");
  const [inkSaver, setInkSaver] = useInkSaver();
  const [fontPt, setFontPt] = useReportFontPt();
  const be = year + 543;

  const withRecords = periods.filter((p) => p.records.length > 0);
  const scope = month == null ? periods : periods.filter((p) => p.month === month);
  const base = scope.flatMap((p) => p.records.slice(0, maxPerPeriod).map((r) => ({ p, r })));
  const list = base.filter((x) => !outcome || x.r.outcome === outcome).sort((a, b) => ORDER[a.r.outcome] - ORDER[b.r.outcome] || a.p.month - b.p.month);
  const pages = Math.max(1, Math.ceil(list.length / PAGE));
  const cur = Math.min(page, pages - 1);
  const shown = list.slice(cur * PAGE, cur * PAGE + PAGE);
  const truncated = scope.filter((p) => p.records.length > maxPerPeriod);
  const picked = month == null ? null : periods.find((p) => p.month === month) ?? null;
  const count = (o: KpiRecordOutcome | "") => base.filter((x) => !o || x.r.outcome === o).length;
  const pick = (fn: () => void) => { fn(); setPage(0); };

  function csv() {
    const headers = ["งวด", "รายการ", "ผล", "นับเข้าช่อง", ...columns];
    downloadCsv(`${metricName}.csv`, headers, periods.flatMap((p) => p.records.map((r) => [p.label, r.label, r.outcomeLabel, r.countsToward.join("+"), ...r.cells])));
  }
  async function pdf(action: "download" | "print") {
    setBusy(action);
    try {
      const spec = { ...pdfSpec, inkSaver, page: { ...pdfSpec.page, fontPt } };
      const mod = await import("@/lib/export/report-document");
      if (action === "download") await mod.downloadReportPdf(spec, `${pdfName}.pdf`);
      else await mod.printReportPdf(spec);
    } catch (e) {
      console.error("kpi records pdf failed", e);
      toast.error(`${action === "download" ? "สร้าง PDF ไม่สำเร็จ" : "พิมพ์ PDF ไม่สำเร็จ"}: ${(e as Error).message}`);
    } finally {
      setBusy("");
    }
  }

  const key = (o: KpiRecordOutcome | "", label: string) => (
    <button key={o || "all"} type="button" className="nxkpi-key" data-s={o || "all"} aria-pressed={outcome === o} onClick={() => pick(() => setOutcome(o))}>
      <b>{count(o)}</b>
      <span><i />{label}</span>
    </button>
  );

  return (
    <div className="nxr nxrp nxkpi">
      <div className="nxr-wrap nx-enter">
        <div className="nxkpi-crumb">
          <Link href={`/kpi?year=${year}`}><ChevronLeft aria-hidden="true" />ตัวชี้วัด KPI</Link>
          <Link href={`/kpi/${metricKey}?year=${year}`}>{code} {metricName}</Link>
          <span>รายการที่นับ</span>
        </div>

        <div className="nxrp-title">
          <div>
            <h1>รายการที่นับ — {metricName}</h1>
            <p>ปี {be} · ทุกใบที่ถูกนับ ไม่นับ หรือตัดออก พร้อมเหตุผล</p>
          </div>
          <div className="nxkpi-tools">
            <DropdownMenu>
              <DropdownMenuTrigger className="nxr-btn" aria-label="ตัวเลือกของ PDF"><MoreHorizontal aria-hidden="true" /></DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-64">
                {REPORT_FONT_PT_CHOICES.map((c) => (
                  <DropdownMenuItem key={c.pt} className="min-h-11 text-sm" role="menuitemradio" aria-checked={fontPt === c.pt} onSelect={(e) => { e.preventDefault(); setFontPt(c.pt); }}>
                    <Check className={`h-4 w-4 ${fontPt === c.pt ? "text-primary" : "text-transparent"}`} aria-hidden /> ตัวอักษรของ PDF {c.label} {c.pt}pt
                  </DropdownMenuItem>
                ))}
                <DropdownMenuItem className="min-h-11 text-sm" role="menuitemcheckbox" aria-checked={inkSaver} onSelect={(e) => { e.preventDefault(); setInkSaver(!inkSaver); }}>
                  <Check className={`h-4 w-4 ${inkSaver ? "text-primary" : "text-transparent"}`} aria-hidden /> PDF แบบประหยัดหมึก
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <button type="button" className="nxr-btn" onClick={csv}><FileDown aria-hidden="true" />ส่งออก CSV</button>
            <button type="button" className="nxr-btn" disabled={busy !== ""} onClick={() => pdf("download")}><Download aria-hidden="true" />{busy === "download" ? "กำลังสร้าง…" : "ดาวน์โหลด PDF"}</button>
            <button type="button" className="nxr-btn pri" disabled={busy !== ""} onClick={() => pdf("print")}><Printer aria-hidden="true" />{busy === "print" ? "กำลังสร้าง…" : "พิมพ์"}</button>
          </div>
        </div>

        <div className="nxkpi-jump" role="group" aria-label="เลือกงวด">
          <button type="button" className="nxr-btn" aria-pressed={month == null} onClick={() => pick(() => setMonth(null))}>ทั้งปี · {periods.reduce((n, p) => n + p.records.length, 0)} รายการ</button>
          {withRecords.map((p) => (
            <button key={p.month} type="button" className="nxr-btn" aria-pressed={month === p.month} onClick={() => pick(() => setMonth(p.month))}>
              {p.short} · {p.records.length} · {p.statusLabel} {p.valueText}
            </button>
          ))}
        </div>

        <div className="nxkpi-keys" role="group" aria-label="กรองรายการตามผล">
          {key("", "ทั้งหมด")}
          {OUTCOMES.map((o) => key(o.key, o.label))}
        </div>

        <section className="nx-card nx-still nxkpi-box">
          {picked && (
            <div className="nxkpi-ph">
              <h2>{picked.label} {be}</h2>
              <Status status={picked.status} />
              <strong>{picked.valueText}</strong>
              {picked.extras.map((x) => <small key={x.key}>{x.label}: {x.value}</small>)}
            </div>
          )}
          {truncated.map((p) => (
            <p key={p.month} className="nxkpi-hint">{p.label}: แสดง {maxPerPeriod} จาก {p.records.length} รายการ ใช้ปุ่ม CSV เพื่อดูครบ</p>
          ))}
          {list.length === 0 ? (
            <p className="nxkpi-empty">{base.length === 0 ? "ไม่มีรายการในช่วงที่เลือก" : "ไม่มีรายการที่ตรงกับตัวกรอง"}</p>
          ) : (
            <>
              <table className="nxkpi-rt">
                <thead>
                  <tr><th>รายการ</th><th>งวด</th><th>ผล</th>{columns.map((c) => <th key={c}>{c}</th>)}</tr>
                </thead>
                <tbody>
                  {shown.map(({ p, r }) => (
                    <tr key={`${p.month}:${r.id}`}>
                      <td className="no">{r.href ? <Link href={r.href}>{r.label}</Link> : r.label}</td>
                      <td data-l="งวด">{p.short}</td>
                      <td><Status status={r.outcome} label={r.outcomeLabel} /></td>
                      {r.cells.map((cell, i) => (
                        <td key={i} data-l={columns[i]} className={(cell?.length ?? 0) > 28 ? "w" : undefined}>{cell ?? "—"}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="nxkpi-pg">
                <span>{cur * PAGE + 1}–{cur * PAGE + shown.length} จาก {list.length} รายการ</span>
                {pages > 1 && (
                  <div>
                    <button type="button" className="nxr-btn" disabled={cur === 0} onClick={() => setPage(cur - 1)}><ChevronLeft aria-hidden="true" />ก่อนหน้า</button>
                    <button type="button" className="nxr-btn" disabled={cur >= pages - 1} onClick={() => setPage(cur + 1)}>ถัดไป<ChevronRight aria-hidden="true" /></button>
                  </div>
                )}
              </div>
            </>
          )}
        </section>

        {periods.some((p) => p.status === "future") && (
          <p className="nxkpi-hint">ยังไม่ถึงงวด: {periods.filter((p) => p.status === "future").map((p) => p.short).join(", ")}</p>
        )}
      </div>
    </div>
  );
}
