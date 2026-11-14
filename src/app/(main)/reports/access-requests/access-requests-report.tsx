"use client";

import { Select } from "@/components/ui/select";
import { DatePicker } from "@/components/ui/date-picker";
import { useMemo, useState, type CSSProperties } from "react";
import Link from "@/components/ui/link";
import { toast } from "sonner";
import { formatDate, TH_TIME_ZONE, todayISOInThailand } from "@/lib/utils";
import { downloadCsv } from "@/lib/export/csv";
import { downloadXlsxSingle } from "@/lib/export/xlsx";
import { useInkSaver } from "@/lib/export/use-ink-saver";
import { useReportFontPt } from "@/lib/export/use-report-font-pt";
import { REPORT_FONT_PT_CHOICES } from "@/lib/export/report-font";
import { accessRequestKindLabel } from "@/lib/access-request-flow";
import type { AccessRequestKind } from "@prisma/client";
import { ORG } from "@/lib/export/pdf-theme";
import "@/styles/nx-theme.css";
import "@/components/access-requests/nx-access-report.css";

/**
 * รายงาน audit ของคำขอ/แก้ไข/ยกเลิกสิทธิ์ ในธีม nx — แบบที่ผู้ใช้เลือก: docs/mockups/access-report-nx-minimal-b.html
 * ผัง: หัว (จำนวนใบ + ส่งออก) → แถบตัวกรอง (แผนก ผู้ขอ ช่วงวันที่) → รางซ้าย (สถานะ + ประเภท) | ตาราง → แนวโน้ม → อันดับ → ปริ้นรวม
 * จำนวนบนตัวกรองแต่ละกลุ่มนับจากแถวที่ผ่านตัวกรอง "กลุ่มอื่น" ทั้งหมด (rowsExcept) — กดแล้วรู้ล่วงหน้าว่าจะเหลือกี่ใบ
 */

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
  /** ผู้ออกรายงาน (บัญชีที่ล็อกอิน) — พิมพ์ท้ายทุกหน้าของ PDF */
  preparedBy?: { name: string; jobTitle?: string | null };
}

const STATUS_TH: Record<string, string> = {
  draft: "ร่าง", pending: "รออนุมัติ", rejected: "ไม่อนุมัติ", approved: "อนุมัติแล้ว",
  provisioning: "IT กำลังดำเนินการ", completed: "เสร็จสิ้น", cancelled: "ยกเลิกแล้ว",
};
/** โทนของจุดสถานะ: w = รอ/กำลังทำ · i = อนุมัติแล้ว · o = เสร็จ · x = ไม่ผ่าน/ยกเลิก (ไม่มี = กลาง) */
const STATUS_TONE: Record<string, string> = {
  draft: "", pending: "w", approved: "i", provisioning: "w", completed: "o", rejected: "x", cancelled: "x",
};
const STATUS_ORDER = ["draft", "pending", "approved", "provisioning", "completed", "rejected", "cancelled"] as const;
const KIND_ORDER: AccessRequestKind[] = ["grant", "modify", "revoke"];

/** ป้ายปุ่ม "ปริ้นรวมทั้งหมด" — ใช้คำเดียวกับที่ผู้ใช้เรียก ("ใบขอสิทธิ์"/"ใบขอแก้ไข"/"ใบยกเลิก")
 *  แทน accessRequestKindLabel() ปกติ (ซึ่งเป็นคำที่ใช้เป็นชื่อ "ประเภทคำขอ" ในตัวกรอง คนละบริบทกัน) */
const BULK_KIND_LABEL: Record<AccessRequestKind, string> = {
  grant: "ใบขอสิทธิ์ทั้งหมด",
  modify: "ใบขอแก้ไขทั้งหมด",
  revoke: "ใบยกเลิกทั้งหมด",
};

type GroupBy = "week" | "month" | "year";
type FilterKey = "status" | "kind" | "dept" | "person";
type SortKey = "requestNo" | "kind" | "fullName" | "departmentName" | "status" | "createdAt";

