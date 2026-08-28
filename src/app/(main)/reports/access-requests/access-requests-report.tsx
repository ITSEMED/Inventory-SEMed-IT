"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid,
  Cell, PieChart, Pie, Legend,
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Select } from "@/components/ui/select";
import { DatePicker } from "@/components/ui/date-picker";
import { cn, formatDate } from "@/lib/utils";
import { downloadCsv } from "@/lib/export/csv";
import { downloadXlsxSingle } from "@/lib/export/xlsx";
import { useInkSaver } from "@/lib/export/use-ink-saver";
import { InkSaverToggle } from "@/components/reports/ink-saver-toggle";
import { Download, CalendarRange, Building2, KeyRound, FileSpreadsheet, FileText, Users, Loader2, Printer } from "lucide-react";
import { ChartTooltip, CHART_CURSOR } from "@/components/ui/chart-tooltip";
import { CHART_COLOR } from "@/lib/chart-palette";
import { accessRequestKindLabel } from "@/lib/access-request-flow";
import type { AccessRequestKind } from "@prisma/client";

export interface AccessRequestReportRow {
  id: number;
  requestNo: string;
  kind: AccessRequestKind;
  status: string;
  fullName: string;
  employeeId: number | null;
  departmentId: number | null;
  departmentName: string | null;
  jobTitle: string | null;
  systemNames: string;
  createdAt: string; // ISO
  submittedAt: string | null;
  decidedAt: string | null;
  completedAt: string | null;
  stepsTotal: number;
  stepsDone: number;
}

interface Props {
  rows: AccessRequestReportRow[];
  departments: { id: number; name: string }[];
}

const STATUS_TH: Record<string, string> = {
  draft: "ร่าง", pending: "รออนุมัติ", rejected: "ไม่อนุมัติ", approved: "อนุมัติแล้ว",
  provisioning: "IT กำลังดำเนินการ", completed: "เสร็จสิ้น", cancelled: "ยกเลิกแล้ว",
};

const STATUS_BADGE: Record<string, "active" | "spare" | "repair" | "retired" | "lost"> = {
  draft: "spare", pending: "repair", rejected: "lost", approved: "active",
  provisioning: "repair", completed: "active", cancelled: "retired",
};

const STATUS_ORDER = ["draft", "pending", "approved", "provisioning", "completed", "rejected", "cancelled"] as const;
const KIND_ORDER: AccessRequestKind[] = ["grant", "modify", "revoke"];

const CYAN = CHART_COLOR.primary;
const BLUE = CHART_COLOR.violet;
const AMBER = CHART_COLOR.warm;
const VIOLET = CHART_COLOR.violet;
const CATEGORY_COLORS = [CYAN, BLUE, AMBER, VIOLET];

type GroupBy = "week" | "month" | "year";

