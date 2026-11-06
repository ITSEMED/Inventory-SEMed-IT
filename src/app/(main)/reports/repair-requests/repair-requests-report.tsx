"use client";

import { Select } from "@/components/ui/select";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { DatePicker } from "@/components/ui/date-picker";
import { formatDate, TH_TIME_ZONE, todayISOInThailand } from "@/lib/utils";
import { CHART_TONE, seriesSlots, slotOf } from "@/lib/chart-colors";
import { downloadCsv } from "@/lib/export/csv";
import { downloadXlsxSingle } from "@/lib/export/xlsx";
import { useInkSaver } from "@/lib/export/use-ink-saver";
import { useReportFontPt } from "@/lib/export/use-report-font-pt";
import { REPORT_FONT_PT_CHOICES } from "@/lib/export/report-font";
import { Download, CalendarRange, Building2, Wrench, FileSpreadsheet, FileText, Users } from "lucide-react";
import { STATUS_META as SHARED_STATUS_META } from "@/app/(main)/repairs/requests/shared";
import { Tag } from "@/components/settings/nx-data-parts";
import { REPAIR_OUTCOME_LABEL } from "@/lib/repair-outcome";
import type { RepairOutcome } from "@prisma/client";
import { businessMinutesBetween, minutesPerDay, type BusinessHoursConfig, withStreamLeave } from "@/lib/business-hours";
import { fmtBusinessMinutes } from "@/lib/business-minutes-format";
import { computeTicketSla, slaPercent, type TicketInput } from "@/lib/kpi/compute";
import type { PreparedBy } from "@/lib/export/report-specs";
import { ORG } from "@/lib/export/pdf-theme";
import "@/components/reports/nx-report-requests.css";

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

// ป้าย fallback ต่อสถานะ — ดึงจากแหล่งเดียวของระบบ (requests/shared.ts)
// ป้ายที่แสดงจริงมาจาก ticket config ที่แอดมินตั้งเอง ตรงนี้เป็นแค่ค่าสำรอง
const STATUS_META: Record<string, { fallback: string }> =
  Object.fromEntries(Object.entries(SHARED_STATUS_META).map(([k, v]) => [k, { fallback: v.label }]));

const PRIORITY_META: Record<string, { fallback: string }> = {
  low: { fallback: "ต่ำ" },
  medium: { fallback: "ปานกลาง" },
  high: { fallback: "สูง" },
};

type Tone = "ok" | "warn" | "bad" | "info";
// โทนของป้ายในตาราง (จุดสี + ข้อความเสมอ) — ไม่ระบุ = เทากลาง
const STATUS_TONE: Record<string, Tone | undefined> = { new: "info", reviewing: "warn", waiting_parts: "warn", converted: "ok" };
const PRIORITY_TONE: Record<string, Tone | undefined> = { medium: "warn", high: "bad" };

// ลำดับสถานะสำหรับ dropdown/การ์ดสรุป
const STATUS_ORDER = ["new", "reviewing", "waiting_parts", "converted", "testing", "closed"] as const;