const GROUP_LABEL: Record<GroupBy, string> = { week: "รายสัปดาห์", month: "รายเดือน", year: "รายปี" };
const PAGE_SIZE = 20;
const RANK_SIZE = 10;
const DONUT_R = 42;
const DONUT_C = 2 * Math.PI * DONUT_R;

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
/** ป้ายใต้แท่งของกราฟแนวโน้ม จากคีย์ของ groupKey() */
function periodLabel(key: string, groupBy: GroupBy) {
  if (groupBy === "year") return `พ.ศ. ${key}`;
  const yy = String(Number(key.slice(0, 4)) + 543).slice(2);
  if (groupBy === "week") return `สัปดาห์ ${Number(key.slice(6))} · ${yy}`;
  return `${PDF_TH_MONTHS[Number(key.slice(5)) - 1]} ${yy}`;
}

/** ลิงก์ดาวน์โหลด PDF รวมทุกใบของคนคนนี้ — เลือก employeeId ถ้ามีอย่างน้อยหนึ่งคำขอผูกไว้ (แม่นกว่า
 *  ชื่อ เพราะคนละชื่อซ้ำกันได้) ไม่งั้น fallback ไปกรองด้วยชื่อ-นามสกุลตรงตัว (ดู print-all/route.ts) */
function printAllHref(row: { fullName: string; employeeId: number | null }): string {
  if (row.employeeId != null) return `/api/access-request/print-all?employeeId=${row.employeeId}`;
  const [firstName, ...rest] = row.fullName.split(" ");
  return `/api/access-request/print-all?firstName=${encodeURIComponent(firstName ?? "")}&lastName=${encodeURIComponent(rest.join(" "))}`;
}

/** ลิงก์ดาวน์โหลด PDF รวม "ทุกใบของ kind เดียวกัน" ข้ามทุกคน (2569-08-28) — ต่างจาก printAllHref
 *  ที่รวมของคนเดียว ตัวนี้ไม่กรองคนเลย ใช้ตอน audit ขอดูยกชุดทั้งองค์กร เลือกกรองเฉพาะปีที่ยื่นได้ */
function printByKindHref(kind: AccessRequestKind, year: string): string {
  const q = new URLSearchParams({ kind });
  if (year !== "all") q.set("year", year);
  return `/api/access-request/print-by-kind?${q.toString()}`;
}

type DeptKeyOf = (r: AccessRequestReportRow) => string;
const SORT_VALUE: Record<SortKey, (r: AccessRequestReportRow) => string> = {
  requestNo: (r) => r.requestNo,
  kind: (r) => accessRequestKindLabel(r.kind),
  fullName: (r) => r.fullName,
  departmentName: (r) => r.departmentName ?? "",
  status: (r) => STATUS_TH[r.status] ?? r.status,
  createdAt: (r) => r.createdAt,
};

