"use client";

import { Select } from "@/components/ui/select";
import { useMemo, useState, useTransition } from "react";
import Link from "@/components/ui/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, ChevronDown, ChevronsUpDown, Download, MoreHorizontal, Plus } from "lucide-react";
import type { ClaimOutcome, RepairStatus, RepairType } from "@prisma/client";
import { cn, formatCurrency, formatDate } from "@/lib/utils";
import { REPAIR_TYPE_LABEL_SHORT } from "@/lib/repair-type";
import { REPAIR_STATUS_LABEL } from "@/lib/repair-status";
import { REPAIR_REPORT_LINKS } from "@/lib/repair-report-links";
import { groupVendorHoldings, UNKNOWN_VENDOR_KEY } from "@/lib/utils/vendor-holdings";
import { approveRepair, cancelRepair } from "@/lib/actions/repairs";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useConfirm } from "@/components/ui/use-confirm";
import { StatDetailDialog, type StatItem } from "@/components/dashboard/stat-detail-dialog";
import { OpenRepairDialog } from "@/components/repairs/open-repair-dialog";
import { RepairActions } from "@/components/repairs/repair-actions";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "./nx-repairs.css";

export type RepairActiveRow = {
  id: number;
  ticketNo: string;
  assetId: string;
  assetDbId: number;
  assetLabel: string;
  categoryCode: string;
  type: RepairType;
  claimOutcome: ClaimOutcome | null;
  vendorName: string | null;
  symptom: string | null;
  sentDate: Date | null;
  expectedReturn: Date | null;
  estimatedCost: number | null;
  status: string;
  isComponentTicket: boolean;
  needsApproval: boolean;
  componentLabel: string | null;
  componentType: string | null;
  componentSerialNo: string | null;
  componentAlreadyOut: boolean;
  createdByEmail: string | null;
  createdByName: string | null;
};

export type RepairStats = {
  returnedThisMonth: number;
  totalCost: number;
  avgDays: number | null;
  byCategory: { name: string; count: number }[];
};
export type RepairLists = { returned: StatItem[]; costed: StatItem[] };

type Chip = "all" | "overdue" | "needsApproval" | "claim" | "internal";
type SortKey = "no" | "sym" | "type" | "vend" | "sent" | "due" | "cost" | "st";
type Sort = { key: SortKey; dir: 1 | -1 } | null;

const MS_DAY = 86_400_000;
/** เลขวันตามปฏิทินไทย — sentDate/expectedReturn เป็นคอลัมน์ DATE (เที่ยงคืน UTC) บวก 7 ชม. แล้วได้วันเดียวกันเสมอ */
const thaiDay = (ms: number) => Math.floor((ms + 7 * 3_600_000) / MS_DAY);
const STATUS_RANK: Record<string, number> = { open: 0, in_progress: 1, waiting_parts: 2 };
const STATUS_TONE: Record<string, string> = { open: "", in_progress: "info", waiting_parts: "warn" };
const statusLabel = (s: string) => REPAIR_STATUS_LABEL[s as RepairStatus] ?? s;
const vendorKeyOf = (r: RepairActiveRow) => (r.vendorName?.trim() ? r.vendorName.trim().toLowerCase() : UNKNOWN_VENDOR_KEY);
/** ใบซ่อมภายในที่ไม่ได้ระบุร้าน = ซ่อมเองในแผนก ไม่ใช่ "ลืมกรอกร้าน" */
const vendorText = (r: RepairActiveRow) => r.vendorName?.trim() || (r.type === "internal" ? "ซ่อมในแผนก" : "ไม่ระบุร้าน");

