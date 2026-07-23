"use client";

import { useEffect, useMemo, useOptimistic, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { Search, Clock, UserPlus, LayoutGrid, List } from "lucide-react";
import { assignRequest, updateRequestStatus } from "@/lib/actions/repair-requests";
import { RequestBoard } from "./request-board";
import { RequestCard } from "./request-card";
import { RequestDetailDialog } from "./request-detail-dialog";
import { ACCENT, COLUMNS, columnOf, isOpenish, triageSort, type ColumnKey, type Row, type Staff } from "./shared";
import { TicketLabelsProvider, type TicketLabels } from "./ticket-labels";

const VIEW_KEY = "requests:view";
const TICK_MS = 60_000;

type Patch = { id: number; status?: string; assignedToEmail?: string | null };

export function RequestsInbox({ requests, staff, vendorNames, labels }: { requests: Row[]; staff: Staff[]; vendorNames: string[]; labels: TicketLabels }) {
  const router = useRouter();
  const [, startRow] = useTransition();
  // ค้างเฉพาะการ์ดที่กำลังอัปเดต — ไม่ freeze ทั้งกระดาน
  const [busyIds, setBusyIds] = useState<ReadonlySet<number>>(new Set());
  // นาฬิกาสำหรับคิด overdue ใหม่ — เริ่มที่ null เพื่อใช้ค่า server ตอน render แรก (กัน hydration mismatch)
  const [nowMs, setNowMs] = useState<number | null>(null);
  const [search, setSearch] = useState("");
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [unassignedOnly, setUnassignedOnly] = useState(false);
  const [view, setView] = useState<"board" | "list">("board");
  const [columnFilter, setColumnFilter] = useState<ColumnKey | null>(null);
  const [mobileColumn, setMobileColumn] = useState<ColumnKey>("new");
  const [detailId, setDetailId] = useState<number | null>(null);

  // การ์ดย้ายคอลัมน์ทันทีที่กด ไม่ต้องรอ server round-trip
  const [rows, applyPatch] = useOptimistic(requests, (state: Row[], patch: Patch) =>
    state.map((r) => (r.id === patch.id ? { ...r, ...patch } : r))
  );

  useEffect(() => {
    const saved = localStorage.getItem(VIEW_KEY);
    if (saved === "board" || saved === "list") setView(saved);
  }, []);

  // SLA เดินตลอดเวลา — ถ้าไม่เดินนาฬิกาเอง ธง "เกินกำหนด" จะค้างที่ค่าตอนโหลดหน้า
  // (งานด่วนสูง SLA 4 ชม. เจ้าหน้าที่เปิดบอร์ดทิ้งไว้ทั้งวันจะไม่มีวันเห็นแบดจ์แดง)
  useEffect(() => {
    setNowMs(Date.now());
    const id = setInterval(() => { if (!document.hidden) setNowMs(Date.now()); }, TICK_MS);
    const onVis = () => { if (!document.hidden) setNowMs(Date.now()); };
    document.addEventListener("visibilitychange", onVis);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", onVis); };
  }, []);
  const switchView = (v: "board" | "list") => { setView(v); localStorage.setItem(VIEW_KEY, v); };

  // อีเมล → ชื่อจริง (กันโชว์อีเมลดิบ/gmail ส่วนตัว)
  const nameByEmail = useMemo(() => {
    const m: Record<string, string> = {};
    for (const s of staff) if (s.email) m[s.email] = s.fullName?.trim() || s.email;
    return m;
  }, [staff]);
  const nameOf = (email: string | null) => (email ? nameByEmail[email] ?? email : null);

  // quick-action บนการ์ด: optimistic → server action → refresh (rollback อัตโนมัติถ้าพัง)
  const act = (patch: Patch, fn: () => Promise<{ success: boolean; error?: string }>, ok: string) => {
    setBusyIds((s) => new Set(s).add(patch.id));
    startRow(async () => {
      applyPatch(patch);
      try {
        const r = await fn();
        if (r.success) { toast.success(ok); router.refresh(); }
        else toast.error(r.error ?? "ผิดพลาด");
      } finally {
        setBusyIds((s) => { const n = new Set(s); n.delete(patch.id); return n; });
      }
    });
  };
  const onStatus = (r: Row, status: "new" | "reviewing" | "on_hold" | "closed") =>
    act({ id: r.id, status }, () => updateRequestStatus(r.id, status), "อัปเดตสถานะแล้ว");
  // ลากการ์ดหย่อนลงคอลัมน์ → เปลี่ยนสถานะ (reuse onStatus/optimistic)
  const onDropCard = (id: number, colKey: ColumnKey) => {
    const row = live.find((r) => r.id === id);
    if (!row || columnOf(row) === colKey) return; // ไม่พบ/คอลัมน์เดิม → ไม่ทำอะไร
    if (row.status === "converted") { toast.error("คำร้องที่แปลงเป็นใบซ่อมแล้ว เปลี่ยนสถานะจากหน้ารายละเอียด"); return; }
    if (colKey === "repairing") { setDetailId(id); toast.info("เปิดใบซ่อม: เลือกอุปกรณ์ในหน้ารายละเอียด"); return; } // pseudo-status ต้องเลือกอุปกรณ์
    onStatus(row, colKey); // new / reviewing / on_hold / closed
  };
  const onAssign = (r: Row, email: string | null) =>
    act({ id: r.id, assignedToEmail: email }, () => assignRequest(r.id, email), email ? "มอบหมายแล้ว" : "ยกเลิกการมอบหมายแล้ว");

  // คิด overdue ใหม่จาก dueDate ที่ส่งมาแล้ว — ไม่ต้องยิง query เพิ่ม
  // nowMs === null (SSR / render แรก) → คงค่าที่ server คำนวณไว้
  const live = useMemo(
    () => (nowMs === null ? rows : rows.map((r) => {
      const od = isOpenish(r.status) && nowMs > new Date(r.dueDate).getTime();
      return od === r.overdue ? r : { ...r, overdue: od };
    })),
    [rows, nowMs]
  );

  // ผ่านค้นหา + เกินกำหนด + ยังไม่มอบหมาย แต่ยังไม่กรองตามคอลัมน์ — ใช้คำนวณ colCounts
  // ให้ตัวเลขบนชิปแต่ละสถานะนิ่ง ไม่ยุบเหลือ 0 เวลากดเลือกคอลัมน์อื่น
  const baseFiltered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return live.filter((r) => {
      if (overdueOnly && !r.overdue) return false;
      if (unassignedOnly && r.assignedToEmail) return false;
      if (q && ![r.requestNo, r.reporterName, r.departmentName, r.location, r.description].filter(Boolean).join(" ").toLowerCase().includes(q)) return false;
      return true;
    });
  }, [live, search, overdueOnly, unassignedOnly]);

  const filtered = useMemo(() => {
    const rows = columnFilter === null ? baseFiltered : baseFiltered.filter((r) => columnOf(r) === columnFilter);
    return [...rows].sort(triageSort);
  }, [baseFiltered, columnFilter]);

  const colCounts = useMemo(() => {
    const c = Object.fromEntries(COLUMNS.map((x) => [x.key, 0])) as Record<ColumnKey, number>;
    for (const r of baseFiltered) c[columnOf(r)]++;
    return c;
  }, [baseFiltered]);
  const overdueCount = useMemo(() => live.filter((r) => r.overdue).length, [live]);

  // dialog อ่านค่าล่าสุดจาก rows เสมอ (หลัง refresh) ไม่ใช่ snapshot ตอนกด
  const detailRow = detailId !== null ? live.find((r) => r.id === detailId) ?? null : null;

  // ปิด dialog แล้วโฟกัสต้องกลับไปที่การ์ดเดิม (dialog เปิดด้วย state ไม่ใช่ Radix Trigger
  // Radix จึงไม่รู้ว่าจะคืนโฟกัสไปไหน — คนใช้คีย์บอร์ดจะหลุดไปต้นหน้า)
  const closeDetail = () => {
    const id = detailId;
    setDetailId(null);
    requestAnimationFrame(() => {
      document.querySelector<HTMLElement>(`[data-request-card="${id}"]`)?.focus();
    });
  };

  // คอลัมน์ที่ผูกกับสถานะใช้ป้ายที่ตั้งค่าได้; "repairing" เป็น pseudo-status ไม่มีใน labels → ใช้ default
  const colLabel = (c: (typeof COLUMNS)[number]) => labels.status[c.key] ?? c.label;

  return (
    <TicketLabelsProvider value={labels}>
    <div className="space-y-3">
      {/* ---------- toolbar ---------- */}
      <div className="flex flex-col gap-2">
        {/* แถวที่ 1: ค้นหา + สลับมุมมอง */}
        <div className="flex items-center gap-2">
          <div className="relative flex-1 sm:flex-initial">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="ค้นหา: เลขคำร้อง / ชื่อ / แผนก / รายละเอียด…" aria-label="ค้นหาคำร้อง" className="w-full pl-8 sm:w-72" />
          </div>

          <div className="ml-auto flex items-center gap-0.5 rounded-xl border border-border p-0.5" role="group" aria-label="รูปแบบการแสดงผล">
            {([["board", LayoutGrid, "บอร์ด"], ["list", List, "รายการ"]] as const).map(([v, Icon, label]) => (
              <button key={v} onClick={() => switchView(v)} aria-pressed={view === v}
                className={cn("flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
                  view === v ? "bg-primary/15 text-primary" : "text-muted-foreground hover:text-foreground")}>
                <Icon className="h-3.5 w-3.5" /> {label}
              </button>
            ))}
          </div>
        </div>

        {/* แถวที่ 2: ตัวกรอง — เกินกำหนด / ยังไม่มอบหมาย / ชิปนับจำนวนต่อสถานะ */}
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={() => setOverdueOnly((v) => !v)} aria-pressed={overdueOnly}
            className={cn("flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40", overdueOnly ? "border-red-500/40 bg-red-500/10 text-red-600 dark:text-red-400" : "border-border text-muted-foreground hover:text-foreground")}>
            <Clock className="h-3.5 w-3.5" /> เกินกำหนด ({overdueCount})
          </button>
          <button onClick={() => setUnassignedOnly((v) => !v)} aria-pressed={unassignedOnly}
            className={cn("flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40", unassignedOnly ? "neb-pill-active" : "neb-pill")}>
            <UserPlus className="h-3.5 w-3.5" /> ยังไม่มอบหมาย
          </button>

          {/* ---------- ชิปนับจำนวนต่อสถานะ — กดเพื่อกรองเฉพาะคอลัมน์นั้น กดซ้ำเพื่อยกเลิก ---------- */}
          {COLUMNS.map((c) => (
            <button key={c.key} type="button" onClick={() => setColumnFilter((k) => (k === c.key ? null : c.key))} aria-pressed={columnFilter === c.key}
              className={cn("flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
                columnFilter === c.key ? cn("border-transparent bg-primary/10 ring-2", ACCENT[c.accent].text, ACCENT[c.accent].ring) : "border-border text-muted-foreground hover:text-foreground")}>
              <span className={cn("h-1.5 w-1.5 rounded-full", ACCENT[c.accent].dot)} />
              {colLabel(c)} <span className="tabular-nums opacity-70">({colCounts[c.key]})</span>
            </button>
          ))}
        </div>
      </div>

      {/* ---------- แท็บคอลัมน์ (เฉพาะจอเล็ก โหมดบอร์ด) ---------- */}
      {view === "board" && (
        <div className="flex gap-1.5 overflow-x-auto pb-0.5 lg:hidden">
          {COLUMNS.map((c) => (
            <button key={c.key} onClick={() => setMobileColumn(c.key)} aria-pressed={mobileColumn === c.key}
              className={cn("flex shrink-0 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
                mobileColumn === c.key ? "neb-pill-active" : "neb-pill")}>
              <span className={cn("h-1.5 w-1.5 rounded-full", ACCENT[c.accent].dot)} />
              {colLabel(c)} <span className="tabular-nums opacity-70">({colCounts[c.key]})</span>
            </button>
          ))}
        </div>
      )}

      {/* ---------- เนื้อหา ---------- */}
      {filtered.length === 0 ? (
        <Card className="p-8 text-center text-sm text-muted-foreground">ไม่มีรายการที่ตรงเงื่อนไข</Card>
      ) : view === "board" ? (
        <RequestBoard rows={filtered} staff={staff} nameOf={nameOf} busyIds={busyIds}
          onOpen={(r) => setDetailId(r.id)} onStatus={onStatus} onAssign={onAssign} onDropCard={onDropCard} mobileColumn={mobileColumn} />
      ) : (
        <div className="space-y-2">
          {filtered.map((r) => (
            <RequestCard key={r.id} row={r} staff={staff} nameOf={nameOf} busy={busyIds.has(r.id)} wide
              onOpen={() => setDetailId(r.id)} onStatus={(s) => onStatus(r, s)} onAssign={(e) => onAssign(r, e)} />
          ))}
        </div>
      )}

      {detailRow && <RequestDetailDialog request={detailRow} staff={staff} vendorNames={vendorNames} onClose={closeDetail} />}
    </div>
    </TicketLabelsProvider>
  );
}
