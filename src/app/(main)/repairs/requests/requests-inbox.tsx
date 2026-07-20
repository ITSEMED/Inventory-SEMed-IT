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
import { ACCENT, COLUMNS, columnOf, triageSort, type ColumnKey, type Row, type Staff } from "./shared";

const VIEW_KEY = "requests:view";

type Patch = { id: number; status?: string; assignedToEmail?: string | null };

export function RequestsInbox({ requests, staff }: { requests: Row[]; staff: Staff[] }) {
  const router = useRouter();
  const [rowBusy, startRow] = useTransition();
  const [search, setSearch] = useState("");
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [unassignedOnly, setUnassignedOnly] = useState(false);
  const [view, setView] = useState<"board" | "list">("board");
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
    startRow(async () => {
      applyPatch(patch);
      const r = await fn();
      if (r.success) { toast.success(ok); router.refresh(); }
      else toast.error(r.error ?? "ผิดพลาด");
    });
  };
  const onStatus = (r: Row, status: "new" | "reviewing" | "on_hold" | "closed") =>
    act({ id: r.id, status }, () => updateRequestStatus(r.id, status), "อัปเดตสถานะแล้ว");
  const onAssign = (r: Row, email: string | null) =>
    act({ id: r.id, assignedToEmail: email }, () => assignRequest(r.id, email), email ? "มอบหมายแล้ว" : "ยกเลิกการมอบหมายแล้ว");

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows
      .filter((r) => {
        if (overdueOnly && !r.overdue) return false;
        if (unassignedOnly && r.assignedToEmail) return false;
        if (q && ![r.requestNo, r.reporterName, r.departmentName, r.location, r.description].filter(Boolean).join(" ").toLowerCase().includes(q)) return false;
        return true;
      })
      .sort(triageSort);
  }, [rows, search, overdueOnly, unassignedOnly]);

  const colCounts = useMemo(() => {
    const c = { new: 0, reviewing: 0, on_hold: 0, done: 0 } as Record<ColumnKey, number>;
    for (const r of filtered) c[columnOf(r.status)]++;
    return c;
  }, [filtered]);
  const overdueCount = useMemo(() => rows.filter((r) => r.overdue).length, [rows]);

  // dialog อ่านค่าล่าสุดจาก rows เสมอ (หลัง refresh) ไม่ใช่ snapshot ตอนกด
  const detailRow = detailId !== null ? rows.find((r) => r.id === detailId) ?? null : null;

  return (
    <div className="space-y-3">
      {/* ---------- toolbar ---------- */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="ค้นหา: เลขคำร้อง / ชื่อ / แผนก / รายละเอียด…" aria-label="ค้นหาคำร้อง" className="w-full pl-8 sm:w-72" />
        </div>
        <button onClick={() => setOverdueOnly((v) => !v)} aria-pressed={overdueOnly}
          className={cn("flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40", overdueOnly ? "border-red-500/40 bg-red-500/10 text-red-600 dark:text-red-400" : "border-border text-muted-foreground hover:text-foreground")}>
          <Clock className="h-3.5 w-3.5" /> เกินกำหนด ({overdueCount})
        </button>
        <button onClick={() => setUnassignedOnly((v) => !v)} aria-pressed={unassignedOnly}
          className={cn("flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40", unassignedOnly ? "neb-pill-active" : "neb-pill")}>
          <UserPlus className="h-3.5 w-3.5" /> ยังไม่มอบหมาย
        </button>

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

      {/* ---------- แท็บคอลัมน์ (เฉพาะจอเล็ก โหมดบอร์ด) ---------- */}
      {view === "board" && (
        <div className="flex gap-1.5 overflow-x-auto pb-0.5 lg:hidden">
          {COLUMNS.map((c) => (
            <button key={c.key} onClick={() => setMobileColumn(c.key)} aria-pressed={mobileColumn === c.key}
              className={cn("flex shrink-0 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
                mobileColumn === c.key ? "neb-pill-active" : "neb-pill")}>
              <span className={cn("h-1.5 w-1.5 rounded-full", ACCENT[c.accent].dot)} />
              {c.label} <span className="tabular-nums opacity-70">({colCounts[c.key]})</span>
            </button>
          ))}
        </div>
      )}

      {/* ---------- เนื้อหา ---------- */}
      {filtered.length === 0 ? (
        <Card className="p-8 text-center text-sm text-muted-foreground">ไม่มีรายการที่ตรงเงื่อนไข</Card>
      ) : view === "board" ? (
        <RequestBoard rows={filtered} staff={staff} nameOf={nameOf} busy={rowBusy}
          onOpen={(r) => setDetailId(r.id)} onStatus={onStatus} onAssign={onAssign} mobileColumn={mobileColumn} />
      ) : (
        <div className="space-y-2">
          {filtered.map((r) => (
            <RequestCard key={r.id} row={r} staff={staff} nameOf={nameOf} busy={rowBusy} wide
              onOpen={() => setDetailId(r.id)} onStatus={(s) => onStatus(r, s)} onAssign={(e) => onAssign(r, e)} />
          ))}
        </div>
      )}

      {detailRow && <RequestDetailDialog request={detailRow} staff={staff} onClose={() => setDetailId(null)} />}
    </div>
  );
}
