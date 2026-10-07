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
import { cn, formatDate, TH_TIME_ZONE, todayISOInThailand } from "@/lib/utils";
import { downloadCsv } from "@/lib/export/csv";
import { downloadXlsxSingle } from "@/lib/export/xlsx";
import { useInkSaver } from "@/lib/export/use-ink-saver";
import { InkSaverToggle } from "@/components/reports/ink-saver-toggle";
import { FontSizePicker } from "@/components/reports/font-size-picker";
import { useReportFontPt } from "@/lib/export/use-report-font-pt";
import { Download, CalendarRange, Building2, Wrench, FileSpreadsheet, FileText, Users, Loader2 } from "lucide-react";
import { STATUS_META as SHARED_STATUS_META } from "@/app/(main)/repairs/requests/shared";
import { ChartTooltip, CHART_CURSOR } from "@/components/ui/chart-tooltip";
import { REPAIR_OUTCOME_LABEL } from "@/lib/repair-outcome";
import { CHART_COLOR } from "@/lib/chart-palette";
import type { RepairOutcome } from "@prisma/client";
import { businessMinutesBetween, type BusinessHoursConfig } from "@/lib/business-hours";
import { fmtBusinessMinutes } from "@/lib/business-minutes-format";
import { computeTicketSla, slaPercent, type TicketInput } from "@/lib/kpi/compute";
import type { PreparedBy } from "@/lib/export/report-specs";

export interface RepairRequestRow {
  id: number;
  requestNo: string;
  reporterName: string;
  reporterPhone: string | null;
  departmentId: number | null;
  departmentName: string | null;
  problemTypes: string[];
  description: string;
  incidentDate: string | null;
  location: string;
  priority: string;
  status: string;
  createdAt: string; // ISO
  closedAt: string | null; // ISO — เวลาปิดงาน (closed/converted)
  /** เวลาที่ออกจากมือ IT ไปอยู่ที่ร้าน (แปลงเป็นใบซ่อม) — นาฬิกา SLA หยุดถาวรตั้งแต่จุดนี้
   *  (ตัวเดียวกับ handedOffAt ของ kpi/compute.ts) */
  handedOffAt: string | null;
  pauses: { startedAt: string; endedAt: string | null }[];
  /** ผลการซ่อมของใบซ่อมที่แปลงมาจากคำร้องนี้ (ถ้ายังไม่แปลง/ยังไม่ปิดงาน = null) */
  outcome: RepairOutcome | null;
}

function outcomeLabel(o: RepairOutcome | null): string {
  return o ? REPAIR_OUTCOME_LABEL[o] : "-";
}

interface Props {
  requests: RepairRequestRow[];
  departments: { id: number; name: string }[];
  /** ป้ายสถานะ/ความเร่งด่วนจากตัวตั้งค่าระบบ Ticket (ให้ตรงกับบอร์ด + หน้าตั้งค่า) */
  statusLabels: Record<string, string>;
  priorityLabels: Record<string, string>;
  /** ทั้ง 4 ตัวนี้ใช้ป้อน computeTicketSla() (kpi/compute.ts) ตัวเดียวกับที่ /kpi (M2) ใช้ — ห้าม
   *  คำนวณ %SLA เองจากช่อง createdAt/closedAt ตรง ๆ (ดู docs/adr/0015) */
  businessHoursConfig: BusinessHoursConfig;
  slaMinutes: Record<string, number>;
  slaDefaultMinutes: number;
  streamResolveMinutes: Record<string, number>;
  preparedBy?: PreparedBy;
}

const PROBLEM_TYPE_LABELS: Record<string, string> = {
  hardware: "Hardware",
  software: "Software",
  network: "Network",
  other: "อื่นๆ",
};

// สี/ป้าย fallback ต่อสถานะ — ดึงจากแหล่งเดียวของระบบ (requests/shared.ts)
// ป้ายที่แสดงจริงมาจาก ticket config ที่แอดมินตั้งเอง ตรงนี้เป็นแค่ค่าสำรอง
const STATUS_META: Record<string, { fallback: string; variant: "active" | "spare" | "repair" | "retired" | "lost" }> =
  Object.fromEntries(Object.entries(SHARED_STATUS_META).map(([k, v]) => [k, { fallback: v.label, variant: v.variant }]));