function isoWeekKey(d: Date) {
  const date = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((date.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${date.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
}

const PDF_TH_MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];

function monthKey(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}
function yearKey(d: Date) {
  return String(d.getFullYear() + 543); // พ.ศ.
}
function groupKey(d: Date, groupBy: GroupBy) {
  if (groupBy === "week") return isoWeekKey(d);
  if (groupBy === "year") return yearKey(d);
  return monthKey(d);
}

/** ลิงก์ดาวน์โหลด PDF รวมทุกใบของคนคนนี้ — เลือก employeeId ถ้ามีอย่างน้อยหนึ่งคำขอผูกไว้ (แม่นกว่า
 *  ชื่อ เพราะคนละชื่อซ้ำกันได้) ไม่งั้น fallback ไปกรองด้วยชื่อ-นามสกุลตรงตัว (ดู print-all/route.ts) */
function printAllHref(row: { fullName: string; employeeId: number | null }): string {
  if (row.employeeId != null) return `/api/access-request/print-all?employeeId=${row.employeeId}`;
  const [firstName, ...rest] = row.fullName.split(" ");
  return `/api/access-request/print-all?firstName=${encodeURIComponent(firstName ?? "")}&lastName=${encodeURIComponent(rest.join(" "))}`;
}

export function AccessRequestsReport({ rows, departments }: Props) {
  const [kindFilter, setKindFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [deptFilter, setDeptFilter] = useState<string>("all");
  const [personFilter, setPersonFilter] = useState<string>("all");
  const [dateFrom, setDateFrom] = useState<string>("");
  const [dateTo, setDateTo] = useState<string>("");
  const [groupBy, setGroupBy] = useState<GroupBy>("month");
  const [pdfLoading, setPdfLoading] = useState(false);
  const [inkSaver, setInkSaver] = useInkSaver();

  const statusLabel = (k: string) => STATUS_TH[k] ?? k;

  const filtered = useMemo(() => {
    return rows.filter((r) => {
      if (kindFilter !== "all" && r.kind !== kindFilter) return false;
      if (statusFilter !== "all" && r.status !== statusFilter) return false;
      if (deptFilter !== "all" && String(r.departmentId ?? "none") !== deptFilter) return false;
      if (personFilter !== "all" && r.fullName !== personFilter) return false;
      const created = new Date(r.createdAt);
      if (dateFrom && created < new Date(dateFrom)) return false;
      if (dateTo && created > new Date(dateTo + "T23:59:59")) return false;
      return true;
    });
  }, [rows, kindFilter, statusFilter, deptFilter, personFilter, dateFrom, dateTo]);

  const stats = useMemo(() => {
    const s = { total: filtered.length, pending: 0, approved: 0, provisioning: 0, completed: 0, rejectedOrCancelled: 0 };
    const people = new Set<string>();
    for (const r of filtered) {
      if (r.status === "pending") s.pending++;
      else if (r.status === "approved") s.approved++;
      else if (r.status === "provisioning") s.provisioning++;
      else if (r.status === "completed") s.completed++;
      else if (r.status === "rejected" || r.status === "cancelled") s.rejectedOrCancelled++;
      people.add(r.fullName);
    }
    return { ...s, people: people.size };
  }, [filtered]);

  // เวลาอนุมัติเฉลี่ย (วัน) จากใบที่ตัดสินใจแล้ว (decidedAt − submittedAt)
  const decideTime = useMemo(() => {
    const durs: number[] = [];
    for (const r of filtered) {
      if (!r.decidedAt || !r.submittedAt) continue;
      const d = (new Date(r.decidedAt).getTime() - new Date(r.submittedAt).getTime()) / 86400000;
      if (d >= 0) durs.push(d);
    }
    if (durs.length === 0) return { avg: null as number | null, count: 0 };
    return { avg: durs.reduce((a, b) => a + b, 0) / durs.length, count: durs.length };
  }, [filtered]);

  // รายชื่อผู้ขอ (ไม่ซ้ำ) พร้อมจำนวนครั้ง — อิงจาก rows ทั้งชุดเสมอ กัน dropdown หดตอนกรอง
  const personCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of rows) map.set(r.fullName, (map.get(r.fullName) ?? 0) + 1);
    return Array.from(map.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "th"));
  }, [rows]);

  const topRequesters = useMemo(() => {
    const map = new Map<string, { count: number; employeeId: number | null }>();
    for (const r of filtered) {
      const cur = map.get(r.fullName) ?? { count: 0, employeeId: null };
      cur.count++;
      if (cur.employeeId == null && r.employeeId != null) cur.employeeId = r.employeeId;
      map.set(r.fullName, cur);
    }
    return Array.from(map.entries())
      .map(([name, v]) => ({ name, count: v.count, employeeId: v.employeeId }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);
  }, [filtered]);

  const trendData = useMemo(() => {
    const map = new Map<string, { opened: number; completed: number }>();
    const bump = (key: string, f: "opened" | "completed") => {
      const cur = map.get(key) ?? { opened: 0, completed: 0 };
      cur[f]++; map.set(key, cur);
    };
    for (const r of filtered) {
      bump(groupKey(new Date(r.createdAt), groupBy), "opened");
      if (r.completedAt) bump(groupKey(new Date(r.completedAt), groupBy), "completed");
    }
    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([period, v]) => ({ period, count: v.opened, completed: v.completed }));
  }, [filtered, groupBy]);

  const byMonthPdf = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of filtered) {
      const d = new Date(r.createdAt);
      const k = `${d.getFullYear()}-${d.getMonth()}`;
      map.set(k, (map.get(k) ?? 0) + 1);
    }
    return Array.from(map.entries())
      .map(([k, n]) => { const [y, m] = k.split("-").map(Number); return { label: `${PDF_TH_MONTHS[m]} ${y + 543}`, n, sort: y * 12 + m }; })
      .sort((a, b) => a.sort - b.sort);
  }, [filtered]);

  const byDepartment = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of filtered) map.set(r.departmentName ?? "ไม่ระบุ", (map.get(r.departmentName ?? "ไม่ระบุ") ?? 0) + 1);
    return Array.from(map.entries()).map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count).slice(0, 10);
  }, [filtered]);

  const byKind = useMemo(() => {
    const map = new Map<AccessRequestKind, number>();
    for (const r of filtered) map.set(r.kind, (map.get(r.kind) ?? 0) + 1);
    return KIND_ORDER.filter((k) => map.has(k)).map((k) => ({ name: accessRequestKindLabel(k), value: map.get(k) ?? 0 }));
  }, [filtered]);

  const fileStamp = () => new Date().toISOString().slice(0, 10);

  function exportCsv() {
    const headers = ["เลขที่คำขอ", "ประเภท", "ผู้ขอ", "แผนก", "ตำแหน่ง", "ระบบที่ขอ", "สถานะ", "วันที่ยื่น", "วันที่ตัดสินขั้นสุดท้าย", "วันที่เสร็จสิ้น"];
    const dataRows = filtered.map((r) => [
      r.requestNo, accessRequestKindLabel(r.kind), r.fullName, r.departmentName ?? "", r.jobTitle ?? "",
      r.systemNames, statusLabel(r.status), formatDate(r.createdAt),
      r.decidedAt ? formatDate(r.decidedAt) : "-", r.completedAt ? formatDate(r.completedAt) : "-",
    ]);
    downloadCsv(`access-requests-${fileStamp()}`, headers, dataRows);
  }

  function exportXlsx() {
    const dataRows = filtered.map((r) => ({
      "เลขที่คำขอ": r.requestNo,
      "ประเภท": accessRequestKindLabel(r.kind),
      "ผู้ขอ": r.fullName,
      "แผนก": r.departmentName ?? "",
      "ตำแหน่ง": r.jobTitle ?? "",
      "ระบบที่ขอ": r.systemNames,
      "สถานะ": statusLabel(r.status),
      "วันที่ยื่น": formatDate(r.createdAt),
      "วันที่ตัดสินขั้นสุดท้าย": r.decidedAt ? formatDate(r.decidedAt) : "-",
      "วันที่เสร็จสิ้น": r.completedAt ? formatDate(r.completedAt) : "-",
    }));
    downloadXlsxSingle(`access-requests-${fileStamp()}`, "requests", dataRows);
  }

  function filterSummary(): string {
    const parts: string[] = [];
    parts.push(`ประเภท: ${kindFilter === "all" ? "ทุกประเภท" : accessRequestKindLabel(kindFilter as AccessRequestKind)}`);
    parts.push(`สถานะ: ${statusFilter === "all" ? "ทุกสถานะ" : statusLabel(statusFilter)}`);
    parts.push(`แผนก: ${deptFilter === "all" ? "ทุกแผนก" : deptFilter === "none" ? "ไม่ระบุแผนก" : departments.find((d) => String(d.id) === deptFilter)?.name ?? deptFilter}`);
    parts.push(`ผู้ขอ: ${personFilter === "all" ? "ทุกคน" : personFilter}`);
    if (dateFrom || dateTo) parts.push(`ช่วงวันที่: ${dateFrom ? formatDate(dateFrom) : "…"} – ${dateTo ? formatDate(dateTo) : "…"}`);
    return parts.join("  ·  ");
  }

  async function exportPdf() {
    setPdfLoading(true);
    try {
      const { downloadReportPdf } = await import("@/lib/export/report-document");
      await downloadReportPdf({
        title: "รายงานคำขอสิทธิ์ใช้งานระบบ",
        org: "โรงพยาบาลซีเมดลีฟวิ่งแคร์ · แผนกเทคโนโลยีสารสนเทศ",
        docSlug: "access-requests",
        inkSaver,
        logo: true,
        generatedAt: new Intl.DateTimeFormat("th-TH", { dateStyle: "long", timeStyle: "short" }).format(new Date()),
        filterSummary: filterSummary(),
        appendix: true,
        kpis: [
          { label: "ทั้งหมด", value: String(stats.total) },
          { label: statusLabel("pending"), value: String(stats.pending) },
          { label: statusLabel("approved"), value: String(stats.approved) },
          { label: statusLabel("provisioning"), value: String(stats.provisioning) },
          { label: statusLabel("completed"), value: String(stats.completed) },
          { label: "ไม่อนุมัติ/ยกเลิก", value: String(stats.rejectedOrCancelled) },
          { label: "ผู้ขอ (คน)", value: String(stats.people) },
          { label: "เวลาอนุมัติเฉลี่ย", value: decideTime.avg == null ? "—" : `${decideTime.avg.toFixed(1)} วัน` },
        ],
        charts: [
          ...(byMonthPdf.length ? [{ type: "column" as const, heading: "คำขอเปิดใหม่รายเดือน", items: byMonthPdf.map((m) => ({ name: m.label, count: m.n })) }] : []),
          { type: "ranked" as const, heading: "ผู้ขอบ่อยที่สุด", items: topRequesters.map((r) => ({ name: r.name, count: r.count })) },
          { type: "ranked" as const, heading: "แผนกที่ขอมากสุด", items: byDepartment },
        ],
        table: {
          heading: `รายการคำขอ (${filtered.length} รายการ)`,
          columns: ["เลขที่", "ประเภท", "ผู้ขอ", "แผนก", "ระบบที่ขอ", "สถานะ", "วันที่ยื่น"],
          colFlex: [1.3, 1, 1.5, 1.2, 1.8, 1.2, 1.2],
          rows: filtered.map((r) => [
            r.requestNo, accessRequestKindLabel(r.kind), r.fullName, r.departmentName ?? "-",
            r.systemNames || "-", statusLabel(r.status), formatDate(r.createdAt),
          ]),
        },
      }, `access-requests-${fileStamp()}.pdf`);
    } catch (e) {
      console.error("export PDF failed", e);
      toast.error("สร้าง PDF ไม่สำเร็จ: " + (e as Error).message);
    } finally {
      setPdfLoading(false);
    }
  }

  return (
    <div className="print-root space-y-6">
      {/* Filters */}
      <Card className="no-print">
        <CardContent className="flex flex-wrap items-end gap-3 p-4">
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-muted-foreground">ประเภท</label>
            <Select aria-label="ประเภท" value={kindFilter} onChange={(e) => setKindFilter(e.target.value)}
              className="h-11 rounded-lg border border-border bg-muted/50 px-3 text-xs focus:border-primary/50 focus:outline-none sm:h-9">
              <option value="all">ทุกประเภท</option>
              {KIND_ORDER.map((k) => <option key={k} value={k}>{accessRequestKindLabel(k)}</option>)}
            </Select>
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-muted-foreground">สถานะ</label>
            <Select aria-label="สถานะ" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}
              className="h-11 rounded-lg border border-border bg-muted/50 px-3 text-xs focus:border-primary/50 focus:outline-none sm:h-9">
              <option value="all">ทุกสถานะ</option>
              {STATUS_ORDER.map((k) => <option key={k} value={k}>{statusLabel(k)}</option>)}
            </Select>
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-muted-foreground">แผนก</label>
            <Select aria-label="แผนก" value={deptFilter} onChange={(e) => setDeptFilter(e.target.value)}
              className="h-11 rounded-lg border border-border bg-muted/50 px-3 text-xs focus:border-primary/50 focus:outline-none sm:h-9">
              <option value="all">ทุกแผนก</option>
              {departments.map((d) => <option key={d.id} value={String(d.id)}>{d.name}</option>)}
              <option value="none">ไม่ระบุแผนก</option>
            </Select>
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-muted-foreground">ผู้ขอ</label>
            <Select aria-label="ผู้ขอ" value={personFilter} onChange={(e) => setPersonFilter(e.target.value)}
              className="h-11 rounded-lg border border-border bg-muted/50 px-3 text-xs focus:border-primary/50 focus:outline-none sm:h-9">
              <option value="all">ทุกคน ({personCounts.length} คน)</option>
              {personCounts.map((p) => <option key={p.name} value={p.name}>{p.name} ({p.count} ใบ)</option>)}
            </Select>
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-muted-foreground">ตั้งแต่วันที่</label>
            <DatePicker value={dateFrom} onChange={setDateFrom} placeholder="ตั้งแต่วันที่" className="text-xs" />
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-muted-foreground">ถึงวันที่</label>
            <DatePicker value={dateTo} onChange={setDateTo} placeholder="ถึงวันที่" className="text-xs" />
          </div>

          <div className="ml-auto flex flex-wrap items-center gap-2">
            {personFilter !== "all" && (
              <a
                href={printAllHref({ fullName: personFilter, employeeId: filtered.find((r) => r.fullName === personFilter)?.employeeId ?? null })}
                target="_blank" rel="noopener noreferrer"
                className="flex h-11 items-center gap-1.5 rounded-lg bg-warm/15 px-3 text-xs font-semibold text-warm transition-colors hover:bg-warm/25 sm:h-9"
              >
                <Printer className="h-3.5 w-3.5" /> ปริ้นทุกใบของ {personFilter}
              </a>
            )}
            <InkSaverToggle value={inkSaver} onChange={setInkSaver} />
            <button onClick={exportCsv} className="flex h-11 items-center gap-1.5 rounded-lg border border-border bg-muted/40 px-3 text-xs font-medium transition-colors hover:bg-muted/70 sm:h-9">
              <Download className="h-3.5 w-3.5" /> CSV
            </button>
            <button onClick={exportXlsx} className="flex h-11 items-center gap-1.5 rounded-lg border border-border bg-muted/40 px-3 text-xs font-medium transition-colors hover:bg-muted/70 sm:h-9">
              <FileSpreadsheet className="h-3.5 w-3.5" /> Excel
            </button>
            <button onClick={exportPdf} disabled={pdfLoading} aria-label="ดาวน์โหลดรายงาน PDF" className="flex h-11 items-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground transition-[filter] hover:brightness-110 disabled:opacity-60 sm:h-9">
              {pdfLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileText className="h-3.5 w-3.5" />}
              {pdfLoading ? "กำลังสร้าง…" : "ดาวน์โหลด PDF"}
            </button>
          </div>
        </CardContent>
      </Card>

      {/* Stat cards */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7">
        {[
          { label: "ทั้งหมด", value: String(stats.total), color: "text-primary" },
          { label: statusLabel("pending"), value: String(stats.pending), color: "text-warm" },
          { label: statusLabel("approved"), value: String(stats.approved), color: "text-primary" },
          { label: statusLabel("provisioning"), value: String(stats.provisioning), color: "text-warm" },
          { label: statusLabel("completed"), value: String(stats.completed), color: "text-primary" },
          { label: "ไม่อนุมัติ/ยกเลิก", value: String(stats.rejectedOrCancelled), color: "text-destructive" },
          { label: "ผู้ขอ (คน)", value: String(stats.people), color: "text-violet" },
        ].map((s) => (
          <Card key={s.label}>
            <CardContent className="p-4">
              <p className="truncate text-xs text-muted-foreground">{s.label}</p>
              <p className={cn("kpi-value mt-1", s.color)}>{s.value}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <p className="-mt-2 text-2xs text-muted-foreground">
        เวลาอนุมัติเฉลี่ย (ยื่น → ตัดสินขั้นสุดท้าย): <b>{decideTime.avg == null ? "—" : `${decideTime.avg.toFixed(1)} วัน`}</b>
        {decideTime.count > 0 && ` (จาก ${decideTime.count} ใบ)`}
      </p>

      {/* Trend chart */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <CardTitle className="flex items-center gap-2 text-sm font-semibold">
            <CalendarRange className="h-4 w-4 text-primary" /> แนวโน้มคำขอสิทธิ์
          </CardTitle>
          <div className="flex gap-1">
            {(["week", "month", "year"] as GroupBy[]).map((g) => (
              <button key={g} onClick={() => setGroupBy(g)}
                className={cn("rounded-lg px-2.5 py-1 text-xs font-medium transition-colors", groupBy === g ? "bg-primary/10 text-primary" : "text-muted-foreground hover:bg-muted/40")}>
                {g === "week" ? "รายสัปดาห์" : g === "month" ? "รายเดือน" : "รายปี"}
              </button>
            ))}
          </div>
        </CardHeader>
        <CardContent>
          {trendData.length === 0 ? (
            <p className="py-8 text-center text-xs text-muted-foreground">ไม่มีข้อมูลในช่วงที่เลือก</p>
          ) : (
            <ResponsiveContainer width="100%" height={240}>
              <BarChart aria-hidden="true" accessibilityLayer={false} data={trendData} margin={{ left: 4, right: 16, top: 8, bottom: 4 }}>
                <defs>
                  <linearGradient id="arTrend" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={CYAN} stopOpacity={0.98} />
                    <stop offset="100%" stopColor={CYAN} stopOpacity={0.35} />
                  </linearGradient>
                  <linearGradient id="arDone" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={VIOLET} stopOpacity={0.95} />
                    <stop offset="100%" stopColor={VIOLET} stopOpacity={0.32} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} stroke="hsl(var(--border))" strokeDasharray="3 3" />
                <XAxis dataKey="period" tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} stroke="hsl(var(--border))" />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} stroke="hsl(var(--border))" width={32} />
                <Tooltip content={<ChartTooltip />} cursor={CHART_CURSOR} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="count" name="ยื่นใหม่" radius={[6, 6, 0, 0]} fill="url(#arTrend)" />
                <Bar dataKey="completed" name="เสร็จสิ้น" radius={[6, 6, 0, 0]} fill="url(#arDone)" />
              </BarChart>
            </ResponsiveContainer>
          )}
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* By kind */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm font-semibold">
              <KeyRound className="h-4 w-4 text-primary" /> แยกตามประเภทคำขอ
            </CardTitle>
          </CardHeader>
          <CardContent>
            {byKind.length === 0 ? (
              <p className="py-8 text-center text-xs text-muted-foreground">ไม่มีข้อมูล</p>
            ) : (
              <ResponsiveContainer width="100%" height={260}>
                <PieChart aria-hidden="true" accessibilityLayer={false}>
                  <defs>
                    {CATEGORY_COLORS.map((c, i) => (
                      <linearGradient key={i} id={`arCat${i}`} x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={c} stopOpacity={1} />
                        <stop offset="100%" stopColor={c} stopOpacity={0.55} />
                      </linearGradient>
                    ))}
                  </defs>
                  <Pie rootTabIndex={-1} data={byKind} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={50} outerRadius={85} paddingAngle={3} cornerRadius={6}>
                    {byKind.map((_, i) => <Cell key={i} fill={`url(#arCat${i % CATEGORY_COLORS.length})`} />)}
                  </Pie>
                  <Tooltip content={<ChartTooltip hideLabel />} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        {/* By department */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm font-semibold">
              <Building2 className="h-4 w-4 text-primary" /> แยกตามแผนก (Top 10)
            </CardTitle>
          </CardHeader>
          <CardContent>
            {byDepartment.length === 0 ? (
              <p className="py-8 text-center text-xs text-muted-foreground">ไม่มีข้อมูล</p>
            ) : (
              <ResponsiveContainer width="100%" height={260}>
                <BarChart aria-hidden="true" accessibilityLayer={false} data={byDepartment} layout="vertical" margin={{ left: 8, right: 24, top: 4, bottom: 4 }}>
                  <defs>
                    <linearGradient id="arDept" x1="0" y1="0" x2="1" y2="0">
                      <stop offset="0%" stopColor={BLUE} stopOpacity={0.95} />
                      <stop offset="100%" stopColor={BLUE} stopOpacity={0.4} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid horizontal={false} stroke="hsl(var(--border))" strokeDasharray="3 3" />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} stroke="hsl(var(--border))" />
                  <YAxis type="category" dataKey="name" width={110} tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} stroke="hsl(var(--border))" />
                  <Tooltip content={<ChartTooltip />} cursor={CHART_CURSOR} />
                  <Bar dataKey="count" name="จำนวนคำขอ" radius={[0, 6, 6, 0]} fill="url(#arDept)" />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>

      {/* By requester (ใครขอบ่อย + ปริ้นรวม) */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <CardTitle className="flex items-center gap-2 text-sm font-semibold">
            <Users className="h-4 w-4 text-primary" /> ผู้ขอบ่อยที่สุด (Top 10)
          </CardTitle>
          {personFilter !== "all" && (
            <button onClick={() => setPersonFilter("all")} className="rounded-lg px-2.5 py-1 text-xs font-medium text-primary transition-colors hover:bg-primary/10">
              ล้างตัวกรองผู้ขอ ✕
            </button>
          )}
        </CardHeader>
        <CardContent>
          {topRequesters.length === 0 ? (
            <p className="py-8 text-center text-xs text-muted-foreground">ไม่มีข้อมูล</p>
          ) : (
            <div className="space-y-1.5">
              {topRequesters.map((p) => (
                <div key={p.name} className="flex items-center justify-between gap-3 rounded-lg px-2 py-1.5 hover:bg-muted/30">
                  <button onClick={() => setPersonFilter(p.name)} className="min-w-0 flex-1 truncate text-left text-xs text-foreground hover:text-primary">
                    {p.name} <span className="text-muted-foreground">({p.count} ใบ)</span>
                  </button>
                  <a
                    href={printAllHref({ fullName: p.name, employeeId: p.employeeId })}
                    target="_blank" rel="noopener noreferrer"
                    className="flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-2xs font-medium text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground"
                    title={`ปริ้นทุกใบของ ${p.name}`}
                  >
                    <Printer className="h-3 w-3" /> ปริ้นทุกใบ
                  </a>
                </div>
              ))}
            </div>
          )}
          <p className="mt-1 text-2xs text-muted-foreground">กดชื่อเพื่อกรองเฉพาะคนนั้น · กด &quot;ปริ้นทุกใบ&quot; เพื่อรวมทุกฟอร์มของคนนั้นเป็น PDF เดียว</p>
        </CardContent>
      </Card>

      {/* Filtered table */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-semibold">รายการที่ตรงกับตัวกรอง ({filtered.length})</CardTitle>
        </CardHeader>
        <CardContent className="hidden overflow-x-auto p-0 sm:block">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-border text-left text-xs uppercase tracking-wider text-muted-foreground">
                <th className="px-4 py-2.5">เลขที่</th>
                <th className="px-4 py-2.5">ประเภท</th>
                <th className="px-4 py-2.5">ผู้ขอ</th>
                <th className="px-4 py-2.5">แผนก</th>
                <th className="px-4 py-2.5">ระบบที่ขอ</th>
                <th className="px-4 py-2.5">สถานะ</th>
                <th className="px-4 py-2.5">วันที่ยื่น</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered.slice(0, 100).map((r) => (
                <tr key={r.id} className="hover:bg-muted/20">
                  <td className="px-4 py-2.5 font-mono text-primary">{r.requestNo}</td>
                  <td className="px-4 py-2.5 text-muted-foreground">{accessRequestKindLabel(r.kind)}</td>
                  <td className="px-4 py-2.5">{r.fullName}</td>
                  <td className="px-4 py-2.5 text-muted-foreground">{r.departmentName ?? "-"}</td>
                  <td className="max-w-[16rem] truncate px-4 py-2.5 text-muted-foreground" title={r.systemNames}>{r.systemNames || "-"}</td>
                  <td className="px-4 py-2.5"><Badge variant={STATUS_BADGE[r.status] ?? "spare"}>{statusLabel(r.status)}</Badge></td>
                  <td className="px-4 py-2.5 text-muted-foreground">{formatDate(r.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {filtered.length > 100 && (
            <p className="px-4 py-3 text-xs text-muted-foreground">แสดง 100 จาก {filtered.length} รายการ — ใช้ Export CSV เพื่อดูทั้งหมด</p>
          )}
          {filtered.length === 0 && (
            <p className="px-4 py-8 text-center text-xs text-muted-foreground">ไม่มีรายการที่ตรงกับตัวกรอง</p>
          )}
        </CardContent>

        <CardContent className="space-y-2 p-3 sm:hidden">
          {filtered.length === 0 ? (
            <p className="py-8 text-center text-xs text-muted-foreground">ไม่มีรายการที่ตรงกับตัวกรอง</p>
          ) : (
            <>
              {filtered.slice(0, 100).map((r) => (
                <div key={r.id} className="space-y-1.5 rounded-xl border border-border p-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-mono text-xs text-primary">{r.requestNo}</span>
                    <Badge variant={STATUS_BADGE[r.status] ?? "spare"}>{statusLabel(r.status)}</Badge>
                  </div>
                  <p className="text-sm font-medium text-foreground">{r.fullName}</p>
                  <p className="text-2xs text-muted-foreground">{accessRequestKindLabel(r.kind)} · {r.departmentName ?? "-"} · {formatDate(r.createdAt)}</p>
                  {r.systemNames && <p className="text-2xs text-muted-foreground">{r.systemNames}</p>}
                </div>
              ))}
              {filtered.length > 100 && (
                <p className="py-2 text-center text-2xs text-muted-foreground">แสดง 100 จาก {filtered.length} รายการ — ใช้ Export CSV เพื่อดูทั้งหมด</p>
              )}
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
