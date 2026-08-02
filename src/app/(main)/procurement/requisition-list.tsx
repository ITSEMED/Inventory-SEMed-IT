"use client";


import Link from "next/link";
import { useMemo, useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import type { ProcurementStatus, RequestPriority } from "@prisma/client";
import { Package, Calendar, ChevronRight, ArrowDownWideNarrow, Download, RefreshCw } from "lucide-react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { PROC_STATUS_TH, PROC_COLUMNS, procColumnOf, issuedProgress, type ProcColumnKey } from "@/lib/procurement";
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
const fmtDay = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("th-TH", { day: "2-digit", month: "short" }) : "—");
const dueSoon = (iso: string | null) => !!iso && new Date(iso).getTime() < Date.now() + 3 * 86400000;

// คอลัมน์สุดท้ายกว้างคงที่ (ไม่ใช่ auto) — แต่ละแถวเป็น grid แยกกัน ถ้าใช้ auto ความกว้างจะไม่เท่ากันทำให้เยื้อง
const GRID = "grid grid-cols-[32px_2.4fr_1.7fr_2.3fr_1.4fr_132px] items-center gap-4";

type ListTab = "all" | ProcColumnKey;

export function RequisitionList({ rows, onOpen }: { rows: ProcRow[]; onOpen: (row: ProcRow) => void }) {
  const router = useRouter();
  const [tab, setTab] = useState<ListTab>("all");
  const [prio, setPrio] = useState<"all" | RequestPriority>("all");
  const [sort, setSort] = useState<"needed" | "recent">("needed");
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());
  const [refreshing, setRefreshing] = useState(false);

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: rows.length };
    for (const col of PROC_COLUMNS) c[col.key] = 0;
    for (const r of rows) c[procColumnOf(r.status)]++;
    return c;
  }, [rows]);

  const visible = useMemo(() => {
    let f = tab === "all" ? rows : rows.filter((r) => procColumnOf(r.status) === tab);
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

  return (
    <div className="space-y-3">
      {/* filter tab pills + sort */}
      <div className="flex flex-wrap items-center gap-2">
        {(["all", ...PROC_COLUMNS.map((c) => c.key)] as ListTab[]).map((key) => {
          const active = tab === key;
          const label = key === "all" ? "ทั้งหมด" : PROC_COLUMNS.find((c) => c.key === key)!.label;
          return (
            <button key={key} onClick={() => setTab(key)} aria-pressed={active}
              className={cn("flex h-8 items-center gap-2 rounded-xl border px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
                active ? "neb-pill-active" : "neb-pill")}>
              {!active && key !== "all" && <span className={cn("h-1.5 w-1.5 rounded-full", COL_TONE[key as ProcColumnKey].split(" ")[0])} />}
              {label}
              <span className={cn("rounded-full px-1.5 text-2xs font-semibold tabular-nums", active ? "bg-primary/20" : "bg-muted text-muted-foreground")}>{counts[key] ?? 0}</span>
            </button>
          );
        })}
        {/* กรองความเร่งด่วน */}
        <div className="ml-auto flex items-center gap-0.5 rounded-xl border border-border p-0.5">
          {(["all", "high", "medium", "low"] as const).map((p) => (
            <button key={p} onClick={() => setPrio(p)} aria-pressed={prio === p}
              className={cn("rounded-lg px-2 py-1 text-2xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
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
          <button onClick={() => setSelected(new Set())} className="ml-auto text-2xs text-muted-foreground transition-colors hover:text-foreground">ยกเลิก</button>
        </div>
      )}

      {/* table */}
      {visible.length === 0 ? (
        <Card className="p-10 text-center text-sm text-muted-foreground">ไม่มีคำขอในหมวดนี้</Card>
      ) : (
        <div>
          <div className={cn(GRID, "border-b border-border px-3 pb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground")}>
            <span className="flex items-center">
              <input ref={headRef} type="checkbox" checked={allSelected} onChange={toggleAll} aria-label="เลือกทุกคำขอที่แสดง"
                className="h-4 w-4 cursor-pointer rounded border-muted-foreground/40 accent-primary" />
            </span>
            <span>เลขที่ / สถานะ</span><span>ผู้ขอ / แผนก</span><span>อุปกรณ์</span><span>ยื่น / ต้องการ</span><span className="text-right">ดำเนินการ</span>
          </div>
          <div>
            {visible.map((r) => <Row key={r.id} r={r} selected={selected.has(r.id)} onToggle={() => toggleRow(r.id)} onOpen={() => onOpen(r)} />)}
          </div>
        </div>
      )}
    </div>
  );
}

function Row({ r, selected, onToggle, onOpen }: { r: ProcRow; selected: boolean; onToggle: () => void; onOpen: () => void }) {
  const col = procColumnOf(r.status);
  const closed = ["issued", "rejected", "cancelled"].includes(r.status);
  const prog = issuedProgress(r.items);

  return (
    <div className={cn(GRID, "relative rounded-xl border-b border-border/50 px-3 py-3 transition-colors", selected ? "bg-primary/[0.06]" : "hover:bg-muted/40")}>
      {/* คลิกทั้งแถว → หน้าเต็มของใบ (ของเดิมเปิดป็อปอัป ทำให้หน้าเต็มแทบไม่มีใครไปถึง)
          เป็นลิงก์จริง จึงเปิดแท็บใหม่/คัดลอกลิงก์ได้ ซึ่งปุ่มทำไม่ได้ */}
      <Link href={`/procurement/${r.requestNo}`} aria-label={`เปิดคำขอ ${r.requestNo}`}
        className="absolute inset-0 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/45" />

      <span className="relative z-10 flex items-center">
        <input type="checkbox" checked={selected} onChange={onToggle} aria-label={`เลือก ${r.requestNo}`}
          className="h-4 w-4 cursor-pointer rounded border-muted-foreground/40 accent-primary" />
      </span>

      {/* เลขที่ / สถานะ */}
      <div className="pointer-events-none relative flex min-w-0 items-stretch gap-3">
        <span className={cn("w-[3px] shrink-0 rounded-full shadow-[0_0_8px_currentColor]", COL_TONE[col])} />
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs font-semibold text-foreground">{r.requestNo}</span>
            {r.priority === "high" && <span className="rounded-md border border-red-500/30 bg-red-500/10 px-1.5 text-2xs font-semibold text-red-600 dark:text-red-400">เร่งด่วน</span>}
          </div>
          <span className={cn("mt-1 inline-block rounded-md border px-1.5 py-0.5 text-2xs font-medium", STATUS_PILL[r.status])}>
            {PROC_STATUS_TH[r.status]}{prog.total > 1 ? ` · ${prog.done}/${prog.total}` : ""}
          </span>
          <div className="mt-0.5 text-2xs text-muted-foreground">{r.source === "public" ? "🌐 ฟอร์มพนักงาน" : "⌨️ IT คีย์เอง"}</div>
        </div>
      </div>

      {/* ผู้ขอ / แผนก */}
      <div className="pointer-events-none relative flex min-w-0 items-center gap-2">
        <span className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold", avatarTone(r.reporterName))}>{initials(r.reporterName)}</span>
        <div className="min-w-0">
          <div className="truncate text-xs font-semibold text-foreground">{r.reporterName}</div>
          <div className="truncate text-2xs text-muted-foreground">{r.departmentName ?? "—"}</div>
        </div>
      </div>

      {/* อุปกรณ์ — ชิปหลายชิ้น */}
      <div className="pointer-events-none relative flex min-w-0 flex-wrap items-center gap-1">
        {r.items.slice(0, 4).map((it) => (
          <span key={it.id} className="inline-flex items-center gap-1 rounded-md border border-border bg-muted px-1.5 py-0.5 text-2xs text-foreground">
            <Package className="h-2.5 w-2.5 shrink-0 text-muted-foreground" />
            <span className="max-w-[140px] truncate">{it.itemDescription}</span>
            <span className="text-muted-foreground">×{it.quantity}</span>
          </span>
        ))}
        {r.items.length > 4 && <span className="text-2xs text-muted-foreground">+{r.items.length - 4}</span>}
      </div>

      {/* ยื่น / ต้องการ */}
      <div className="pointer-events-none relative text-2xs">
        <div className="text-muted-foreground">ยื่น {fmtDay(r.createdAt)}</div>
        {r.neededByDate && (
          <div className={cn("mt-0.5 inline-flex items-center gap-1 font-medium", closed ? "text-muted-foreground/60" : dueSoon(r.neededByDate) ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground")}>
            <Calendar className="h-3 w-3" /> ต้องการ {fmtDay(r.neededByDate)}
          </div>
        )}
      </div>

      {/* ดำเนินการ */}
      <div className="relative z-10 flex items-center justify-end gap-1.5">
        {r.status === "issued" ? (
          <span className="rounded-md bg-emerald-500/10 px-2 py-1 text-2xs font-medium text-emerald-600 dark:text-emerald-400">จ่ายแล้ว</span>
        ) : r.status === "rejected" ? (
          <span className="rounded-md bg-rose-500/10 px-2 py-1 text-2xs font-medium text-rose-600 dark:text-rose-400">ตีกลับแล้ว</span>
        ) : r.status === "cancelled" ? (
          <span className="rounded-md bg-muted px-2 py-1 text-2xs font-medium text-muted-foreground">ยกเลิกแล้ว</span>
        ) : (
          <button type="button" onClick={onOpen} className="rounded-lg border border-primary/30 bg-primary/10 px-2.5 py-1 text-2xs font-medium text-primary transition-colors hover:bg-primary/15">
            จ่าย / จัดการ
          </button>
        )}
        {/* ลูกศรท้ายแถว = ไปหน้าเต็ม · ปุ่ม "จ่าย / จัดการ" ยังเปิดป็อปอัปไว้ทำงานเร็ว ๆ จากลิสต์ */}
        <Link href={`/procurement/${r.requestNo}`} aria-label={`ดูรายละเอียด ${r.requestNo}`} className="flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground">
          <ChevronRight className="h-4 w-4" />
        </Link>
      </div>
    </div>
  );
}