const PRIORITY_META: Record<string, { fallback: string; className: string }> = {
  low: { fallback: "ต่ำ", className: "border-violet/25 bg-violet/10 text-violet" },
  medium: { fallback: "ปานกลาง", className: "border-warm/25 bg-warm/10 text-warm" },
  high: { fallback: "สูง", className: "border-destructive/25 bg-destructive/10 text-destructive" },
};

// ลำดับสถานะสำหรับ dropdown/การ์ดสรุป
const STATUS_ORDER = ["new", "reviewing", "waiting_parts", "converted", "closed"] as const;

// สีกราฟ — ใช้โทเคนจาก chart-palette เท่านั้น ห้ามฮาร์ดโค้ด hex (ดู CLAUDE.md/chart-palette.ts)
const CYAN = CHART_COLOR.primary;
const BLUE = CHART_COLOR.violet;
const AMBER = CHART_COLOR.warm;
const RED = "hsl(var(--destructive))";
const VIOLET = CHART_COLOR.violet;
const CATEGORY_COLORS = [CYAN, BLUE, AMBER, VIOLET, RED];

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

export function RepairRequestsReport({
  requests, departments, statusLabels, priorityLabels,
  businessHoursConfig, slaMinutes, slaDefaultMinutes, streamResolveMinutes, preparedBy,
}: Props) {
  const [deptFilter, setDeptFilter] = useState<string>("all");
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [reporterFilter, setReporterFilter] = useState<string>("all");
  const [dateFrom, setDateFrom] = useState<string>("");
  const [dateTo, setDateTo] = useState<string>("");
  const [groupBy, setGroupBy] = useState<GroupBy>("month");
  const [pdfLoading, setPdfLoading] = useState(false);
  const [inkSaver, setInkSaver] = useInkSaver();
  const [fontPt, setFontPt] = useReportFontPt();

  // ป้ายข้อความ: ใช้ค่าจากตัวตั้งค่าก่อน แล้ว fallback เป็นค่าเดิม
  const statusLabel = (k: string) => statusLabels[k] ?? STATUS_META[k]?.fallback ?? k;
  const priorityLabel = (k: string) => priorityLabels[k] ?? PRIORITY_META[k]?.fallback ?? k;

  const filtered = useMemo(() => {
    return requests.filter((r) => {
      if (deptFilter !== "all" && String(r.departmentId ?? "none") !== deptFilter) return false;
      if (typeFilter !== "all" && !r.problemTypes.includes(typeFilter)) return false;
      if (statusFilter !== "all" && r.status !== statusFilter) return false;
      if (reporterFilter !== "all" && r.reporterName.trim() !== reporterFilter) return false;
      const created = new Date(r.createdAt);
      if (dateFrom && created < new Date(dateFrom)) return false;
      if (dateTo && created > new Date(dateTo + "T23:59:59")) return false;
      return true;
    });
  }, [requests, deptFilter, typeFilter, statusFilter, reporterFilter, dateFrom, dateTo]);

  const stats = useMemo(() => {
    const s = { total: filtered.length, new: 0, reviewing: 0, waiting_parts: 0, converted: 0, closed: 0, high: 0 };
    const reporters = new Set<string>();
    for (const r of filtered) {
      s[r.status as keyof typeof s] = (s[r.status as keyof typeof s] ?? 0) + 1;
      if (r.priority === "high") s.high++;
      if (r.reporterName.trim()) reporters.add(r.reporterName.trim());
    }
    return { ...s, reporters: reporters.size };
  }, [filtered]);

  // รายชื่อผู้แจ้ง (ไม่ซ้ำ) เรียงตามจำนวนครั้ง — ใช้ทั้ง dropdown และกราฟ "แจ้งบ่อยที่สุด"
  // อิงจาก requests ทั้งชุด (ไม่ผูกกับ reporterFilter) เพื่อให้ dropdown ไม่หดตอนเลือกคน
  const reporterCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of requests) {
      const name = r.reporterName.trim();
      if (name) map.set(name, (map.get(name) ?? 0) + 1);
    }
    return Array.from(map.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "th"));
  }, [requests]);

  const byReporter = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of filtered) {
      const name = r.reporterName.trim() || "ไม่ระบุ";
      map.set(name, (map.get(name) ?? 0) + 1);
    }
    return Array.from(map.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);
  }, [filtered]);

  // เวลาแก้เฉลี่ย (นาทีทำการ) จากคำร้องที่ปิดแล้ว — ต้องนับเฉพาะเวลาทำการเหมือนที่เหลือทั้งระบบ
  // (แจ้งศุกร์เย็น ปิดจันทร์เช้า = ไม่กี่ชั่วโมงทำการ ไม่ใช่ 3 วันปฏิทิน) ก่อนหน้านี้ไฟล์นี้นับเป็น
  // "วันปฏิทิน" ตรง ๆ ซึ่งไม่ตรงกับทุกจุดอื่นของระบบเลย (แก้ 2569-09-08 — ดู docs/adr/0015)
  const resolution = useMemo(() => {
    const durs: number[] = [];
    for (const r of filtered) {
      const finishedIso = r.handedOffAt ?? r.closedAt;
      if (!finishedIso) continue;
      const mins = businessMinutesBetween(new Date(r.createdAt), new Date(finishedIso), businessHoursConfig);
      if (mins >= 0) durs.push(mins);
    }
    if (durs.length === 0) return { avgMinutes: null as number | null, count: 0 };
    return { avgMinutes: durs.reduce((a, b) => a + b, 0) / durs.length, count: durs.length };
  }, [filtered, businessHoursConfig]);

  // %ทัน SLA (M2) — ต้องผ่าน computeTicketSla() ตัวเดียวกับ /kpi เท่านั้น (ดู docs/adr/0015)
  // ฐานคือ "แจ้งเข้ามาในช่วงที่กรอง" (filtered ใช้ dateFrom/dateTo อยู่แล้ว) ไม่ใช่ "ปิดในช่วงนั้น"
  const sla = useMemo(() => {
    if (filtered.length === 0) return { pct: null as number | null, ontime: null as number | null, total: null as number | null, waiting: 0 };
    const tickets: TicketInput[] = filtered.map((r) => ({
      id: r.id, requestNo: r.requestNo, createdAt: new Date(r.createdAt), priority: r.priority,
      closedAt: r.closedAt ? new Date(r.closedAt) : null,
      handedOffAt: r.handedOffAt ? new Date(r.handedOffAt) : null,
      pauses: r.pauses.map((p) => ({ startedAt: new Date(p.startedAt), endedAt: p.endedAt ? new Date(p.endedAt) : null })),
      streamCode: "it_support",
    }));
    // ช่วงกว้างสุดเท่าที่เป็นไปได้ — การกรองช่วงเวลาจริงทำผ่าน `filtered` (ตัวกรองแผนก/ประเภท/สถานะ/
    // วันที่ของหน้านี้) ไปแล้ว ไม่ต้องให้ computeTicketSla กรองซ้ำอีกชั้น
    const wideRange = { from: new Date(0), to: new Date(8_640_000_000_000_000) };
    const result = computeTicketSla({
      range: wideRange, businessHours: businessHoursConfig, now: new Date(),
      slaMinutes, slaDefaultMinutes, tickets, streamCodes: ["it_support"], streamResolveMinutes: { it_support: streamResolveMinutes },
    });
    const waiting = result.extras?.find((e) => e.key === "waiting")?.value ?? 0;
    return { pct: slaPercent(result.inputs.ontime, result.inputs.total), ontime: result.inputs.ontime, total: result.inputs.total, waiting };
  }, [filtered, businessHoursConfig, slaMinutes, slaDefaultMinutes, streamResolveMinutes]);

  // แนวโน้ม: เปิด (createdAt) vs ปิด (closedAt) ต่อช่วงเวลา
  const trendData = useMemo(() => {
    const map = new Map<string, { opened: number; closed: number }>();
    const bump = (key: string, f: "opened" | "closed") => {
      const cur = map.get(key) ?? { opened: 0, closed: 0 };
      cur[f]++; map.set(key, cur);
    };
    for (const r of filtered) {
      bump(groupKey(new Date(r.createdAt), groupBy), "opened");
      if (r.closedAt) bump(groupKey(new Date(r.closedAt), groupBy), "closed");
    }
    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([period, v]) => ({ period, count: v.opened, closed: v.closed }));
  }, [filtered, groupBy]);

  // จำนวนคำร้องเปิดใหม่รายเดือน (สำหรับกราฟใน PDF)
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
    for (const r of filtered) {
      const key = r.departmentName ?? "ไม่ระบุ";
      map.set(key, (map.get(key) ?? 0) + 1);
    }
    return Array.from(map.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);
  }, [filtered]);

  const byProblemType = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of filtered) {
      for (const pt of r.problemTypes) {
        const label = PROBLEM_TYPE_LABELS[pt] ?? pt;
        map.set(label, (map.get(label) ?? 0) + 1);
      }
    }
    return Array.from(map.entries()).map(([name, value]) => ({ name, value }));
  }, [filtered]);

  const fileStamp = () => todayISOInThailand();

  function exportCsv() {
    const headers = ["เลขที่คำร้อง", "ผู้แจ้ง", "เบอร์โทร", "แผนก", "ประเภทปัญหา", "รายละเอียด", "สถานที่", "ความเร่งด่วน", "สถานะ", "วันที่แจ้ง", "ผลการซ่อม"];
    const rows = filtered.map((r) => [
      r.requestNo, r.reporterName, r.reporterPhone ?? "", r.departmentName ?? "",
      r.problemTypes.map((pt) => PROBLEM_TYPE_LABELS[pt] ?? pt).join("; "),
      r.description, r.location, priorityLabel(r.priority), statusLabel(r.status), formatDate(r.createdAt),
      outcomeLabel(r.outcome),
    ]);
    downloadCsv(`repair-requests-${fileStamp()}`, headers, rows);
  }

  function exportXlsx() {
    const rows = filtered.map((r) => ({
      "เลขที่คำร้อง": r.requestNo,
      "ผู้แจ้ง": r.reporterName,
      "เบอร์โทร": r.reporterPhone ?? "",
      "แผนก": r.departmentName ?? "",
      "ประเภทปัญหา": r.problemTypes.map((pt) => PROBLEM_TYPE_LABELS[pt] ?? pt).join("; "),
      "รายละเอียด": r.description,
      "สถานที่": r.location,
      "ความเร่งด่วน": priorityLabel(r.priority),
      "สถานะ": statusLabel(r.status),
      "วันที่แจ้ง": formatDate(r.createdAt),
      "ผลการซ่อม": outcomeLabel(r.outcome),
    }));
    downloadXlsxSingle(`repair-requests-${fileStamp()}`, "requests", rows);
  }

  // ── สรุปตัวกรองที่ใช้ (โชว์บนหัว PDF) ──
  function filterSummary(): string {
    const parts: string[] = [];
    parts.push(`แผนก: ${deptFilter === "all" ? "ทุกแผนก" : deptFilter === "none" ? "ไม่ระบุแผนก" : departments.find((d) => String(d.id) === deptFilter)?.name ?? deptFilter}`);
    parts.push(`ประเภท: ${typeFilter === "all" ? "ทุกประเภท" : PROBLEM_TYPE_LABELS[typeFilter] ?? typeFilter}`);
    parts.push(`สถานะ: ${statusFilter === "all" ? "ทุกสถานะ" : statusLabel(statusFilter)}`);
    parts.push(`ผู้แจ้ง: ${reporterFilter === "all" ? "ทุกคน" : reporterFilter}`);
    if (dateFrom || dateTo) parts.push(`ช่วงวันที่: ${dateFrom ? formatDate(dateFrom) : "…"} – ${dateTo ? formatDate(dateTo) : "…"}`);
    return parts.join("  ·  ");
  }

  async function exportPdf() {
    setPdfLoading(true);
    try {
      const { downloadReportPdf } = await import("@/lib/export/report-document");
      await downloadReportPdf({
        title: "รายงานคำร้องแจ้งปัญหา IT",
        org: "โรงพยาบาลซีเมดลีฟวิ่งแคร์ · แผนกเทคโนโลยีสารสนเทศ",
        docSlug: "repair-requests",
        inkSaver,
        // ทับเฉพาะขนาดฟอนต์ตามที่ผู้ใช้เลือก — ขนาด/แนวกระดาษยังเป็นของรายงานนี้เอง
        page: { fontPt },
        logo: true,
        generatedAt: new Intl.DateTimeFormat("th-TH", { timeZone: TH_TIME_ZONE, dateStyle: "long", timeStyle: "short" }).format(new Date()),
        filterSummary: filterSummary(),
        preparedBy,
        appendix: true,
        // ตาราง 8 คอลัมน์ในแนวตั้งแคบเกิน เลขคำร้องล้นทับชื่อผู้แจ้ง (2569-09-29) — พลิกหน้าภาคผนวกเป็นแนวนอน
        appendixOrientation: "landscape",
        kpis: [
          { label: "ทั้งหมด", value: String(stats.total) },
          { label: statusLabel("new"), value: String(stats.new) },
          { label: statusLabel("reviewing"), value: String(stats.reviewing) },
          { label: statusLabel("waiting_parts"), value: String(stats.waiting_parts) },
          { label: statusLabel("converted"), value: String(stats.converted) },
          { label: statusLabel("closed"), value: String(stats.closed) },
          { label: "ความเร่งด่วนสูง", value: String(stats.high) },
          { label: "ผู้แจ้ง (คน)", value: String(stats.reporters) },
          {
            label: "ทันกำหนด SLA (M2)", value: sla.pct == null ? "—" : `${Math.round(sla.pct)}%`,
            tone: sla.pct == null ? undefined : sla.pct >= 90 ? "ok" : sla.pct >= 70 ? "warn" : "critical",
          },
          { label: "เวลาแก้เฉลี่ย", value: resolution.avgMinutes == null ? "—" : fmtBusinessMinutes(resolution.avgMinutes) },
        ],
        charts: [
          ...(byMonthPdf.length ? [{ type: "column" as const, heading: "คำร้องเปิดใหม่รายเดือน", items: byMonthPdf.map((m) => ({ name: m.label, count: m.n })) }] : []),
          { type: "ranked" as const, heading: "ผู้แจ้งบ่อยที่สุด", items: byReporter.slice(0, 10) },
          { type: "ranked" as const, heading: "แผนกที่แจ้งมากสุด", items: byDepartment.slice(0, 10) },
        ],
        table: {
          heading: `รายการคำร้อง (${filtered.length} รายการ)`,
          columns: ["เลขที่", "ผู้แจ้ง", "แผนก", "ประเภท", "ด่วน", "สถานะ", "วันที่แจ้ง", "ผลการซ่อม"],
          colFlex: [1.9, 1.8, 1.5, 1.6, 0.8, 1.3, 1.3, 1.2],
          rows: filtered.map((r) => [
            r.requestNo,
            r.reporterName,
            r.departmentName ?? "-",
            r.problemTypes.map((pt) => PROBLEM_TYPE_LABELS[pt] ?? pt).join(", "),
            priorityLabel(r.priority),
            statusLabel(r.status),
            formatDate(r.createdAt),
            outcomeLabel(r.outcome),
          ]),
        },
      }, `repair-requests-${fileStamp()}.pdf`);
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
            <label className="text-xs font-medium text-muted-foreground">แผนก</label>
            <Select aria-label="แผนก"
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              className="h-11 rounded-lg border border-border bg-muted/50 px-3 text-xs focus:border-primary/50 focus:outline-none sm:h-9"
            >
              <option value="all">ทุกแผนก</option>
              {departments.map((d) => (
                <option key={d.id} value={String(d.id)}>{d.name}</option>
              ))}
              <option value="none">ไม่ระบุแผนก</option>
            </Select>
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-muted-foreground">ประเภทปัญหา</label>
            <Select aria-label="ประเภทปัญหา"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="h-11 rounded-lg border border-border bg-muted/50 px-3 text-xs focus:border-primary/50 focus:outline-none sm:h-9"
            >
              <option value="all">ทุกประเภท</option>
              <option value="hardware">Hardware</option>
              <option value="software">Software</option>
              <option value="network">Network</option>
              <option value="other">อื่นๆ</option>
            </Select>
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-muted-foreground">สถานะ</label>
            <Select aria-label="สถานะ"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-11 rounded-lg border border-border bg-muted/50 px-3 text-xs focus:border-primary/50 focus:outline-none sm:h-9"
            >
              <option value="all">ทุกสถานะ</option>
              {STATUS_ORDER.map((k) => (
                <option key={k} value={k}>{statusLabel(k)}</option>
              ))}
            </Select>
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-muted-foreground">ผู้แจ้ง</label>
            <Select aria-label="ผู้แจ้ง"
              value={reporterFilter}
              onChange={(e) => setReporterFilter(e.target.value)}
              className="h-11 rounded-lg border border-border bg-muted/50 px-3 text-xs focus:border-primary/50 focus:outline-none sm:h-9"
            >
              <option value="all">ทุกคน ({reporterCounts.length} คน)</option>
              {reporterCounts.map((r) => (
                <option key={r.name} value={r.name}>{r.name} ({r.count} ครั้ง)</option>
              ))}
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

          {/* ไม่มี flex-wrap เดิม — สวิตช์สี/ประหยัดหมึก + CSV + Excel + "ดาวน์โหลด PDF" รวมกันกว้าง
              เกินจอ 412px ล้นขอบขวา ~39px แล้วโดน overflow-x-hidden ของ (main)/layout.tsx ตัดทิ้ง
              กดปุ่ม PDF ไม่ได้เลยบนมือถือ (ผู้ใช้แจ้ง 2569-08-30) — ปุ่มมี whitespace-nowrap หดไม่ได้
              ทางแก้เดียวคือให้ตกบรรทัด; จอ ≥640px ยังเรียงแถวเดียวเหมือนเดิมทุกพิกเซล */}
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <FontSizePicker value={fontPt} onChange={setFontPt} />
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
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
        {[
          { label: "ทั้งหมด", value: String(stats.total), color: "text-primary" },
          { label: statusLabel("new"), value: String(stats.new), color: "text-violet" },
          { label: statusLabel("reviewing"), value: String(stats.reviewing), color: "text-warm" },
          { label: statusLabel("waiting_parts"), value: String(stats.waiting_parts), color: "text-violet" },
          { label: statusLabel("converted"), value: String(stats.converted), color: "text-primary" },
          { label: statusLabel("closed"), value: String(stats.closed), color: "text-muted-foreground" },
          { label: "ความเร่งด่วนสูง", value: String(stats.high), color: "text-destructive" },
          { label: "ผู้แจ้ง (คน)", value: String(stats.reporters), color: "text-primary" },
          {
            label: "ทันกำหนด SLA (M2)",
            value: sla.pct == null ? "—" : `${Math.round(sla.pct)}%`,
            color: sla.pct == null ? "text-muted-foreground" : sla.pct >= 90 ? "text-primary" : sla.pct >= 70 ? "text-warm" : "text-destructive",
            sub: sla.total != null ? `${sla.ontime}/${sla.total} ใบ${sla.waiting > 0 ? ` · รอผล ${sla.waiting}` : ""}` : undefined,
          },
          { label: "เวลาแก้เฉลี่ย", value: resolution.avgMinutes == null ? "—" : fmtBusinessMinutes(resolution.avgMinutes), color: "text-violet", sub: resolution.count > 0 ? `จาก ${resolution.count} คำร้อง` : undefined },
        ].map((s) => (
          <Card key={s.label}>
            <CardContent className="p-4">
              <p className="truncate text-xs text-muted-foreground">{s.label}</p>
              <p className={cn("kpi-value mt-1", s.color)}>{s.value}</p>
              {"sub" in s && s.sub && <p className="text-2xs text-muted-foreground">{s.sub}</p>}
            </CardContent>
          </Card>
        ))}
      </div>

      {/* หมายเหตุ: อธิบายสถานะให้ตรงกับบอร์ดคำร้อง */}
      <p className="-mt-2 text-2xs text-muted-foreground">
        * <b>{statusLabel("converted")}</b> = คำร้องที่เปิดใบซ่อมให้อุปกรณ์แล้ว (บนบอร์ดคำร้องจะอยู่คอลัมน์ “ส่งซ่อมอยู่” หรือ “ปิดแล้ว” ตามสถานะใบซ่อม)
      </p>

      {/* Trend chart */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <CardTitle className="flex items-center gap-2 text-sm font-semibold">
            <CalendarRange className="h-4 w-4 text-primary" /> แนวโน้มคำร้องแจ้งปัญหา
          </CardTitle>
          <div className="flex gap-1">
            {(["week", "month", "year"] as GroupBy[]).map((g) => (
              <button
                key={g}
                onClick={() => setGroupBy(g)}
                className={cn(
                  "rounded-lg px-2.5 py-1 text-xs font-medium transition-colors",
                  groupBy === g ? "bg-primary/10 text-primary" : "text-muted-foreground hover:bg-muted/40"
                )}
              >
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
                  <linearGradient id="rrTrend" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={CYAN} stopOpacity={0.98} />
                    <stop offset="100%" stopColor={CYAN} stopOpacity={0.35} />
                  </linearGradient>
                  <linearGradient id="rrClosed" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={VIOLET} stopOpacity={0.95} />
                    <stop offset="100%" stopColor={VIOLET} stopOpacity={0.32} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} stroke="hsl(var(--border))" strokeDasharray="3 3" />
                <XAxis dataKey="period" tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }} stroke="hsl(var(--border))" />
                <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }} stroke="hsl(var(--border))" width={32} />
                <Tooltip content={<ChartTooltip />} cursor={CHART_CURSOR} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="count" name="เปิด" radius={[6, 6, 0, 0]} fill="url(#rrTrend)" />
                <Bar dataKey="closed" name="ปิด" radius={[6, 6, 0, 0]} fill="url(#rrClosed)" />
              </BarChart>
            </ResponsiveContainer>
          )}
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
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
                    <linearGradient id="rrDept" x1="0" y1="0" x2="1" y2="0">
                      <stop offset="0%" stopColor={BLUE} stopOpacity={0.95} />
                      <stop offset="100%" stopColor={BLUE} stopOpacity={0.4} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid horizontal={false} stroke="hsl(var(--border))" strokeDasharray="3 3" />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }} stroke="hsl(var(--border))" />
                  <YAxis type="category" dataKey="name" width={110} tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }} stroke="hsl(var(--border))" />
                  <Tooltip content={<ChartTooltip />} cursor={CHART_CURSOR} />
                  <Bar dataKey="count" name="จำนวนคำร้อง" radius={[0, 6, 6, 0]} fill="url(#rrDept)" />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        {/* By problem type */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm font-semibold">
              <Wrench className="h-4 w-4 text-primary" /> แยกตามประเภทปัญหา
            </CardTitle>
          </CardHeader>
          <CardContent>
            {byProblemType.length === 0 ? (
              <p className="py-8 text-center text-xs text-muted-foreground">ไม่มีข้อมูล</p>
            ) : (
              <ResponsiveContainer width="100%" height={260}>
                <PieChart aria-hidden="true" accessibilityLayer={false}>
                  <defs>
                    {CATEGORY_COLORS.map((c, i) => (
                      <linearGradient key={i} id={`rrCat${i}`} x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={c} stopOpacity={1} />
                        <stop offset="100%" stopColor={c} stopOpacity={0.55} />
                      </linearGradient>
                    ))}
                  </defs>
                  <Pie rootTabIndex={-1} data={byProblemType} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={50} outerRadius={85} paddingAngle={3} cornerRadius={6}>
                    {byProblemType.map((_, i) => (
                      <Cell key={i} fill={`url(#rrCat${i % CATEGORY_COLORS.length})`} />
                    ))}
                  </Pie>
                  <Tooltip content={<ChartTooltip hideLabel />} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>

      {/* By reporter (ใครแจ้งบ่อย) */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <CardTitle className="flex items-center gap-2 text-sm font-semibold">
            <Users className="h-4 w-4 text-primary" /> ผู้แจ้งบ่อยที่สุด (Top 10)
          </CardTitle>
          {reporterFilter !== "all" && (
            <button onClick={() => setReporterFilter("all")} className="rounded-lg px-2.5 py-1 text-xs font-medium text-primary transition-colors hover:bg-primary/10">
              ล้างตัวกรองผู้แจ้ง ✕
            </button>
          )}
        </CardHeader>
        <CardContent>
          {byReporter.length === 0 ? (
            <p className="py-8 text-center text-xs text-muted-foreground">ไม่มีข้อมูล</p>
          ) : (
            <ResponsiveContainer width="100%" height={Math.max(160, byReporter.length * 30)}>
              <BarChart aria-hidden="true" accessibilityLayer={false} data={byReporter} layout="vertical" margin={{ left: 8, right: 24, top: 4, bottom: 4 }}>
                <defs>
                  <linearGradient id="rrReporter" x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0%" stopColor={CYAN} stopOpacity={0.95} />
                    <stop offset="100%" stopColor={CYAN} stopOpacity={0.4} />
                  </linearGradient>
                </defs>
                <CartesianGrid horizontal={false} stroke="hsl(var(--border))" strokeDasharray="3 3" />
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }} stroke="hsl(var(--border))" />
                <YAxis type="category" dataKey="name" width={120} tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }} stroke="hsl(var(--border))" />
                <Tooltip content={<ChartTooltip />} cursor={CHART_CURSOR} />
                <Bar dataKey="count" name="จำนวนครั้งที่แจ้ง" radius={[0, 6, 6, 0]} fill="url(#rrReporter)" className="cursor-pointer" onClick={(d: { name?: string }) => d?.name && setReporterFilter(d.name)} />
              </BarChart>
            </ResponsiveContainer>
          )}
          <p className="mt-1 text-2xs text-muted-foreground">กดที่แท่งเพื่อกรองเฉพาะผู้แจ้งคนนั้น</p>
        </CardContent>
      </Card>

      {/* Filtered table */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-semibold">รายการที่ตรงกับตัวกรอง ({filtered.length})</CardTitle>
        </CardHeader>
        {/* ตาราง (≥sm) — จอแคบสลับไปการ์ดข้างล่างแทน (Group B) */}
        <CardContent className="hidden overflow-x-auto p-0 sm:block">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-border text-left text-xs uppercase tracking-wider text-muted-foreground">
                <th className="px-4 py-2.5">เลขที่</th>
                <th className="px-4 py-2.5">ผู้แจ้ง</th>
                <th className="px-4 py-2.5">แผนก</th>
                <th className="px-4 py-2.5">ประเภท</th>
                <th className="px-4 py-2.5">ความเร่งด่วน</th>
                <th className="px-4 py-2.5">สถานะ</th>
                <th className="px-4 py-2.5">วันที่แจ้ง</th>
                <th className="px-4 py-2.5">ผลการซ่อม</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered.slice(0, 100).map((r) => (
                <tr key={r.id} className="hover:bg-muted/20">
                  <td className="px-4 py-2.5 font-mono text-primary">{r.requestNo}</td>
                  <td className="px-4 py-2.5">{r.reporterName}</td>
                  <td className="px-4 py-2.5 text-muted-foreground">{r.departmentName ?? "-"}</td>
                  <td className="px-4 py-2.5 text-muted-foreground">
                    {r.problemTypes.map((pt) => PROBLEM_TYPE_LABELS[pt] ?? pt).join(", ")}
                  </td>
                  <td className="px-4 py-2.5">
                    <Badge className={PRIORITY_META[r.priority]?.className}>{priorityLabel(r.priority)}</Badge>
                  </td>
                  <td className="px-4 py-2.5">
                    <Badge variant={STATUS_META[r.status]?.variant ?? "spare"}>{statusLabel(r.status)}</Badge>
                  </td>
                  <td className="px-4 py-2.5 text-muted-foreground">{formatDate(r.createdAt)}</td>
                  <td className="px-4 py-2.5 text-muted-foreground">{outcomeLabel(r.outcome)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {filtered.length > 100 && (
            <p className="px-4 py-3 text-xs text-muted-foreground">
              แสดง 100 จาก {filtered.length} รายการ — ใช้ Export CSV เพื่อดูทั้งหมด
            </p>
          )}
          {filtered.length === 0 && (
            <p className="px-4 py-8 text-center text-xs text-muted-foreground">ไม่มีรายการที่ตรงกับตัวกรอง</p>
          )}
        </CardContent>

        {/* การ์ด (<sm) — ข้อมูลชุดเดียวกับตาราง */}
        <CardContent className="space-y-2 p-3 sm:hidden">
          {filtered.length === 0 ? (
            <p className="py-8 text-center text-xs text-muted-foreground">ไม่มีรายการที่ตรงกับตัวกรอง</p>
          ) : (
            <>
              {filtered.slice(0, 100).map((r) => (
                <div key={r.id} className="space-y-1.5 rounded-xl border border-border p-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-mono text-xs text-primary">{r.requestNo}</span>
                    <Badge variant={STATUS_META[r.status]?.variant ?? "spare"}>{statusLabel(r.status)}</Badge>
                  </div>
                  <p className="text-sm font-medium text-foreground">{r.reporterName}</p>
                  <p className="text-2xs text-muted-foreground">{r.departmentName ?? "-"} · {formatDate(r.createdAt)}</p>
                  <p className="text-2xs text-muted-foreground">{r.problemTypes.map((pt) => PROBLEM_TYPE_LABELS[pt] ?? pt).join(", ")}</p>
                  <Badge className={PRIORITY_META[r.priority]?.className}>{priorityLabel(r.priority)}</Badge>
                  {r.outcome && <p className="text-2xs text-muted-foreground">ผลการซ่อม: {outcomeLabel(r.outcome)}</p>}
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