const PAGE_SIZE = 25;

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
  const [page, setPage] = useState(0);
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
    const s = { total: filtered.length, new: 0, reviewing: 0, waiting_parts: 0, converted: 0, testing: 0, closed: 0, high: 0 };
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
      const who = r.reporterName.trim();
      if (who) map.set(who, (map.get(who) ?? 0) + 1);
    }
    return Array.from(map.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "th"));
  }, [requests]);

  const byReporter = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of filtered) {
      const who = r.reporterName.trim() || "ไม่ระบุ";
      map.set(who, (map.get(who) ?? 0) + 1);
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
      // หน้านี้เป็นของช่อง IT อย่างเดียว — วันลาของ IT ไม่นับเป็นเวลาที่ใช้ (ตัวเดียวกับ KPI M2)
      const mins = businessMinutesBetween(new Date(r.createdAt), new Date(finishedIso), withStreamLeave(businessHoursConfig, "it_support"));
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
    // key = ค่าของตัวกรองแผนก (id หรือ "none") ของแถวแรกที่เจอในกลุ่ม — ใช้ตอนกดแท่งเพื่อกรอง
    const map = new Map<string, { count: number; key: string }>();
    for (const r of filtered) {
      const label = r.departmentName ?? "ไม่ระบุ";
      const cur = map.get(label) ?? { count: 0, key: String(r.departmentId ?? "none") };
      cur.count++; map.set(label, cur);
    }
    return Array.from(map.entries())
      .map(([name, v]) => ({ name, count: v.count, key: v.key }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);
  }, [filtered]);

  const byProblemType = useMemo(() => {
    const map = new Map<string, { value: number; key: string }>();
    for (const r of filtered) {
      for (const pt of r.problemTypes) {
        const label = PROBLEM_TYPE_LABELS[pt] ?? pt;
        const cur = map.get(label) ?? { value: 0, key: pt };
        cur.value++; map.set(label, cur);
      }
    }
    return Array.from(map.entries()).map(([name, v]) => ({ name, value: v.value, key: v.key }));
  }, [filtered]);
  const typeMax = Math.max(1, ...byProblemType.map((p) => p.value));
  const deptSlots = seriesSlots(byDepartment.map((d) => d.name));
  const typeSlots = seriesSlots(byProblemType.map((p) => p.name));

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
        org: ORG,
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
          { label: statusLabel("testing"), value: String(stats.testing) },
          { label: statusLabel("closed"), value: String(stats.closed) },
          { label: "ความเร่งด่วนสูง", value: String(stats.high) },
          { label: "ผู้แจ้ง (คน)", value: String(stats.reporters) },
          {
            label: "ทันกำหนด SLA (M2)", value: sla.pct == null ? "—" : `${Math.round(sla.pct)}%`,
            tone: sla.pct == null ? undefined : sla.pct >= 90 ? "ok" : sla.pct >= 70 ? "warn" : "critical",
          },
          { label: "เวลาแก้เฉลี่ย", value: resolution.avgMinutes == null ? "—" : fmtBusinessMinutes(resolution.avgMinutes, minutesPerDay(businessHoursConfig)) },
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

  // ── ตารางรายการ: แบ่งหน้า (เดิมตัดที่ 100 แถวแรก) — เปลี่ยนตัวกรองแล้วกลับหน้าแรก ──
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const cur = Math.min(page, pages - 1);
  const slice = filtered.slice(cur * PAGE_SIZE, cur * PAGE_SIZE + PAGE_SIZE);
  const pick = (set: (v: string) => void) => (v: string) => { set(v); setPage(0); };
  const pickDept = pick(setDeptFilter), pickType = pick(setTypeFilter), pickStatus = pick(setStatusFilter), pickReporter = pick(setReporterFilter);
  const toggle = (curValue: string, v: string, set: (v: string) => void) => set(curValue === v ? "all" : v);

  const trendMax = Math.max(1, ...trendData.map((t) => Math.max(t.count, t.closed)));
  const slaTone = sla.pct == null ? "" : sla.pct >= 90 ? " nxrt-ok" : sla.pct >= 70 ? " nxrt-warn" : " nxrt-crit";

  // การ์ดตัวเลข — ใบที่ตรงกับตัวกรอง "สถานะ" กดเพื่อกรองได้ (กดซ้ำ = ล้าง)
  const tiles: { label: string; value: string; sub?: string; cls?: string; filter?: string }[] = [
    { label: "ทั้งหมด", value: String(stats.total), filter: "all" },
    ...STATUS_ORDER.map((k) => ({ label: statusLabel(k), value: String(stats[k]), filter: k as string })),
    { label: "ความเร่งด่วนสูง", value: String(stats.high), cls: stats.high > 0 ? " nxrt-crit" : "" },
    { label: "ผู้แจ้ง (คน)", value: String(stats.reporters) },
    {
      label: "ทันกำหนด SLA (M2)", value: sla.pct == null ? "—" : `${Math.round(sla.pct)}%`, cls: slaTone,
      sub: sla.total != null ? `${sla.ontime}/${sla.total} ใบ${sla.waiting > 0 ? ` · รอผล ${sla.waiting}` : ""}` : undefined,
    },
    {
      label: "เวลาแก้เฉลี่ย", value: resolution.avgMinutes == null ? "—" : fmtBusinessMinutes(resolution.avgMinutes, minutesPerDay(businessHoursConfig)), cls: " md",
      sub: resolution.count > 0 ? `จาก ${resolution.count} คำร้อง` : undefined,
    },
  ];

  return (
    <div className="print-root nxrq">
      {/* ตัวกรอง + ส่งออก */}
      <section className="nx-card nx-still nxrt-pad no-print">
        <div className="nxrq-filters">
          <label className="nxdm-fld">แผนก
            <Select className="nxdm-in" aria-label="แผนก" value={deptFilter} onChange={(e) => pickDept(e.target.value)}>
              <option value="all">ทุกแผนก</option>
              {departments.map((d) => (
                <option key={d.id} value={String(d.id)}>{d.name}</option>
              ))}
              <option value="none">ไม่ระบุแผนก</option>
            </Select>
          </label>
          <label className="nxdm-fld">ประเภทปัญหา
            <Select className="nxdm-in" aria-label="ประเภทปัญหา" value={typeFilter} onChange={(e) => pickType(e.target.value)}>
              <option value="all">ทุกประเภท</option>
              <option value="hardware">Hardware</option>
              <option value="software">Software</option>
              <option value="network">Network</option>
              <option value="other">อื่นๆ</option>
            </Select>
          </label>
          <label className="nxdm-fld">สถานะ
            <Select className="nxdm-in" aria-label="สถานะ" value={statusFilter} onChange={(e) => pickStatus(e.target.value)}>
              <option value="all">ทุกสถานะ</option>
              {STATUS_ORDER.map((k) => (
                <option key={k} value={k}>{statusLabel(k)}</option>
              ))}
            </Select>
          </label>
          <label className="nxdm-fld">ผู้แจ้ง
            <Select className="nxdm-in" aria-label="ผู้แจ้ง" value={reporterFilter} onChange={(e) => pickReporter(e.target.value)}>
              <option value="all">ทุกคน ({reporterCounts.length} คน)</option>
              {reporterCounts.map((r) => (
                <option key={r.name} value={r.name}>{r.name} ({r.count} ครั้ง)</option>
              ))}
            </Select>
          </label>
          <div className="nxdm-fld">ตั้งแต่วันที่
            <DatePicker value={dateFrom} onChange={pick(setDateFrom)} placeholder="ตั้งแต่วันที่" />
          </div>
          <div className="nxdm-fld">ถึงวันที่
            <DatePicker value={dateTo} onChange={pick(setDateTo)} placeholder="ถึงวันที่" />
          </div>
        </div>

        {/* ตัวเลือก PDF (ขนาดตัวอักษร · สี/ประหยัดหมึก) + CSV + Excel + PDF — ตกบรรทัดได้บนจอแคบ */}
        <div className="nxrp-out nxrq-out">
          <Select className="nxrp-sel" value={String(fontPt)} onChange={(e) => setFontPt(Number(e.target.value))} aria-label="ขนาดตัวอักษรใน PDF" title="ขนาดตัวอักษรในตารางของ PDF">
            {REPORT_FONT_PT_CHOICES.map((c) => <option key={c.pt} value={String(c.pt)}>{`ตัวอักษร${c.label} ${c.pt}pt`}</option>)}
          </Select>
          <div className="nx-seg" role="group" aria-label="โหมดสีของ PDF">
            <button type="button" aria-pressed={!inkSaver} onClick={() => setInkSaver(false)}>สี</button>
            <button type="button" aria-pressed={inkSaver} onClick={() => setInkSaver(true)}>ประหยัดหมึก</button>
          </div>
          <button type="button" className="nxr-btn" onClick={exportCsv}><Download aria-hidden="true" />CSV</button>
          <button type="button" className="nxr-btn" onClick={exportXlsx}><FileSpreadsheet aria-hidden="true" />Excel</button>
          <button type="button" className="nxr-btn pri" onClick={exportPdf} disabled={pdfLoading} aria-label="ดาวน์โหลดรายงาน PDF">
            <FileText aria-hidden="true" />{pdfLoading ? "กำลังสร้าง…" : "ดาวน์โหลด PDF"}
          </button>
        </div>
      </section>

      {/* การ์ดตัวเลข */}
      <div className="nxrq-tiles">
        {tiles.map((t) => {
          const body = (
            <>
              <span>{t.label}</span>
              <strong className={t.cls?.trim() || undefined}>{t.value}</strong>
              {t.sub && <small>{t.sub}</small>}
            </>
          );
          return t.filter
            ? (
              <button key={t.label} type="button" className="nxrq-tile" aria-pressed={statusFilter === t.filter}
                title={t.filter === "all" ? "แสดงทุกสถานะ" : `กรองเฉพาะสถานะ ${t.label}`}
                onClick={() => (t.filter === "all" ? pickStatus("all") : toggle(statusFilter, t.filter as string, pickStatus))}>
                {body}
              </button>
            )
            : <div key={t.label} className="nxrq-tile">{body}</div>;
        })}
      </div>

      {/* หมายเหตุ: อธิบายสถานะให้ตรงกับบอร์ดคำร้อง */}
      <p className="nxdm-note">
        * <b>{statusLabel("converted")}</b> = คำร้องที่เปิดใบซ่อมให้อุปกรณ์แล้ว (บนบอร์ดคำร้องจะอยู่คอลัมน์ “ส่งซ่อมอยู่” หรือ “ปิดแล้ว” ตามสถานะใบซ่อม)
      </p>

      {/* แนวโน้ม: เปิด vs ปิด ต่อช่วงเวลา */}
      <section className="nx-card nx-still nxrt-pad">
        <div className="nxdm-sec">
          <h2>
            <span className="nxrq-h"><CalendarRange aria-hidden="true" />แนวโน้มคำร้องแจ้งปัญหา</span>
            <span className="nx-seg no-print" role="group" aria-label="ช่วงเวลาของกราฟแนวโน้ม">
              {(["week", "month", "year"] as GroupBy[]).map((g) => (
                <button key={g} type="button" aria-pressed={groupBy === g} onClick={() => setGroupBy(g)}>
                  {g === "week" ? "รายสัปดาห์" : g === "month" ? "รายเดือน" : "รายปี"}
                </button>
              ))}
            </span>
          </h2>
        </div>
        {trendData.length === 0 ? (
          <div className="nxdm-empty">ไม่มีข้อมูลในช่วงที่เลือก</div>
        ) : (
          <>
            <div className="nxrq-trend" role="list" aria-label="จำนวนคำร้องที่เปิดและปิดต่อช่วงเวลา">
              {trendData.map((t) => (
                <div key={t.period} className="nxrq-col" role="listitem" aria-label={`${t.period}: เปิด ${t.count} ปิด ${t.closed}`}>
                  <div aria-hidden="true">
                    <span><b>{t.count}</b><i className="op" style={{ ["--v" as string]: t.count / trendMax }} /></span>
                    <span><b>{t.closed}</b><i className="cl" style={{ ["--v" as string]: t.closed / trendMax }} /></span>
                  </div>
                  <em aria-hidden="true">{t.period}</em>
                </div>
              ))}
            </div>
            <div className="nxrt-legend">
              <span><i data-c={1} />เปิด</span>
              <span><i data-c={3} />ปิด</span>
            </div>
          </>
        )}
      </section>

      <div className="nxdm-two">
        {/* แยกตามแผนก */}
        <section className="nx-card nx-still nxrt-pad">
          <div className="nxdm-sec"><h2><span className="nxrq-h"><Building2 aria-hidden="true" />แยกตามแผนก (Top 10)</span></h2></div>
          {byDepartment.length === 0 ? (
            <div className="nxdm-empty">ไม่มีข้อมูล</div>
          ) : (
            <div className="nxrq-bars">
              {byDepartment.map((d) => (
                <BarRow key={d.name} label={d.name} count={d.count} max={byDepartment[0].count} unit="คำร้อง" slot={slotOf(deptSlots, d.name)}
                  pressed={deptFilter === d.key} onPick={() => toggle(deptFilter, d.key, pickDept)} />
              ))}
            </div>
          )}
        </section>

        {/* แยกตามประเภทปัญหา */}
        <section className="nx-card nx-still nxrt-pad">
          <div className="nxdm-sec"><h2><span className="nxrq-h"><Wrench aria-hidden="true" />แยกตามประเภทปัญหา</span></h2></div>
          {byProblemType.length === 0 ? (
            <div className="nxdm-empty">ไม่มีข้อมูล</div>
          ) : (
            <div className="nxrq-bars">
              {byProblemType.map((p) => (
                <BarRow key={p.name} label={p.name} count={p.value} max={typeMax} unit="คำร้อง" slot={slotOf(typeSlots, p.name)}
                  pressed={typeFilter === p.key}
                  onPick={p.key in PROBLEM_TYPE_LABELS ? () => toggle(typeFilter, p.key, pickType) : undefined} />
              ))}
            </div>
          )}
        </section>
      </div>

      {/* ใครแจ้งบ่อย */}
      <section className="nx-card nx-still nxrt-pad">
        <div className="nxdm-sec">
          <h2>
            <span className="nxrq-h"><Users aria-hidden="true" />ผู้แจ้งบ่อยที่สุด (Top 10)</span>
            {reporterFilter !== "all" && (
              <button type="button" className="nxr-btn no-print" onClick={() => pickReporter("all")}>ล้างตัวกรองผู้แจ้ง ✕</button>
            )}
          </h2>
        </div>
        {byReporter.length === 0 ? (
          <div className="nxdm-empty">ไม่มีข้อมูล</div>
        ) : (
          <div className="nxrq-bars">
            {byReporter.map((r) => (
              <BarRow key={r.name} label={r.name} count={r.count} max={byReporter[0].count} unit="ครั้ง" slot={CHART_TONE.forecast}
                pressed={reporterFilter === r.name}
                onPick={r.name === "ไม่ระบุ" ? undefined : () => toggle(reporterFilter, r.name, pickReporter)} />
            ))}
          </div>
        )}
        <p className="nxdm-note no-print">กดที่แท่งเพื่อกรองเฉพาะผู้แจ้งคนนั้น</p>
      </section>

      {/* รายการที่ตรงกับตัวกรอง */}
      <div className="nxdm-sec">
        <h2>รายการที่ตรงกับตัวกรอง ({filtered.length})</h2>
        <section className="nx-card nx-still nxrt-tblc">
          {filtered.length === 0 ? (
            <div className="nxdm-empty">ไม่มีรายการที่ตรงกับตัวกรอง</div>
          ) : (
            <table className="nxrt-tbl">
              <thead>
                <tr>
                  <th>เลขที่</th><th>ผู้แจ้ง</th><th>แผนก</th><th>ประเภท</th>
                  <th>ความเร่งด่วน</th><th>สถานะ</th><th>วันที่แจ้ง</th><th>ผลการซ่อม</th>
                </tr>
              </thead>
              <tbody>
                {slice.map((r) => (
                  <tr key={r.id}>
                    <td className="nxrt-mono" translate="no">{r.requestNo}</td>
                    <td>{r.reporterName}</td>
                    <td className={r.departmentName ? undefined : "is-nil"} data-l="แผนก">{r.departmentName ?? "-"}</td>
                    <td className={r.problemTypes.length ? undefined : "is-nil"} data-l="ประเภท">{r.problemTypes.map((pt) => PROBLEM_TYPE_LABELS[pt] ?? pt).join(", ")}</td>
                    <td data-l="ความเร่งด่วน"><Tag tone={PRIORITY_TONE[r.priority]}>{priorityLabel(r.priority)}</Tag></td>
                    <td data-l="สถานะ"><Tag tone={STATUS_TONE[r.status]}>{statusLabel(r.status)}</Tag></td>
                    <td className="nw" data-l="วันที่แจ้ง">{formatDate(r.createdAt)}</td>
                    <td className={r.outcome ? undefined : "is-nil"} data-l="ผลการซ่อม">{outcomeLabel(r.outcome)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {filtered.length > PAGE_SIZE && (
            <div className="nxrt-pg">
              <span>{cur * PAGE_SIZE + 1}–{Math.min(filtered.length, cur * PAGE_SIZE + PAGE_SIZE)} จาก {filtered.length.toLocaleString("th-TH")}</span>
              <div>
                <button type="button" className="nxr-btn" disabled={cur === 0} onClick={() => setPage(cur - 1)}>ก่อนหน้า</button>
                <button type="button" className="nxr-btn" disabled={cur >= pages - 1} onClick={() => setPage(cur + 1)}>ถัดไป</button>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

/** แถวแท่งแนวนอนของกราฟจัดอันดับ — มี onPick = กดเพื่อกรองรายงานทั้งหน้า (กดซ้ำ = ล้าง) */
function BarRow({ label, count, max, unit, slot, pressed, onPick }: {
  label: string; count: number; max: number; unit: string; slot: number; pressed: boolean; onPick?: () => void;
}) {
  const body = (
    <>
      <span title={label}>{label}</span>
      <span className="t" aria-hidden="true"><i style={{ width: `${max > 0 ? (count / max) * 100 : 0}%` }} /></span>
      <b>{count.toLocaleString("th-TH")} <small>{unit}</small></b>
    </>
  );
  return onPick
    ? <button type="button" className="nxrq-bar" data-c={slot} aria-pressed={pressed} onClick={onPick}>{body}</button>
    : <div className="nxrq-bar" data-c={slot}>{body}</div>;
}
