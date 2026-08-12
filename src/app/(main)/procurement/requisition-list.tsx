"use client";


import Link from "next/link";
import { useMemo, useState, useEffect, useRef, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { ProcurementStatus, RequestPriority } from "@prisma/client";
import { Package, PackageOpen, Calendar, ChevronRight, ArrowDownWideNarrow, Download, RefreshCw, Trash2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { CopyTrackLinkButton } from "@/components/loans/copy-track-link-button";
import { useConfirm } from "@/components/ui/use-confirm";
import { cn, TH_TIME_ZONE } from "@/lib/utils";
import {
  PROC_STATUS_TH, PROC_COLUMNS, procColumnOf, outstandingSummary, outstandingQty,
  outstandingAcrossRequests, PROC_CLOSED, type ProcColumnKey,
} from "@/lib/procurement";
import { deleteRequest } from "@/lib/actions/procurement-requests";
import type { ProcRow } from "./procurement-inbox";

// สีตามคอลัมน์ (เดียวกับ kanban) — ใช้กับแถบซ้ายเรืองแสง + จุดสถานะ
const COL_TONE: Record<ProcColumnKey, string> = {
  requested: "bg-sky-500 text-sky-500",
  verified: "bg-amber-500 text-amber-500",
  ordered: "bg-violet-500 text-violet-500",
  issued: "bg-emerald-500 text-emerald-500",
  rejected: "bg-rose-500 text-rose-500",
};
const STATUS_PILL: Record<ProcurementStatus, string> = {
  requested: "border-sky-500/30 bg-sky-500/10 text-sky-600 dark:text-sky-400",
  verified: "border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400",
  approved: "border-violet-500/30 bg-violet-500/10 text-violet-600 dark:text-violet-400",
  ordered: "border-violet-500/30 bg-violet-500/10 text-violet-600 dark:text-violet-400",
  received: "border-cyan-500/30 bg-cyan-500/10 text-cyan-600 dark:text-cyan-400",
  issued: "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  rejected: "border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400",
  cancelled: "border-border bg-muted text-muted-foreground",
};
const PRIORITY_TH: Record<RequestPriority, string> = { low: "ไม่เร่ง", medium: "ปกติ", high: "เร่งด่วน" };

const AVATAR_TONES = [
  "bg-primary/20 text-primary", "bg-violet-500/20 text-violet-600 dark:text-violet-300",
  "bg-emerald-500/20 text-emerald-600 dark:text-emerald-300", "bg-amber-500/20 text-amber-600 dark:text-amber-300",
  "bg-rose-500/20 text-rose-600 dark:text-rose-300",
];
function avatarTone(key: string): string {
  let h = 0; for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return AVATAR_TONES[h % AVATAR_TONES.length];
}
const initials = (name: string) => { const t = name.trim(); return t ? [...t][0] : "?"; };
const fmtDay = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("th-TH", { day: "2-digit", month: "short", timeZone: TH_TIME_ZONE }) : "—");
const dueSoon = (iso: string | null) => !!iso && new Date(iso).getTime() < Date.now() + 3 * 86400000;

/**
 * เลย์เอาต์แถว — มือถือซ้อนเป็นการ์ด · lg ขึ้นไปเป็นตาราง 6 คอลัมน์
 *
 * ต่ำกว่า lg บีบ 6 คอลัมน์ลงจอ 375px แล้วอ่านไม่ออก และหน้านี้ต้องใช้จ่ายของหน้างานได้จริง
 * ทุก track เป็น minmax(0,…) ไม่ใช่ `fr` เปล่า — `1fr` = `minmax(auto,1fr)` ซึ่งหดได้แค่ถึง
 * คำที่ยาวที่สุดแล้วหยุด ส่วนเกินไปวาดทับเซลล์ข้าง ๆ (ดู DESIGN.md §5)
 * คอลัมน์สุดท้ายกว้างคงที่ — แต่ละแถวเป็น grid แยกกัน ถ้าใช้ auto ความกว้างจะไม่เท่ากันทำให้เยื้อง
 */
const GRID =
  "grid grid-cols-[28px_minmax(0,1fr)] gap-x-3 gap-y-2 " +
  "lg:grid-cols-[32px_minmax(0,2.4fr)_minmax(0,1.7fr)_minmax(0,2.3fr)_minmax(0,1.4fr)_132px] lg:items-center lg:gap-4";

/** "pending" = ของค้างจ่าย — มุมมองไขว้ ไม่ใช่ขั้นของงาน จึงไม่อยู่ใน PROC_COLUMNS */
type ListTab = "all" | "pending" | ProcColumnKey;

/** ใบนี้ยังมีของค้างไหม — ใบที่ปิดแล้วไม่นับ ต่อให้รายการข้างในยังค้างค้างอยู่ */
const hasOutstanding = (r: ProcRow) => !PROC_CLOSED.includes(r.status) && outstandingSummary(r.items).qty > 0;

export function RequisitionList({ rows, onOpen, unreadIds }: { rows: ProcRow[]; onOpen: (row: ProcRow) => void; unreadIds?: ReadonlySet<number> }) {
  const router = useRouter();
  const [tab, setTab] = useState<ListTab>("all");
  const [prio, setPrio] = useState<"all" | RequestPriority>("all");
  const [sort, setSort] = useState<"needed" | "recent">("needed");
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());
  const [refreshing, setRefreshing] = useState(false);
  const [deleting, startDelete] = useTransition();
  const { confirm, dialog: confirmDialog } = useConfirm();

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: rows.length, pending: 0 };
    for (const col of PROC_COLUMNS) c[col.key] = 0;
    for (const r of rows) {
      c[procColumnOf(r.status)]++;
      if (hasOutstanding(r)) c.pending++;
    }
    return c;
  }, [rows]);

  // สรุปของค้างข้ามทั้งหน้า — คำถามแรกของคนที่เปิดหน้านี้คือ "ยังมีของต้องจ่ายอีกไหม"
  // ซึ่งเดิมตอบไม่ได้เลยถ้าไม่ไล่เปิดทีละใบ
  const outstanding = useMemo(() => outstandingAcrossRequests(rows), [rows]);

  const visible = useMemo(() => {
    let f = tab === "all" ? rows : tab === "pending" ? rows.filter(hasOutstanding) : rows.filter((r) => procColumnOf(r.status) === tab);
    if (prio !== "all") f = f.filter((r) => r.priority === prio);
    const open = (r: ProcRow) => !["issued", "rejected", "cancelled"].includes(r.status);
    return [...f].sort((a, b) => {
      if (sort === "recent") return b.requestNo.localeCompare(a.requestNo);
      // needed: งานที่ยังค้าง + เร่งด่วนก่อน, แล้ววันที่ต้องการเร็วสุด
      if (open(a) !== open(b)) return open(a) ? -1 : 1;
      const pr = { high: 0, medium: 1, low: 2 } as Record<RequestPriority, number>;
      if (pr[a.priority] !== pr[b.priority]) return pr[a.priority] - pr[b.priority];
      const an = a.neededByDate ? new Date(a.neededByDate).getTime() : Infinity;
      const bn = b.neededByDate ? new Date(b.neededByDate).getTime() : Infinity;
      return an - bn;
    });
  }, [rows, tab, sort, prio]);

  // เปลี่ยนแท็บ/จำนวนแถว → ล้างการเลือก
  const rowsKey = rows.length;
  useEffect(() => { setSelected(new Set()); }, [tab, rowsKey]);

  async function refresh() {
    setRefreshing(true);
    try { router.refresh(); } finally { setTimeout(() => setRefreshing(false), 600); }
  }

  const visibleIds = useMemo(() => visible.map((r) => r.id), [visible]);
  const selectedIds = useMemo(() => visibleIds.filter((id) => selected.has(id)), [visibleIds, selected]);
  const allSelected = visibleIds.length > 0 && selectedIds.length === visibleIds.length;
  const toggleRow = (id: number) => setSelected((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const toggleAll = () => setSelected(allSelected ? new Set() : new Set(visibleIds));
  const headRef = useRef<HTMLInputElement>(null);
  useEffect(() => { if (headRef.current) headRef.current.indeterminate = selectedIds.length > 0 && !allSelected; }, [selectedIds.length, allSelected]);

  async function exportXlsx() {
    const { downloadXlsxSingle } = await import("@/lib/export/xlsx");
    const chosen = visible.filter((r) => selected.has(r.id));
    const objRows = chosen.map((r) => ({
      "เลขที่": r.requestNo, "สถานะ": PROC_STATUS_TH[r.status], "ผู้ขอ": r.reporterName, "แผนก": r.departmentName ?? "",
      "อุปกรณ์": r.items.map((i) => `${i.itemDescription} ×${i.quantity}`).join(", "),
      "ยื่นเมื่อ": fmtDay(r.createdAt), "ต้องการ": fmtDay(r.neededByDate),
      "ที่มา": r.source === "public" ? "ฟอร์มพนักงาน" : "IT คีย์เอง",
    }));
    downloadXlsxSingle("procurement-selected", "คำขอเบิก", objRows);
  }

  // ลบได้เฉพาะใบที่ปิดแล้ว (จ่ายแล้ว/ปฏิเสธ/ยกเลิก) — กฎเดียวกับปุ่มลบในหน้ารายละเอียด (ดู procurement-ticket-body.tsx)
  // กันลบใบที่ยังทำงานอยู่หลุดไปกับการเลือกหลายใบพร้อมกัน
  async function bulkDelete() {
    const chosen = visible.filter((r) => selected.has(r.id));
    const deletable = chosen.filter((r) => PROC_CLOSED.includes(r.status));
    const blocked = chosen.length - deletable.length;
    if (deletable.length === 0) {
      toast.error("ลบได้เฉพาะคำขอที่ปิดแล้ว (จ่ายแล้ว/ปฏิเสธ/ยกเลิก) — ที่เลือกไว้ยังไม่ปิดสักใบ");
      return;
    }
    const ok = await confirm({
      title: `ลบคำขอ ${deletable.length} รายการ?`,
      description: blocked > 0
        ? `ย้ายไปถังขยะ กู้คืนได้ภายหลังจากหน้าตั้งค่า — อีก ${blocked} รายการที่เลือกไว้ยังไม่ปิด จะไม่ถูกลบ`
        : "ย้ายไปถังขยะ กู้คืนได้ภายหลังจากหน้าตั้งค่า",
      tone: "destructive",
    });
    if (!ok) return;
    startDelete(async () => {
      let failed = 0;
      for (const r of deletable) {
        const res = await deleteRequest(r.id);
        if (!res.success) failed++;
      }
      if (failed > 0) toast.warning(`ลบไม่สำเร็จ ${failed} จาก ${deletable.length} รายการ`);
      else toast.success(`ลบ ${deletable.length} รายการแล้ว`);
      setSelected(new Set());
      router.refresh();
    });
  }

  return (
    <div className="space-y-3">
      {/* แถบสรุปของค้าง — ตอบ "ยังมีของต้องจ่ายอีกไหม" ตั้งแต่บรรทัดแรกโดยไม่ต้องเปิดใบไหนเลย */}
      {outstanding.qty > 0 && (
        <button
          type="button"
          onClick={() => setTab(tab === "pending" ? "all" : "pending")}
          aria-pressed={tab === "pending"}
          className={cn(
            "flex w-full flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border px-4 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
            tab === "pending" ? "border-amber-500/50 bg-amber-500/[0.12]" : "border-amber-500/30 bg-amber-500/[0.07] hover:bg-amber-500/[0.11]",
          )}
        >
          <PackageOpen className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
          <span className="text-sm font-semibold text-amber-700 dark:text-amber-300">
            ค้างจ่าย <span className="tabular-nums">{outstanding.qty}</span> ชิ้น จาก <span className="tabular-nums">{outstanding.requests}</span> ใบ
          </span>
          {outstanding.overdueRequests > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full border border-destructive/30 bg-destructive/10 px-2 py-0.5 text-2xs font-semibold text-destructive">
              เลยวันที่ต้องการแล้ว {outstanding.overdueRequests} ใบ
            </span>
          )}
          <span className="ml-auto text-2xs text-muted-foreground">
            {tab === "pending" ? "กำลังกรองเฉพาะที่ค้าง — กดอีกครั้งเพื่อดูทั้งหมด" : "กดเพื่อดูเฉพาะใบที่ยังค้าง"}
          </span>
        </button>
      )}

      {/* filter tab pills + sort */}
      <div className="flex flex-wrap items-center gap-2">
        {(["all", "pending", ...PROC_COLUMNS.map((c) => c.key)] as ListTab[]).map((key) => {
          const active = tab === key;
          const label = key === "all" ? "ทั้งหมด" : key === "pending" ? "ค้างจ่าย" : PROC_COLUMNS.find((c) => c.key === key)!.label;
          return (
            <button key={key} onClick={() => setTab(key)} aria-pressed={active}
              /* 44px บนมือถือตามเกณฑ์เป้ากด · 32px บนเดสก์ท็อปที่ใช้เมาส์เล็งได้แม่นกว่า */
              className={cn("flex h-11 items-center gap-2 rounded-xl border px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 lg:h-8",
                active ? "neb-pill-active" : "neb-pill")}>
              {!active && key === "pending" && <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />}
              {!active && key !== "all" && key !== "pending" && <span className={cn("h-1.5 w-1.5 rounded-full", COL_TONE[key as ProcColumnKey].split(" ")[0])} />}
              {label}
              <span className={cn("rounded-full px-1.5 text-2xs font-semibold tabular-nums", active ? "bg-primary/20" : "bg-muted text-muted-foreground")}>{counts[key] ?? 0}</span>
            </button>
          );
        })}
        {/* กรองความเร่งด่วน — มือถือกินเต็มบรรทัด กดง่ายกว่ายัดต่อท้ายชิปอื่น */}
        <div className="flex w-full items-center gap-0.5 rounded-xl border border-border p-0.5 lg:ml-auto lg:w-auto">
          {(["all", "high", "medium", "low"] as const).map((p) => (
            <button key={p} onClick={() => setPrio(p)} aria-pressed={prio === p}
              className={cn("min-h-[40px] flex-1 rounded-lg px-2 text-2xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 lg:min-h-0 lg:flex-none lg:py-1",
                prio === p ? "bg-primary/15 text-primary" : "text-muted-foreground hover:text-foreground")}>
              {p === "all" ? "ทุกความเร่ง" : PRIORITY_TH[p]}
            </button>
          ))}
        </div>
        <button onClick={refresh} disabled={refreshing} title="รีเฟรชรายการคำขอ"
          className="flex h-8 items-center gap-1.5 rounded-xl border border-border px-3 text-xs text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:opacity-60">
          <RefreshCw className={cn("h-3.5 w-3.5", refreshing && "animate-spin")} /> รีเฟรช
        </button>
        <button onClick={() => setSort((s) => (s === "needed" ? "recent" : "needed"))}
          className="flex h-8 items-center gap-1.5 rounded-xl border border-border px-3 text-xs text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
          <ArrowDownWideNarrow className="h-3.5 w-3.5" /> เรียง: {sort === "needed" ? "วันที่ต้องการ" : "ล่าสุด"}
        </button>
      </div>

      {/* bulk bar */}
      {selectedIds.length > 0 && (
        <div role="status" aria-live="polite" className="flex flex-wrap items-center gap-3 rounded-xl border border-primary/25 bg-primary/[0.07] px-4 py-2.5">
          <span className="text-xs font-semibold text-primary">เลือก {selectedIds.length} คำขอ</span>
          <span className="h-4 w-px bg-border" />
          <button onClick={exportXlsx} className="flex items-center gap-1.5 rounded-lg border border-border bg-card/60 px-3 py-1.5 text-2xs text-foreground transition-colors hover:border-primary/35">
            <Download className="h-3.5 w-3.5" /> ส่งออก Excel
          </button>
          <button onClick={bulkDelete} disabled={deleting} className="flex items-center gap-1.5 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-1.5 text-2xs text-destructive transition-colors hover:bg-destructive/15 disabled:opacity-50">
            <Trash2 className="h-3.5 w-3.5" /> ลบที่เลือก
          </button>
          <button onClick={() => setSelected(new Set())} className="ml-auto text-2xs text-muted-foreground transition-colors hover:text-foreground">ยกเลิก</button>
        </div>
      )}

      {/* table */}
      {visible.length === 0 ? (
        <Card className="p-10 text-center text-sm text-muted-foreground">ไม่มีคำขอในหมวดนี้</Card>
      ) : (
        <div>
          {/* หัวตารางมีความหมายเฉพาะตอนที่แถวเรียงเป็นคอลัมน์จริง — บนมือถือแถวซ้อนเป็นการ์ด
              หัวตารางจะกลายเป็นแถวคำลอย ๆ ที่ไม่ตรงกับอะไรเลย จึงซ่อน (checkbox เลือกทั้งหมดย้ายลงมาแทน) */}
          <div className={cn(GRID, "hidden border-b border-border px-3 pb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground lg:grid")}>
            <span className="flex items-center">
              <input ref={headRef} type="checkbox" checked={allSelected} onChange={toggleAll} aria-label="เลือกทุกคำขอที่แสดง"
                className="h-4 w-4 cursor-pointer rounded border-muted-foreground/40 accent-primary" />
            </span>
            <span>เลขที่ / สถานะ</span><span>ผู้ขอ / แผนก</span><span>อุปกรณ์</span><span>ยื่น / ต้องการ</span><span className="text-right">ดำเนินการ</span>
          </div>
          <label className="flex min-h-[44px] items-center gap-2 border-b border-border px-3 text-xs text-muted-foreground lg:hidden">
            <input type="checkbox" checked={allSelected} onChange={toggleAll}
              className="h-5 w-5 cursor-pointer rounded border-muted-foreground/40 accent-primary" />
            เลือกทุกคำขอที่แสดง ({visible.length})
          </label>
          <div>
            {visible.map((r) => <Row key={r.id} r={r} selected={selected.has(r.id)} onToggle={() => toggleRow(r.id)} onOpen={() => onOpen(r)} isUnread={unreadIds?.has(r.id) ?? false} />)}
          </div>
        </div>
      )}
      {confirmDialog}
    </div>
  );
}