function rankRequesters(src: AccessRequestReportRow[]) {
  const map = new Map<string, { count: number; employeeId: number | null }>();
  for (const r of src) {
    const cur = map.get(r.fullName) ?? { count: 0, employeeId: null };
    cur.count++;
    if (cur.employeeId == null && r.employeeId != null) cur.employeeId = r.employeeId;
    map.set(r.fullName, cur);
  }
  return Array.from(map.entries())
    .map(([person, v]) => ({ person, count: v.count, employeeId: v.employeeId }))
    .sort((a, b) => b.count - a.count || a.person.localeCompare(b.person, "th"))
    .slice(0, RANK_SIZE);
}
function rankDepartments(src: AccessRequestReportRow[], deptKey: DeptKeyOf) {
  const map = new Map<string, { label: string; count: number }>();
  for (const r of src) {
    const cur = map.get(deptKey(r)) ?? { label: r.departmentName ?? "ไม่ระบุ", count: 0 };
    cur.count++;
    map.set(deptKey(r), cur);
  }
  return Array.from(map.entries())
    .map(([key, v]) => ({ key, label: v.label, count: v.count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, "th"))
    .slice(0, RANK_SIZE);
}

export function AccessRequestsReport({ rows, departments, preparedBy }: Props) {
  const [kindFilter, setKindFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [deptFilter, setDeptFilter] = useState<string>("all");
  const [personFilter, setPersonFilter] = useState<string>("all");
  const [dateFrom, setDateFrom] = useState<string>("");
  const [dateTo, setDateTo] = useState<string>("");
  const [groupBy, setGroupBy] = useState<GroupBy>("month");
  const [pdfLoading, setPdfLoading] = useState(false);
  const [inkSaver, setInkSaver] = useInkSaver();
  const [fontPt, setFontPt] = useReportFontPt();
  const [bulkYear, setBulkYear] = useState<string>("all");
  const [bulkPrinting, setBulkPrinting] = useState<AccessRequestKind | null>(null);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "createdAt", dir: -1 });
  const [page, setPage] = useState(1);

  // คีย์แผนกของแถว: รหัสแผนกถ้าผูกไว้ · ถ้ามีแค่ชื่อ (ยื่นโดยไม่ได้ผูกทะเบียน) ให้จับคู่กับแผนกชื่อเดียวกัน
  // ไม่งั้นแผนกเดียวกันแตกเป็น 2 แถวในอันดับ และตัวกรองแผนกนับไม่ครบ (เจอจริงบน production 2569-10-08)
  const deptKey = useMemo<DeptKeyOf>(() => {
    const idByName = new Map(departments.map((d) => [d.name.trim(), String(d.id)]));
    return (r) => (r.departmentId != null ? String(r.departmentId) : (r.departmentName && idByName.get(r.departmentName.trim())) || "none");
  }, [departments]);

  // เปลี่ยนตัวกรองแล้วกลับไปหน้าแรกของตารางเสมอ (ไม่งั้นค้างอยู่หน้าที่ไม่มีแถว)
  const pick = <T,>(setter: (v: T) => void) => (v: T) => { setter(v); setPage(1); };
  const pickStatus = pick(setStatusFilter), pickKind = pick(setKindFilter), pickDept = pick(setDeptFilter), pickPerson = pick(setPersonFilter);
  const pickFrom = pick(setDateFrom), pickTo = pick(setDateTo);

  // รวมไฟล์เป็นร้อยใบใช้เวลาหลายวินาที — ปุ่มเดิม (<a target="_blank">) เปิดแท็บเปล่าขึ้นมาเฉยๆ
  // ไม่มีอะไรบอกว่ากำลังทำงานอยู่ ดูเหมือนค้าง (ผู้ใช้แจ้ง 2569-08-28) เปลี่ยนมา fetch เองแทนเพื่อโชว์
  // สถานะที่ปุ่มระหว่างรอ — เปิดแท็บเปล่าไว้ก่อนตั้งแต่ตอน click (synchronous) กัน popup blocker
  // แล้วค่อยเปลี่ยน location ทีหลังตอนได้ไฟล์จริงมา
  async function printBulk(kind: AccessRequestKind) {
    const win = window.open("", "_blank");
    setBulkPrinting(kind);
    try {
      const res = await fetch(printByKindHref(kind, bulkYear));
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        toast.error(body?.error ?? "ปริ้นรวมไม่สำเร็จ");
        win?.close();
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      if (win) win.location.href = url;
      else window.open(url, "_blank"); // เผื่อ popup ถูกบล็อกตอนเปิดแท็บเปล่า ลองเปิดอีกทีตอนมีไฟล์จริงแล้ว
    } catch {
      toast.error("ปริ้นรวมไม่สำเร็จ — ลองใหม่อีกครั้ง");
      win?.close();
    } finally {
      setBulkPrinting(null);
    }
  }

  const statusLabel = (k: string) => STATUS_TH[k] ?? k;

  /** แถวที่ผ่านตัวกรองทุกตัว ยกเว้นกลุ่มที่ระบุ — ใช้นับจำนวนบนตัวเลือกของกลุ่มนั้นเอง */
  const rowsExcept = useMemo(() => {
    const from = dateFrom ? new Date(dateFrom) : null;
    const to = dateTo ? new Date(dateTo + "T23:59:59") : null;
    return (skip?: FilterKey) => rows.filter((r) => {
      if (skip !== "kind" && kindFilter !== "all" && r.kind !== kindFilter) return false;
      if (skip !== "status" && statusFilter !== "all" && r.status !== statusFilter) return false;
      if (skip !== "dept" && deptFilter !== "all" && deptKey(r) !== deptFilter) return false;
      if (skip !== "person" && personFilter !== "all" && r.fullName !== personFilter) return false;
      const created = new Date(r.createdAt);
      if (from && created < from) return false;
      if (to && created > to) return false;
      return true;
    });
  }, [rows, kindFilter, statusFilter, deptFilter, personFilter, dateFrom, dateTo, deptKey]);

  const filtered = useMemo(() => rowsExcept(), [rowsExcept]);
  const forStatus = useMemo(() => rowsExcept("status"), [rowsExcept]);
  const forKind = useMemo(() => rowsExcept("kind"), [rowsExcept]);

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
      .map(([person, count]) => ({ person, count }))
      .sort((a, b) => b.count - a.count || a.person.localeCompare(b.person, "th"));
  }, [rows]);

  // ปีที่มีคำขอจริง (ปี พ.ศ. ที่ยื่น) — ไว้กรองปุ่ม "ปริ้นรวมทั้งหมด" ด้านล่าง เรียงปีล่าสุดก่อน
  const bulkYearOptions = useMemo(() => {
    const years = new Set(rows.map((r) => new Date(r.createdAt).getFullYear()));
    return Array.from(years).sort((a, b) => b - a);
  }, [rows]);

  // อันดับบนจอนับโดยไม่สนตัวกรองของกลุ่มตัวเอง (ไม่งั้นกดชื่อแล้วรายการเหลือแถวเดียว เปลี่ยนไปกดคนอื่นไม่ได้)
  const requesterRank = useMemo(() => rankRequesters(rowsExcept("person")), [rowsExcept]);
  const departmentRank = useMemo(() => rankDepartments(rowsExcept("dept"), deptKey), [rowsExcept, deptKey]);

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
      .map(([period, v]) => ({ period, opened: v.opened, completed: v.completed }));
  }, [filtered, groupBy]);
  const trendMax = Math.max(1, ...trendData.flatMap((t) => [t.opened, t.completed]));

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

  // ชิ้นของวงกลม: ความยาวส่วนโค้ง + จุดเริ่ม (ผลรวมของชิ้นก่อนหน้า)
  const kindCounts = KIND_ORDER.map((k) => ({ kind: k, count: forKind.filter((r) => r.kind === k).length }))
    .map((k, i, all) => ({
      ...k,
      len: forKind.length ? (k.count / forKind.length) * DONUT_C : 0,
      offset: forKind.length ? (all.slice(0, i).reduce((sum, x) => sum + x.count, 0) / forKind.length) * DONUT_C : 0,
    }));

  /* ตาราง: ค้นหา → เรียง → แบ่งหน้า */
  const tableRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const found = q ? filtered.filter((r) => `${r.requestNo} ${r.fullName} ${r.departmentName ?? ""} ${r.systemNames}`.toLowerCase().includes(q)) : filtered;
    const value = SORT_VALUE[sort.key];
    return [...found].sort((a, b) => value(a).localeCompare(value(b), "th") * sort.dir);
  }, [filtered, query, sort]);
  const pageCount = Math.max(1, Math.ceil(tableRows.length / PAGE_SIZE));
  const pageNo = Math.min(page, pageCount);
  const pageRows = tableRows.slice((pageNo - 1) * PAGE_SIZE, pageNo * PAGE_SIZE);
  const toggleSort = (key: SortKey) => setSort((s) => (s.key === key ? { key, dir: s.dir === 1 ? -1 : 1 } : { key, dir: 1 }));

  const deptLabel = (v: string) => (v === "none" ? "ไม่ระบุแผนก" : departments.find((d) => String(d.id) === v)?.name ?? v);
  const chips: { key: string; label: string; value: string; clear: () => void }[] = [];
  if (statusFilter !== "all") chips.push({ key: "status", label: "สถานะ", value: statusLabel(statusFilter), clear: () => pickStatus("all") });
  if (kindFilter !== "all") chips.push({ key: "kind", label: "ประเภท", value: accessRequestKindLabel(kindFilter as AccessRequestKind), clear: () => pickKind("all") });
  if (deptFilter !== "all") chips.push({ key: "dept", label: "แผนก", value: deptLabel(deptFilter), clear: () => pickDept("all") });
  if (personFilter !== "all") chips.push({ key: "person", label: "ผู้ขอ", value: personFilter, clear: () => pickPerson("all") });
  if (dateFrom) chips.push({ key: "from", label: "ตั้งแต่", value: formatDate(dateFrom), clear: () => pickFrom("") });
  if (dateTo) chips.push({ key: "to", label: "ถึง", value: formatDate(dateTo), clear: () => pickTo("") });
  function clearAll() {
    setStatusFilter("all"); setKindFilter("all"); setDeptFilter("all"); setPersonFilter("all"); setDateFrom(""); setDateTo(""); setPage(1);
  }

  const fileStamp = () => todayISOInThailand();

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
    parts.push(`แผนก: ${deptFilter === "all" ? "ทุกแผนก" : deptLabel(deptFilter)}`);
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
        org: ORG,
        preparedBy,
        docSlug: "access-requests",
        inkSaver,
        // ทับเฉพาะขนาดฟอนต์ตามที่ผู้ใช้เลือก — ขนาด/แนวกระดาษยังเป็นของรายงานนี้เอง
        page: { fontPt },
        logo: true,
        generatedAt: new Intl.DateTimeFormat("th-TH", { timeZone: TH_TIME_ZONE, dateStyle: "long", timeStyle: "short" }).format(new Date()),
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
          // ใน PDF อันดับนับจากแถวที่ตรงตัวกรองทั้งหมด (ตรงกับตารางในเล่ม) ไม่ใช่ชุดที่ใช้บนจอ
          { type: "ranked" as const, heading: "ผู้ขอบ่อยที่สุด", items: rankRequesters(filtered).map((r) => ({ name: r.person, count: r.count })) },
          { type: "ranked" as const, heading: "แผนกที่ขอมากสุด", items: rankDepartments(filtered, deptKey).map((d) => ({ name: d.label, count: d.count })) },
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

  const sortTh = (key: SortKey, label: string, cls?: string) => (
    <th className={cls} aria-sort={sort.key === key ? (sort.dir === 1 ? "ascending" : "descending") : undefined}>
      <button type="button" onClick={() => toggleSort(key)} data-on={sort.key === key || undefined}>
        {label}{sort.key === key ? (sort.dir === 1 ? " ↑" : " ↓") : ""}
      </button>
    </th>
  );
  const selectedPersonEmployeeId = personFilter === "all" ? null : rows.find((r) => r.fullName === personFilter && r.employeeId != null)?.employeeId ?? null;

  return (
    <div className="nxar nx-enter">
      <header className="nxar-head">
        <p className="nxar-sum">
          <b>{filtered.length}</b><span>ใบ{chips.length ? "ตามตัวกรอง" : "ทั้งหมด"}</span>
          <small>ผู้ขอ <b>{stats.people} คน</b> · เวลาอนุมัติเฉลี่ย (ยื่น → ตัดสินขั้นสุดท้าย) <b>{decideTime.avg == null ? "—" : `${decideTime.avg.toFixed(1)} วัน`}</b>{decideTime.count > 0 ? ` (จาก ${decideTime.count} ใบ)` : ""}</small>
        </p>
        <div className="nxar-acts">
          <label>ตัวอักษรใน PDF
            <Select className="nxar-in" value={String(fontPt)} onChange={(e) => setFontPt(Number(e.target.value))} aria-label="ขนาดตัวอักษรใน PDF">
              {REPORT_FONT_PT_CHOICES.map((c) => <option key={c.pt} value={String(c.pt)}>{`${c.label} ${c.pt}pt`}</option>)}
            </Select>
          </label>
          <label className="chk"><input type="checkbox" checked={inkSaver} onChange={(e) => setInkSaver(e.target.checked)} /> ประหยัดหมึก</label>
          <button type="button" className="nxar-btn" onClick={exportCsv}>CSV</button>
          <button type="button" className="nxar-btn" onClick={exportXlsx}>Excel</button>
          <button type="button" className="nxar-btn pri" onClick={exportPdf} disabled={pdfLoading}>{pdfLoading ? "กำลังสร้าง…" : "ดาวน์โหลด PDF"}</button>
        </div>
      </header>

      <div className="nxar-flt nxar-top nx-still" role="group" aria-label="ตัวกรอง">
        <label>แผนก
          <Select aria-label="แผนก" className="nxar-in" value={deptFilter} onChange={(e) => pickDept(e.target.value)}>
            <option value="all">ทุกแผนก</option>
            {departments.map((d) => <option key={d.id} value={String(d.id)}>{d.name}</option>)}
            <option value="none">ไม่ระบุแผนก</option>
          </Select>
        </label>
        <label>ผู้ขอ
          <Select aria-label="ผู้ขอ" className="nxar-in" value={personFilter} onChange={(e) => pickPerson(e.target.value)}>
            <option value="all">ทุกคน ({personCounts.length} คน)</option>
            {personCounts.map((p) => <option key={p.person} value={p.person}>{p.person} ({p.count} ใบ)</option>)}
          </Select>
        </label>
        <label>ตั้งแต่ <DatePicker aria-label="ตั้งแต่" className="nxar-in" value={dateFrom} onChange={(nv: string) => pickFrom(nv)} max={dateTo || undefined} quick="from" /></label>
        <label>ถึง <DatePicker aria-label="ถึง" className="nxar-in" value={dateTo} onChange={(nv: string) => pickTo(nv)} min={dateFrom || undefined} quick="to" /></label>
        {personFilter !== "all" && (
          <a className="nxar-btn" href={printAllHref({ fullName: personFilter, employeeId: selectedPersonEmployeeId })} target="_blank" rel="noopener noreferrer">ปริ้นทุกใบของ {personFilter}</a>
        )}
        {chips.length > 0 && <button type="button" className="nxar-btn" onClick={clearAll}>ล้างตัวกรอง</button>}
      </div>

      <div className="nxar-cols">
        <aside className="nxar-rail" aria-label="กรองตามสถานะและประเภท">
          <section className="nx-card" aria-labelledby="nxar-h-st">
            <h2 id="nxar-h-st">สถานะ</h2>
            <ul className="nxar-fs">
              {STATUS_ORDER.map((k) => {
                const n = forStatus.filter((r) => r.status === k).length;
                return (
                  <li key={k}>
                    <button type="button" className={`nxar-f ${STATUS_TONE[k]}${n ? "" : " zero"}`} aria-pressed={statusFilter === k} onClick={() => pickStatus(statusFilter === k ? "all" : k)}>
                      <i aria-hidden="true" /><span>{statusLabel(k)}</span><b>{n}</b>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>

          <section className="nx-card" aria-labelledby="nxar-h-kd">
            <h2 id="nxar-h-kd">ประเภทคำขอ</h2>
            {forKind.length === 0 ? <p className="nxar-empty">ไม่มีข้อมูล</p> : (
              <div className="nxar-donut">
                <svg viewBox="0 0 120 120" role="img" aria-label={kindCounts.map((k) => `${accessRequestKindLabel(k.kind)} ${k.count} ใบ`).join(" · ")}>
                  <circle cx={60} cy={60} r={DONUT_R} fill="none" strokeWidth={16} className="tr" />
                  {kindCounts.map((k) => (k.count ? <circle key={k.kind} cx={60} cy={60} r={DONUT_R} fill="none" strokeWidth={16} className={`k-${k.kind}`} strokeDasharray={`${Math.max(0, k.len - 2)} ${DONUT_C}`} strokeDashoffset={-k.offset} transform="rotate(-90 60 60)" /> : null))}
                  <text x={60} y={58} textAnchor="middle" className="n">{forKind.length}</text>
                  <text x={60} y={76} textAnchor="middle" className="u">ใบ</text>
                </svg>
                <ul>
                  {kindCounts.map((k) => (
                    <li key={k.kind}>
                      <button type="button" className={`nxar-kl k-${k.kind}`} aria-pressed={kindFilter === k.kind} onClick={() => pickKind(kindFilter === k.kind ? "all" : k.kind)}>
                        <i aria-hidden="true" /><span>{accessRequestKindLabel(k.kind)}</span><b>{k.count} ใบ</b><em>{Math.round((k.count / forKind.length) * 100)}%</em>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        </aside>

        <div className="nxar-main">
          <section className="nx-card nxar-tblc" aria-labelledby="nxar-h-tb">
            <div className="nxar-tools">
              <h2 id="nxar-h-tb">รายการที่ตรงกับตัวกรอง <b>{tableRows.length} ใบ</b></h2>
              <input type="search" className="nxar-in" placeholder="ค้นหาเลขที่ ผู้ขอ แผนก ระบบที่ขอ" aria-label="ค้นหาในรายการ" value={query} onChange={(e) => { setQuery(e.target.value); setPage(1); }} />
            </div>
            {chips.length > 0 && (
              <div className="nxar-chips" role="group" aria-label="ตัวกรองที่ใช้อยู่">
                {chips.map((c) => (
                  <button key={c.key} type="button" className="nxar-chip" onClick={c.clear} aria-label={`เอาตัวกรอง ${c.label} ${c.value} ออก`}><span>{c.label}</span>{c.value} ✕</button>
                ))}
              </div>
            )}
            {pageRows.length === 0 ? <p className="nxar-empty">ไม่มีรายการที่ตรงกับตัวกรอง</p> : (
              <table className="nxar-tbl">
                <thead>
                  <tr>
                    {sortTh("requestNo", "เลขที่")}{sortTh("kind", "ประเภท")}{sortTh("fullName", "ผู้ขอ")}{sortTh("departmentName", "แผนก", "c-dept")}
                    <th>ระบบที่ขอ</th>{sortTh("status", "สถานะ")}{sortTh("createdAt", "วันที่ยื่น")}<th><span className="nx-sr">จัดการ</span></th>
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((r) => (
                    <tr key={r.id}>
                      <td className="no" translate="no">{r.requestNo}</td>
                      <td className="mu nw">{accessRequestKindLabel(r.kind)}</td>
                      <td className="nm">{r.fullName}</td>
                      <td className="mu c-dept">{r.departmentName ?? "-"}</td>
                      <td className="sys" title={r.systemNames}>{r.systemNames || "-"}</td>
                      <td><span className={`nxar-tag ${STATUS_TONE[r.status] ?? ""}`}>{statusLabel(r.status)}</span></td>
                      <td className="mu nw">{formatDate(r.createdAt)}</td>
                      <td className="ra">
                        <Link href={`/access-requests/${r.id}`} className="nxar-btn sm" aria-label={`ดูรายละเอียดคำขอ ${r.requestNo}`}>ดู</Link>{" "}
                        <Link href={`/access-requests/print/${r.id}`} target="_blank" rel="noopener noreferrer" className="nxar-btn sm" aria-label={`ดู PDF ของคำขอ ${r.requestNo}`}>PDF</Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <div className="nxar-pg">
              <span>{tableRows.length ? `${(pageNo - 1) * PAGE_SIZE + 1}–${Math.min(pageNo * PAGE_SIZE, tableRows.length)} จาก ${tableRows.length} ใบ` : "0 ใบ"}</span>
              <div>
                <button type="button" className="nxar-btn sm" disabled={pageNo <= 1} onClick={() => setPage(pageNo - 1)}>ก่อนหน้า</button>
                <span>หน้า {pageNo} / {pageCount}</span>
                <button type="button" className="nxar-btn sm" disabled={pageNo >= pageCount} onClick={() => setPage(pageNo + 1)}>ถัดไป</button>
              </div>
            </div>
          </section>

          <div className="nxar-grid">
            <article className="nx-card c12" aria-labelledby="nxar-h-tr">
              <div className="nxar-ch">
                <h2 id="nxar-h-tr">แนวโน้มคำขอ</h2>
                <span className="nx-seg" role="group" aria-label="ช่วงของกราฟ">
                  {(["week", "month", "year"] as GroupBy[]).map((g) => <button key={g} type="button" aria-pressed={groupBy === g} onClick={() => setGroupBy(g)}>{GROUP_LABEL[g]}</button>)}
                </span>
              </div>
              {trendData.length === 0 ? <p className="nxar-empty">ไม่มีคำขอในช่วงที่เลือก</p> : (
                <>
                  <div className={`nxar-bars${groupBy === "week" ? " wk" : ""}`} role="img" aria-label={trendData.map((t) => `${periodLabel(t.period, groupBy)} ยื่นใหม่ ${t.opened} เสร็จสิ้น ${t.completed}`).join(" · ")}>
                    {trendData.map((t) => (
                      <div key={t.period} className="nxar-bg2">
                        <div style={{ "--h": t.opened / trendMax } as CSSProperties}><b>{t.opened}</b><span /></div>
                        <div className="dn" style={{ "--h": t.completed / trendMax } as CSSProperties}><b>{t.completed}</b><span /></div>
                        <small>{periodLabel(t.period, groupBy)}</small>
                      </div>
                    ))}
                  </div>
                  <p className="nx-lgd nxar-lgd"><span><i className="nx-dp" />ยื่นใหม่</span><span><i className="dn" />เสร็จสิ้น (นับตามวันที่เสร็จ)</span></p>
                </>
              )}
            </article>

            <article className="nx-card c6" aria-labelledby="nxar-h-dp">
              <h2 id="nxar-h-dp">แผนกที่ขอมากที่สุด · กดเพื่อกรอง</h2>
              {departmentRank.length === 0 ? <p className="nxar-empty">ไม่มีข้อมูล</p> : (
                <ol className="nxar-rank">
                  {departmentRank.map((d, i) => (
                    <li key={d.key}>
                      <button type="button" className="nxar-rk" aria-pressed={deptFilter === d.key} onClick={() => pickDept(deptFilter === d.key ? "all" : d.key)}>
                        <em>{i + 1}</em><span>{d.label}</span><b>{d.count} ใบ</b><i style={{ "--p": `${(d.count / departmentRank[0].count) * 100}%` } as CSSProperties} />
                      </button>
                    </li>
                  ))}
                </ol>
              )}
            </article>

            <article className="nx-card c6" aria-labelledby="nxar-h-tp">
              <h2 id="nxar-h-tp">ผู้ขอบ่อยที่สุด · กดชื่อเพื่อกรอง</h2>
              {requesterRank.length === 0 ? <p className="nxar-empty">ไม่มีข้อมูล</p> : (
                <ol className="nxar-rank">
                  {requesterRank.map((p, i) => (
                    <li key={p.person}>
                      <button type="button" className="nxar-rk" aria-pressed={personFilter === p.person} onClick={() => pickPerson(personFilter === p.person ? "all" : p.person)}>
                        <em>{i + 1}</em><span>{p.person}</span><b>{p.count} ใบ</b><i style={{ "--p": `${(p.count / requesterRank[0].count) * 100}%` } as CSSProperties} />
                      </button>
                      <a className="nxar-btn sm" href={printAllHref({ fullName: p.person, employeeId: p.employeeId })} target="_blank" rel="noopener noreferrer" aria-label={`ปริ้นทุกใบของ ${p.person}`}>ปริ้นทุกใบ</a>
                    </li>
                  ))}
                </ol>
              )}
            </article>

            {/* ปริ้นรวมทั้งหมด (audit) — ตั้งใจไม่ผูกกับตัวกรองของหน้า: จุดประสงค์คือ "เอาทุกใบของประเภทนี้ทั้งองค์กรมาปริ้น"
                ไม่ใช่ปริ้นเฉพาะที่กำลังกรองดูอยู่บนจอ · กรองปีได้เพราะยอดทั้งปีอาจมีหลายร้อยใบ (2569-08-28 ผู้ใช้ขอเพิ่ม) */}
            <article className="nx-card c12" aria-labelledby="nxar-h-bk">
              <h2 id="nxar-h-bk">ปริ้นรวมทั้งองค์กร (สำหรับ audit)</h2>
              <p className="nx-note">รวมทุกใบของพนักงานทุกคน{bulkYear !== "all" ? ` เฉพาะปี พ.ศ. ${Number(bulkYear) + 543}` : ""} ตามประเภทเป็น PDF เดียว — ไม่ขึ้นกับตัวกรองของหน้านี้</p>
              <div className="nxar-bulk">
                <label>ปีที่ยื่น
                  <Select className="nxar-in" value={bulkYear} onChange={(e) => setBulkYear(e.target.value)} aria-label="ปีที่ยื่น สำหรับปริ้นรวม">
                    <option value="all">ทุกปี</option>
                    {bulkYearOptions.map((y) => <option key={y} value={String(y)}>พ.ศ. {y + 543}</option>)}
                  </Select>
                </label>
                <div>
                  {KIND_ORDER.map((k) => (
                    <button key={k} type="button" className="nxar-btn" onClick={() => printBulk(k)} disabled={bulkPrinting !== null}>
                      {bulkPrinting === k ? "กำลังรวมไฟล์…" : BULK_KIND_LABEL[k]}
                    </button>
                  ))}
                </div>
              </div>
            </article>
          </div>
        </div>
      </div>
    </div>
  );
}