const SORT_LABEL: Record<SortKey, string> = {
  no: "เลขที่", sym: "อาการ / อุปกรณ์", type: "ประเภท", vend: "ร้าน / ศูนย์", sent: "ส่งซ่อม", due: "กำหนดคืน", cost: "ค่าประมาณการ", st: "สถานะ",
};
const SORT_OPTIONS: readonly { value: string; label: string; sort: Sort }[] = [
  { value: "default", label: "เรียง: ต้องจัดการก่อน", sort: null },
  { value: "sent-asc", label: "เรียง: ส่งซ่อมนานสุดก่อน", sort: { key: "sent", dir: 1 } },
  { value: "sent-desc", label: "เรียง: ส่งซ่อมล่าสุดก่อน", sort: { key: "sent", dir: -1 } },
  { value: "due-asc", label: "เรียง: ใกล้กำหนดคืนก่อน", sort: { key: "due", dir: 1 } },
  { value: "cost-desc", label: "เรียง: ค่าประมาณการสูงก่อน", sort: { key: "cost", dir: -1 } },
  { value: "no-desc", label: "เรียง: เลขที่ใบล่าสุดก่อน", sort: { key: "no", dir: -1 } },
  { value: "st-asc", label: "เรียง: สถานะ", sort: { key: "st", dir: 1 } },
];
const sortValueOf = (s: Sort) => (s ? SORT_OPTIONS.find((o) => o.sort?.key === s.key && o.sort.dir === s.dir)?.value ?? "custom" : "default");

/**
 * หน้างานซ่อม / เคลม (ธีม nx) — แบบที่อนุมัติ: docs/mockups/repairs-nx-minimal.html (แบบ A ตารางเป็นหลัก)
 *
 * ตารางเขียนเอง ไม่ใช้ <DataTable> (แบบเดียวกับ access-list-view.tsx): ต้องการบรรทัดรอง จำนวนวันกำกับ และการ์ดจอแคบ
 * ที่จัดเรียงเฉพาะหน้า · ความสามารถเดิมของตาราง (เรียง เลือกหลายใบแล้วยกเลิก ส่งออก Excel ค้นหา) ทำซ้ำไว้ที่นี่
 * ไดอะล็อกรับคืน/ยกเลิก/แจ้งรออะไหล่ ยังเป็นของ <RepairActions> ตัวเดิม (ผ่าน renderTrigger) ไม่เขียนซ้ำ
 */