function Row({ r, selected, onToggle, onOpen, isUnread }: { r: ProcRow; selected: boolean; onToggle: () => void; onOpen: () => void; isUnread: boolean }) {
  const col = procColumnOf(r.status);
  const closed = ["issued", "rejected", "cancelled"].includes(r.status);
  const out = outstandingSummary(r.items);
  const showOutstanding = !closed && out.qty > 0;
  const totalQty = r.items.filter((i) => i.status !== "cancelled").reduce((n, i) => n + i.quantity, 0);
  const issuedQty = totalQty - out.qty;

  return (
    <div className={cn(
      GRID,
      "relative overflow-hidden rounded-xl border-b border-border/50 px-3 py-3 transition-colors",
      selected ? "bg-primary/[0.06]" : "hover:bg-muted/40",
    )}>
      {/* คลิกทั้งแถว → หน้าเต็มของใบ (ของเดิมเปิดป็อปอัป ทำให้หน้าเต็มแทบไม่มีใครไปถึง)
          เป็นลิงก์จริง จึงเปิดแท็บใหม่/คัดลอกลิงก์ได้ ซึ่งปุ่มทำไม่ได้ */}
      <Link href={`/procurement/${r.requestNo}`} aria-label={`เปิดคำขอ ${r.requestNo}`}
        className="absolute inset-0 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/45" />

      {/* เป้ากดของ checkbox บนมือถือต้อง ≥44px — กล่อง 16px กดพลาดตลอด
          ขยายเป้าด้วย padding ลบ ไม่ใช่ขยายตัว checkbox (จะเทอะทะบนเดสก์ท็อป) */}
      <span className="relative z-10 -my-2 flex items-center py-2 lg:my-0 lg:py-0">
        <input type="checkbox" checked={selected} onChange={onToggle} aria-label={`เลือก ${r.requestNo}`}
          className="h-5 w-5 cursor-pointer rounded border-muted-foreground/40 accent-primary lg:h-4 lg:w-4" />
      </span>

      {/* เลขที่ / สถานะ */}
      <div className="pointer-events-none relative col-start-2 flex min-w-0 items-stretch gap-3 lg:col-start-auto">
        <span className={cn("w-[3px] shrink-0 rounded-full shadow-[0_0_8px_currentColor]", COL_TONE[col])} />
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            {/* จุด "ใหม่" — คำขอที่เข้ามาแล้วยังไม่มีใครเปิดดูเลย เดิมหาไม่เจอเวลามีคำขอเข้าใหม่ในลิสต์ยาวๆ */}
            {isUnread && <span className="h-2 w-2 shrink-0 rounded-full bg-sky-500 shadow-[0_0_6px_theme(colors.sky.500)]" aria-label="ยังไม่ได้เปิดดู" title="ยังไม่ได้เปิดดู" />}
            <span className={cn("font-mono text-xs text-foreground", isUnread ? "font-bold" : "font-semibold")}>{r.requestNo}</span>
            {r.priority === "high" && <span className="rounded-md border border-red-500/30 bg-red-500/10 px-1.5 text-2xs font-semibold text-red-600 dark:text-red-400">เร่งด่วน</span>}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-1">
            <span className={cn("inline-block rounded-md border px-1.5 py-0.5 text-2xs font-medium", STATUS_PILL[r.status])}>
              {PROC_STATUS_TH[r.status]}
            </span>
            {/* "ค้าง 3 ชิ้น" แยกป้ายออกจากสถานะใบ — เดิมเป็น "3/5" ต่อท้ายป้ายสถานะซึ่งอ่านไม่ออกว่าคืออะไร
                และไม่ได้บอกว่าเหลือเท่าไร (ต้องลบเอง) ป้ายนี้บอกจำนวนที่ยังต้องทำตรง ๆ */}
            {showOutstanding && (
              <span className="inline-flex items-center gap-1 rounded-md border border-amber-500/35 bg-amber-500/10 px-1.5 py-0.5 text-2xs font-semibold text-amber-700 dark:text-amber-300">
                ค้าง {out.qty} ชิ้น
                {out.awaitingStock > 0 && out.ready > 0 && (
                  <span className="font-normal opacity-80">({out.ready} พร้อมจ่าย)</span>
                )}
                {out.awaitingStock > 0 && out.ready === 0 && <span className="font-normal opacity-80">(รอของ)</span>}
              </span>
            )}
          </div>
          {/* แถบความคืบหน้า — เห็นสัดส่วนได้ในพริบตาโดยไม่ต้องอ่านตัวเลข */}
          {showOutstanding && totalQty > 0 && (
            <div className="mt-1 h-1 w-24 overflow-hidden rounded-full bg-foreground/10" role="img" aria-label={`จ่ายแล้ว ${issuedQty} จาก ${totalQty} ชิ้น`}>
              <span className="block h-full rounded-full bg-emerald-500" style={{ width: `${(issuedQty / totalQty) * 100}%` }} />
            </div>
          )}
          <div className="mt-0.5 text-2xs text-muted-foreground">{r.source === "public" ? "🌐 ฟอร์มพนักงาน" : "⌨️ IT คีย์เอง"}</div>
          {/* คำร้องทุกใบมีลิงก์ติดตามสาธารณะ — ต้องเปิด pointer-events กลับเฉพาะจุดนี้เพราะการ์ดทั้งใบเป็น
              pointer-events-none (คลิกทั้งแถวไปเปิดผ่าน <Link> ที่ซ้อนอยู่ด้านล่างแทน) */}
          {r.trackToken && (
            <div className="pointer-events-auto mt-1.5 inline-block" onClick={(e) => e.stopPropagation()}>
              <CopyTrackLinkButton token={r.trackToken} basePath="/track-request" />
            </div>
          )}
        </div>
      </div>

      {/* ผู้ขอ / แผนก */}
      <div className="pointer-events-none relative col-start-2 flex min-w-0 items-center gap-2 lg:col-start-auto">
        <span className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold", avatarTone(r.reporterName))}>{initials(r.reporterName)}</span>
        <div className="min-w-0">
          <div className="truncate text-xs font-semibold text-foreground">{r.reporterName}</div>
          <div className="truncate text-2xs text-muted-foreground">{r.departmentName ?? "—"}</div>
        </div>
      </div>

      {/* อุปกรณ์ — ชิปหลายชิ้น */}
      <div className="pointer-events-none relative col-start-2 flex min-w-0 flex-wrap items-center gap-1 lg:col-start-auto">
        {/* เรียงของที่ยังค้างขึ้นก่อน — ใบที่มีหลายรายการ ชิ้นที่ต้องทำต้องไม่ถูกดันตกไปอยู่หลัง "+2" */}
        {[...r.items].sort((a, b) => outstandingQty(b) - outstandingQty(a)).slice(0, 4).map((it) => {
          const left = outstandingQty(it);
          const cancelled = it.status === "cancelled";
          return (
            <span key={it.id} className={cn(
              "inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-2xs",
              cancelled ? "border-border bg-muted text-muted-foreground line-through"
                : left > 0 ? "border-amber-500/35 bg-amber-500/[0.08] text-foreground"
                : "border-border bg-muted text-muted-foreground",
            )}>
              {/* จุดสี: ส้ม = ยังค้าง · เขียว = จ่ายครบแล้ว — แยกออกได้โดยไม่ต้องอ่านตัวเลข */}
              {!cancelled && <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", left > 0 ? "bg-amber-500" : "bg-emerald-500")} aria-hidden="true" />}
              {cancelled && <Package className="h-2.5 w-2.5 shrink-0 text-muted-foreground" />}
              <span className="max-w-[140px] truncate">{it.itemDescription}</span>
              <span className={cn(left > 0 ? "font-semibold text-amber-700 dark:text-amber-300" : "text-muted-foreground")}>
                {left > 0 && left < it.quantity ? `ค้าง ${left}/${it.quantity}` : `×${it.quantity}`}
              </span>
            </span>
          );
        })}
        {r.items.length > 4 && <span className="text-2xs text-muted-foreground">+{r.items.length - 4}</span>}
      </div>

      {/* ยื่น / ต้องการ */}
      <div className="pointer-events-none relative col-start-2 text-2xs lg:col-start-auto">
        <div className="text-muted-foreground">ยื่น {fmtDay(r.createdAt)}</div>
        {r.neededByDate && (
          <div className={cn("mt-0.5 inline-flex items-center gap-1 font-medium", closed ? "text-muted-foreground/60" : dueSoon(r.neededByDate) ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground")}>
            <Calendar className="h-3 w-3" /> ต้องการ {fmtDay(r.neededByDate)}
          </div>
        )}
      </div>

      {/* ดำเนินการ — มือถือ: แถบเต็มความกว้างใต้เนื้อหา ปุ่มสูง 44px กดด้วยนิ้วได้จริง */}
      <div className="relative z-10 col-start-2 flex items-center justify-end gap-1.5 border-t border-border/50 pt-2 lg:col-start-auto lg:border-0 lg:pt-0">
        {r.status === "issued" ? (
          <span className="rounded-md bg-emerald-500/10 px-2 py-1 text-2xs font-medium text-emerald-600 dark:text-emerald-400">จ่ายแล้ว</span>
        ) : r.status === "rejected" ? (
          <span className="rounded-md bg-rose-500/10 px-2 py-1 text-2xs font-medium text-rose-600 dark:text-rose-400">ตีกลับแล้ว</span>
        ) : r.status === "cancelled" ? (
          <span className="rounded-md bg-muted px-2 py-1 text-2xs font-medium text-muted-foreground">ยกเลิกแล้ว</span>
        ) : (
          <button type="button" onClick={onOpen}
            className="min-h-[44px] flex-1 rounded-lg border border-primary/30 bg-primary/10 px-2.5 text-xs font-medium text-primary transition-colors hover:bg-primary/15 lg:min-h-0 lg:flex-none lg:py-1 lg:text-2xs">
            จ่าย / จัดการ
          </button>
        )}
        {/* ลูกศรท้ายแถว = ไปหน้าเต็ม · ปุ่ม "จ่าย / จัดการ" ยังเปิดป็อปอัปไว้ทำงานเร็ว ๆ จากลิสต์ */}
        <Link href={`/procurement/${r.requestNo}`} aria-label={`ดูรายละเอียด ${r.requestNo}`}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground lg:h-7 lg:w-7">
          <ChevronRight className="h-4 w-4" />
        </Link>
      </div>
    </div>
  );
}