export function RepairsNxView({
  rows, stats, lists, nowMs, monthLabel, categories, vendorNames, vendors, departments, receiverNames, operatorEmail,
}: {
  rows: RepairActiveRow[]; stats: RepairStats; lists: RepairLists;
  /** "ตอนนี้" จาก server — ห้ามเรียก Date.now() ตอน render (ค่าต่างกันระหว่าง server/client = hydration ไม่ตรง) */
  nowMs: number; monthLabel: string;
  categories: { id: number; code: string; nameTh: string }[]; vendorNames: string[]; vendors: { id: number; name: string }[];
  departments: { id: number; name: string }[]; receiverNames: string[]; operatorEmail: string | null;
}) {
  const router = useRouter();
  const [chip, setChip] = useState<Chip>("all");
  const [vendorKey, setVendorKey] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<Sort>(null);
  const [picked, setPicked] = useState<ReadonlySet<number>>(new Set());
  const [openNew, setOpenNew] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [bulkPending, startBulk] = useTransition();
  const { confirm, dialog: confirmDialog } = useConfirm();

  const today = thaiDay(nowMs);
  // กติกา "เลยกำหนด" เดียวกับแจ้งเตือนและกระดานร้าน (groupVendorHoldings): วันคาดว่าได้คืนผ่านมาแล้ว
  const isLate = (r: RepairActiveRow) => r.expectedReturn != null && r.expectedReturn.getTime() < nowMs;
  const ageOf = (r: RepairActiveRow) => (r.sentDate ? Math.max(0, today - thaiDay(r.sentDate.getTime())) : null);
  const leftOf = (r: RepairActiveRow) => (r.expectedReturn ? thaiDay(r.expectedReturn.getTime()) - today : null);

  const holdings = useMemo(() => {
    // กลุ่ม "ไม่ระบุร้าน" ที่ทุกใบเป็นซ่อมภายใน = ของอยู่ในแผนกเอง ไม่ใช่ลืมกรอกร้าน
    const allInternal = rows.filter((r) => vendorKeyOf(r) === UNKNOWN_VENDOR_KEY).every((r) => r.type === "internal");
    return groupVendorHoldings(rows, nowMs).map((h) => (h.key === UNKNOWN_VENDOR_KEY && allInternal ? { ...h, label: "ซ่อมในแผนก" } : h));
  }, [rows, nowMs]);
  const maxDays = Math.max(1, ...holdings.map((h) => h.maxDaysOut ?? 0));
  const lateCount = rows.filter(isLate).length;
  const claimCount = rows.filter((r) => r.type === "claim").length;
  const internalCount = rows.filter((r) => r.type === "internal").length;
  const chips: { key: Chip; label: string; count: number }[] = [
    { key: "all", label: "ทั้งหมด", count: rows.length },
    { key: "overdue", label: "เลยกำหนดคืน", count: lateCount },
    { key: "needsApproval", label: "รออนุมัติ", count: rows.filter((r) => r.needsApproval).length },
    { key: "claim", label: "เคลม", count: claimCount },
    { key: "internal", label: "ซ่อมภายใน", count: internalCount },
  ];

  const visible = useMemo(() => {
    const late = (r: RepairActiveRow) => r.expectedReturn != null && r.expectedReturn.getTime() < nowMs;
    const needle = q.trim().toLowerCase();
    const list = rows.filter((r) =>
      (chip === "all" || (chip === "overdue" && late(r)) || (chip === "needsApproval" && r.needsApproval) || (chip === "claim" && r.type === "claim") || (chip === "internal" && r.type === "internal")) &&
      (!vendorKey || vendorKeyOf(r) === vendorKey) &&
      (!needle || [r.ticketNo, r.assetId, r.assetLabel, r.vendorName, r.symptom, r.createdByName, r.componentLabel].filter(Boolean).join(" ").toLowerCase().includes(needle)));
    const sent = (r: RepairActiveRow) => r.sentDate?.getTime() ?? Number.MAX_SAFE_INTEGER;
    const due = (r: RepairActiveRow) => r.expectedReturn?.getTime() ?? Number.MAX_SAFE_INTEGER;
    const cmp = (a: RepairActiveRow, b: RepairActiveRow, k: SortKey): number => {
      switch (k) {
        case "no": return a.ticketNo.localeCompare(b.ticketNo);
        case "sym": return (a.symptom ?? "").localeCompare(b.symptom ?? "", "th");
        case "type": return REPAIR_TYPE_LABEL_SHORT[a.type].localeCompare(REPAIR_TYPE_LABEL_SHORT[b.type], "th");
        case "vend": return vendorText(a).localeCompare(vendorText(b), "th");
        case "sent": return sent(a) - sent(b);
        case "due": return due(a) - due(b);
        case "cost": return (a.estimatedCost ?? -1) - (b.estimatedCost ?? -1);
        case "st": return (STATUS_RANK[a.status] ?? 9) - (STATUS_RANK[b.status] ?? 9);
      }
    };
    // ค่าเริ่มต้น: ใบที่ต้องจัดการก่อน — เลยกำหนด → รออนุมัติ → ส่งซ่อมมานานสุด
    return list.sort((a, b) => (sort ? sort.dir * cmp(a, b, sort.key) : Number(late(b)) - Number(late(a)) || Number(b.needsApproval) - Number(a.needsApproval) || sent(a) - sent(b)));
  }, [rows, chip, vendorKey, q, sort, nowMs]);

  const pickedVisible = visible.filter((r) => picked.has(r.id));
  const allPicked = visible.length > 0 && pickedVisible.length === visible.length;
  const togglePick = (id: number) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const toggleAll = () => setPicked((s) => { const n = new Set(s); for (const r of visible) { if (allPicked) n.delete(r.id); else n.add(r.id); } return n; });
  const toggleSort = (key: SortKey) => setSort((s) => (!s || s.key !== key ? { key, dir: 1 } : s.dir === 1 ? { key, dir: -1 } : null));

  async function bulkCancel() {
    const targets = pickedVisible;
    if (!(await confirm({ title: `ยกเลิกใบงาน ${targets.length} รายการ?`, description: "ไม่นับค่าใช้จ่าย และคืนสถานะเครื่อง", tone: "destructive" }))) return;
    startBulk(async () => {
      let failed = 0;
      for (const r of targets) { const res = await cancelRepair({ id: r.id }); if (!res.ok) failed++; }
      if (failed > 0) toast.warning(`ยกเลิกไม่สำเร็จ ${failed} จาก ${targets.length} รายการ`);
      else toast.success(`ยกเลิก ${targets.length} รายการแล้ว`);
      setPicked(new Set());
      router.refresh();
    });
  }

  async function exportXlsx() {
    setExporting(true);
    try {
      const { downloadXlsxSingle } = await import("@/lib/export/xlsx");
      await downloadXlsxSingle("งานซ่อมที่ยังเปิดอยู่", "งานซ่อม", visible.map((r) => ({
        "เลขที่": r.ticketNo,
        "รหัสอุปกรณ์": r.assetId,
        "อุปกรณ์": r.assetLabel,
        "ชิ้นส่วน": r.componentLabel ?? "",
        "ประเภท": REPAIR_TYPE_LABEL_SHORT[r.type],
        "ร้าน / ศูนย์": vendorText(r),
        "อาการ": r.symptom ?? "",
        "ส่งซ่อม": r.sentDate ? formatDate(r.sentDate) : "",
        "ส่งซ่อมมาแล้ว (วัน)": ageOf(r) ?? "",
        "กำหนดคืน": r.expectedReturn ? formatDate(r.expectedReturn) : "",
        "ค่าประมาณการ": r.estimatedCost ?? "",
        "รออนุมัติค่าซ่อม": r.needsApproval ? "ใช่" : "",
        "สถานะ": statusLabel(r.status),
        "ผู้สร้างรายการ": r.createdByName ?? "",
      })));
    } catch {
      toast.error("ส่งออกไม่สำเร็จ ลองใหม่อีกครั้ง");
    } finally {
      setExporting(false);
    }
  }

  const th = (k: SortKey, cls?: string) => {
    const active = sort?.key === k;
    return (
      <th className={cn(`c-${k}`, cls)} aria-sort={active ? (sort!.dir === 1 ? "ascending" : "descending") : "none"}>
        <button type="button" className="nxv-sort" onClick={() => toggleSort(k)}>
          {SORT_LABEL[k]}
          {active ? (sort!.dir === 1 ? <ArrowUp aria-hidden="true" /> : <ArrowDown aria-hidden="true" />) : <ChevronsUpDown aria-hidden="true" />}
        </button>
      </th>
    );
  };
  const pickedVendor = vendorKey ? holdings.find((h) => h.key === vendorKey)?.label ?? null : null;

  return (
    <div className="nxr nxv">
      {confirmDialog}
      <OpenRepairDialog hideTrigger open={openNew} onOpenChange={setOpenNew} categories={categories} vendorNames={vendorNames} vendors={vendors} departments={departments} />
      <div className="nxr-wrap nx-enter">
        <div className="nxv-top">
          <div className="nxv-hero">
            <b>{rows.length}</b>
            <div>
              <strong>{rows.length > 0 ? "ใบงานที่ยังเปิดอยู่" : "ไม่มีใบงานที่เปิดอยู่"}</strong>
              <span>{rows.length > 0 ? `ส่งร้าน / เคลม ${rows.length - internalCount} ใบ · ซ่อมภายใน ${internalCount} ใบ` : "อุปกรณ์ทุกชิ้นที่ส่งซ่อมรับคืนครบแล้ว"}</span>
            </div>
          </div>
          <div className="nxv-acts">
            <DropdownMenu>
              <DropdownMenuTrigger className="nxv-btn">รายงาน <ChevronDown aria-hidden="true" /></DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-60">
                {REPAIR_REPORT_LINKS.map(({ href, label, icon: Icon }) => (
                  <DropdownMenuItem key={href} asChild className="min-h-11 text-sm">
                    <Link href={href}><Icon className="h-4 w-4" aria-hidden="true" /> {label}</Link>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
            <Link href="/repairs/history" className="nxv-btn">ประวัติซ่อม / เคลม</Link>
            <button type="button" className="nxv-btn pri" onClick={() => setOpenNew(true)}><Plus aria-hidden="true" /> เปิดใบงานซ่อม</button>
          </div>
        </div>

        <div className="nx-card nxv-strip" role="group" aria-label="ตัวเลขสรุป">
          <button type="button" aria-pressed={chip === "overdue"} onClick={() => setChip(chip === "overdue" ? "all" : "overdue")}>
            <span className={cn("nxv-cell", lateCount > 0 && "crit")}>
              <span className="k">เลยกำหนดคืน</span>
              <span className="n">{lateCount} <small>ใบ</small></span>
              <span className="s">{lateCount > 0 ? "กดเพื่อดูเฉพาะใบเหล่านี้" : "ไม่มีใบเลยกำหนด"}</span>
            </span>
          </button>
          <button type="button" aria-pressed={chip === "claim"} onClick={() => setChip(chip === "claim" ? "all" : "claim")}>
            <span className="nxv-cell info">
              <span className="k">เคลมประกันค้าง</span>
              <span className="n">{claimCount} <small>ใบ</small></span>
              <span className="s">รอศูนย์บริการส่งคืน</span>
            </span>
          </button>
          <StatDetailDialog title="รับคืนเดือนนี้" items={lists.returned}>
            <span className="nxv-cell ok">
              <span className="k">รับคืนเดือนนี้</span>
              <span className="n">{stats.returnedThisMonth} <small>ใบ</small></span>
              <span className="s">{monthLabel}</span>
            </span>
          </StatDetailDialog>
          <div>
            <span className="nxv-cell">
              <span className="k">เวลาซ่อมเฉลี่ย</span>
              <span className="n">{stats.avgDays != null ? <>{stats.avgDays} <small>วัน</small></> : "—"}</span>
              <span className="s">จากส่งซ่อมถึงรับคืน</span>
            </span>
          </div>
          <StatDetailDialog title="รายการที่มีค่าซ่อม" items={lists.costed}>
            <span className="nxv-cell">
              <span className="k">ค่าซ่อมสะสม</span>
              <span className="n">{Math.round(stats.totalCost).toLocaleString("th-TH")} <small>บาท</small></span>
              <span className="s">รวมช่างเข้าหน้างาน</span>
            </span>
          </StatDetailDialog>
        </div>

        <section className="nxv-work" aria-label="ใบงานที่ยังเปิดอยู่">
          <div className="nxv-tools">
            <div className="contents" role="group" aria-label="ตัวกรอง">
              {chips.map((c) => (
                <button key={c.key} type="button" className={cn("nxv-chip", c.key === "overdue" && c.count > 0 && "alert")} aria-pressed={chip === c.key} onClick={() => setChip(c.key)}>
                  {c.label}<i>{c.count}</i>
                </button>
              ))}
            </div>
            <input className="nxv-in nxv-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหาเลขที่ใบ อุปกรณ์ ร้าน อาการ" aria-label="ค้นหาใบงาน" />
            {/* จอแคบแถวเป็นการ์ด หัวคอลัมน์หาย — เรียงผ่านรายการนี้แทน */}
            <Select className="nxv-in nxv-sortsel" aria-label="เรียงตาม" value={sortValueOf(sort)} onChange={(e) => setSort(SORT_OPTIONS.find((o) => o.value === e.target.value)?.sort ?? null)}>
              {SORT_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              {sortValueOf(sort) === "custom" && sort && <option value="custom">เรียง: {SORT_LABEL[sort.key]}</option>}
            </Select>
            <button type="button" className="nxv-btn" onClick={exportXlsx} disabled={exporting || visible.length === 0}>
              <Download aria-hidden="true" /> {exporting ? "กำลังส่งออก…" : "ส่งออก Excel"}
            </button>
          </div>

          {pickedVendor && (
            <p className="nxv-vtag">กำลังดูเฉพาะ <b>{pickedVendor}</b>
              <button type="button" className="nxv-btn sm" onClick={() => setVendorKey(null)}>ล้างตัวกรองร้าน</button>
            </p>
          )}
          {pickedVisible.length > 0 && (
            <div className="nxv-bulk" role="status">
              <span>เลือกไว้ {pickedVisible.length} ใบ</span>
              <div>
                <button type="button" className="nxv-btn sm" onClick={() => setPicked(new Set())}>ยกเลิกการเลือก</button>
                <button type="button" className="nxv-btn sm danger" disabled={bulkPending} onClick={bulkCancel}>ยกเลิกใบงานที่เลือก ({pickedVisible.length})</button>
              </div>
            </div>
          )}

          {visible.length === 0 ? (
            <div className="nx-card nxv-empty">{rows.length === 0 ? "ไม่มีใบงานที่เปิดอยู่ กด “เปิดใบงานซ่อม” เพื่อเริ่มใบใหม่" : "ไม่มีใบงานตรงกับตัวกรอง"}</div>
          ) : (
            <div className="nx-card nxv-tcard">
              <table className="nxv-tbl">
                <thead>
                  <tr>
                    <th className="c-sel">
                      <label className="nxv-ck">
                        <input type="checkbox" checked={allPicked} aria-label="เลือกทุกใบที่แสดง" onChange={toggleAll}
                          ref={(el) => { if (el) el.indeterminate = pickedVisible.length > 0 && !allPicked; }} />
                      </label>
                    </th>
                    {th("no")}{th("sym")}{th("type")}{th("vend")}{th("sent")}{th("due")}{th("cost", "r")}{th("st")}
                    <th className="c-act"><span className="nx-sr">การทำงาน</span></th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((r) => {
                    const late = isLate(r), age = ageOf(r), left = leftOf(r);
                    return (
                      <tr key={r.id} className={cn(picked.has(r.id) && "sel", late && "late")} onClick={() => router.push(`/repairs/${r.ticketNo}`)}>
                        <td className="c-sel" onClick={(e) => e.stopPropagation()}>
                          <label className="nxv-ck"><input type="checkbox" checked={picked.has(r.id)} aria-label={`เลือก ${r.ticketNo}`} onChange={() => togglePick(r.id)} /></label>
                        </td>
                        <td className="c-no" translate="no">{r.ticketNo}</td>
                        <td className="c-sym">
                          <b><Link href={`/repairs/${r.ticketNo}`} onClick={(e) => e.stopPropagation()}>{r.symptom?.trim() || "ไม่ได้ระบุอาการ"}</Link></b>
                          <span className="nxv-sub">
                            <span className="nxv-only n nxv-mono" translate="no">{r.ticketNo} · </span>
                            {r.assetLabel} · <span className="nxv-mono" translate="no">{r.assetId}</span>
                            <span className="nxv-only t"> · {REPAIR_TYPE_LABEL_SHORT[r.type]}</span>
                            <span className="nxv-only v"> · {vendorText(r)}</span>
                          </span>
                          {r.componentLabel && <span className="nxv-comp">เฉพาะชิ้นส่วน · {r.componentLabel}</span>}
                        </td>
                        <td className="c-type">{REPAIR_TYPE_LABEL_SHORT[r.type]}</td>
                        <td className="c-vend">{r.vendorName?.trim() ? r.vendorName : <span className="nxv-dim">{vendorText(r)}</span>}</td>
                        <td className="c-sent">
                          {r.sentDate ? <>{formatDate(r.sentDate)}<span className={cn("nxv-sub", r.status === "waiting_parts" && "w")}>{age === 0 ? "วันนี้" : `${age} วันแล้ว`}</span></> : <span className="nxv-dim">ยังไม่ส่ง</span>}
                        </td>
                        <td className="c-due">
                          {r.expectedReturn ? (
                            <>{formatDate(r.expectedReturn)}
                              <span className={cn("nxv-sub", late && "l")}>
                                {left != null && left < 0 ? `เลยมา ${-left} วัน` : left === 0 ? "ครบกำหนดวันนี้" : `อีก ${left} วัน`}
                              </span>
                            </>
                          ) : <span className="nxv-dim">ไม่ได้ระบุ</span>}
                        </td>
                        <td className="c-cost r">
                          {r.estimatedCost != null ? formatCurrency(r.estimatedCost) : <span className="nxv-dim">ยังไม่ประเมิน</span>}
                          {r.needsApproval && <span className="nxv-sub w">เกินวงเงิน รออนุมัติ</span>}
                        </td>
                        <td className="c-st"><span className={cn("nxv-pill", STATUS_TONE[r.status])}>{statusLabel(r.status)}</span></td>
                        <td className="c-act" onClick={(e) => e.stopPropagation()}>
                          <RowActions row={r} receiverNames={receiverNames} departments={departments} operatorEmail={operatorEmail} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <p className="nxv-count">
            แสดง {visible.length} จาก {rows.length} ใบ{sort ? "" : " · เรียงใบที่ต้องจัดการไว้บนสุด"} · ใบที่รับคืนหรือยกเลิกแล้วอยู่ใน <Link href="/repairs/history">ประวัติซ่อม / เคลม</Link>
          </p>
        </section>

        {rows.length > 0 && (
          <div className="nxv-pair">
            <div className="nx-card nxv-box">
              <h2>ของอยู่ที่ไหน</h2>
              <p>แถบแสดงจำนวนวันที่ค้างนานสุดของแต่ละที่ · กดเพื่อกรองตาราง</p>
              <ul className="nxv-vlist">
                {holdings.map((h) => (
                  <li key={h.key}>
                    <button type="button" className="nxv-vrow" aria-pressed={vendorKey === h.key} onClick={() => setVendorKey(vendorKey === h.key ? null : h.key)}>
                      <span>{h.label}
                        <small className={h.overdue > 0 ? "l" : undefined}>
                          {h.overdue > 0 ? `เลยกำหนดคืน ${h.overdue} ใบ · ` : ""}{h.maxDaysOut != null ? `ค้างนานสุด ${h.maxDaysOut} วัน` : "ยังไม่ได้ระบุวันส่ง"}
                        </small>
                      </span>
                      <i>{h.count}</i>
                      <u aria-hidden="true"><s className={h.overdue > 0 ? "l" : undefined} style={{ width: `${Math.max(4, ((h.maxDaysOut ?? 0) / maxDays) * 100)}%` }} /></u>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
            <div className="nx-card nxv-box">
              <h2>ค้างตามประเภทอุปกรณ์</h2>
              <p>นับเฉพาะใบที่ยังเปิดอยู่</p>
              <div className="nxv-bars">
                {stats.byCategory.map((c) => (
                  <div key={c.name} className="nxv-bar">
                    <span>{c.name}</span><b>{c.count} ใบ</b>
                    <u aria-hidden="true"><s style={{ width: `${(c.count / Math.max(1, stats.byCategory[0]?.count ?? 1)) * 100}%` }} /></u>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * ปุ่มของแถว: ปุ่มหลัก = ขั้นถัดไปของใบนั้น (รออนุมัติ → อนุมัติ · รออะไหล่ → อะไหล่มาแล้ว · นอกนั้น → รับคืน)
 * ที่เหลืออยู่ในเมนู "…" — ใบใหม่ถูกสร้างเป็น "กำลังซ่อม" ทันที (openRepair) จึงไม่มีขั้น "เริ่มซ่อม"
 */
function RowActions({ row: r, receiverNames, departments, operatorEmail }: {
  row: RepairActiveRow; receiverNames: string[]; departments: { id: number; name: string }[]; operatorEmail: string | null;
}) {
  const router = useRouter();
  const [approving, startApprove] = useTransition();
  const status = r.status === "open" || r.status === "in_progress" || r.status === "waiting_parts" ? r.status : undefined;

  function approve() {
    startApprove(async () => {
      const res = await approveRepair({ id: r.id });
      if (res.ok) { toast.success("อนุมัติค่าซ่อมแล้ว — ปิดงานได้แล้ว"); router.refresh(); }
      else toast.error(res.error ?? "อนุมัติไม่สำเร็จ");
    });
  }

  return (
    <RepairActions
      id={r.id} estimatedCost={r.estimatedCost} receiverNames={receiverNames} departments={departments} status={status}
      isComponentTicket={r.isComponentTicket} componentLabel={r.componentLabel} componentType={r.componentType}
      componentSerialNo={r.componentSerialNo} componentAlreadyOut={r.componentAlreadyOut} operatorEmail={operatorEmail}
      repairType={r.type} initialClaimOutcome={r.claimOutcome} assetId={r.assetId} assetDbId={r.assetDbId} categoryCode={r.categoryCode}
      renderTrigger={(api) => {
        const primary: "approve" | "resume" | "return" = r.needsApproval ? "approve" : r.status === "waiting_parts" ? "resume" : "return";
        return (
          <div className="nxv-rowact">
            {primary === "approve" && <button type="button" className="nxv-btn sm pri" disabled={approving} onClick={approve}>อนุมัติค่าซ่อม</button>}
            {primary === "resume" && <button type="button" className="nxv-btn sm" disabled={api.busy} onClick={api.toggleWaitingParts}>อะไหล่มาแล้ว</button>}
            {primary === "return" && <button type="button" className="nxv-btn sm" disabled={api.busy} onClick={api.openReturn}>รับคืน</button>}
            <DropdownMenu>
              <DropdownMenuTrigger className="nxv-btn sm ico" aria-label={`เมนูเพิ่มเติมของ ${r.ticketNo}`}><MoreHorizontal aria-hidden="true" /></DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                <DropdownMenuItem asChild className="min-h-11 text-sm"><Link href={`/repairs/${r.ticketNo}`}>เปิดใบงาน</Link></DropdownMenuItem>
                {primary !== "return" && <DropdownMenuItem className="min-h-11 text-sm" onSelect={api.openReturn}>รับคืน</DropdownMenuItem>}
                {r.status === "in_progress" && <DropdownMenuItem className="min-h-11 text-sm" onSelect={api.toggleWaitingParts}>แจ้งรออะไหล่</DropdownMenuItem>}
                {r.status === "waiting_parts" && primary !== "resume" && <DropdownMenuItem className="min-h-11 text-sm" onSelect={api.toggleWaitingParts}>อะไหล่มาแล้ว กลับมาซ่อมต่อ</DropdownMenuItem>}
                <DropdownMenuItem className="min-h-11 text-sm text-destructive" onSelect={api.openCancel}>ยกเลิกใบงาน</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        );
      }}
    />
  );
}
