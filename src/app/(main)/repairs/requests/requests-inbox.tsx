"use client";

import { useEffect, useMemo, useOptimistic, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { Search, LayoutGrid, List, History } from "lucide-react";
import { assignRequest, updateRequestStatus, bulkAssignRequests, bulkUpdateRequestStatus, deleteRequest } from "@/lib/actions/repair-requests";
import { BoardFilters } from "./board-filters";
import { RequestBoard } from "./request-board";
import { RequestList } from "./request-list";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { KanbanColumnTabs, type KanbanColumn } from "@/components/kanban/kanban-board";
import { COLUMNS, columnOf, isOpenish, triageSort, type ColumnKey, type EditableStatus, type Row, type Staff } from "./shared";
import { TicketLabelsProvider, type TicketLabels } from "./ticket-labels";
import { useUrlState } from "./use-url-state";

const VIEW_KEY = "requests:view";
const TICK_MS = 60_000;
const SEARCH_DEBOUNCE_MS = 300;

type Patch = { id: number; status?: string; assignedToEmail?: string | null };

/**
 * ตรงกับกฎ 3 กองของ KPI M2 (compute.ts) แบบประมาณ — ใช้ closedAt/dueDate ที่มีอยู่ในแถวอยู่แล้ว
 * ไม่ยิง query ซ้ำ ตัวเลขที่รายงานจริงยังคำนวณที่ compute.ts เท่านั้น อันนี้แค่ให้กรองดูตรงกันคร่าวๆ
 */
function isKpiSlaBreachThisMonth(r: Row, nowMs: number): boolean {
  const created = new Date(r.createdAt);
  const now = new Date(nowMs);
  if (created.getUTCFullYear() !== now.getUTCFullYear() || created.getUTCMonth() !== now.getUTCMonth()) return false;
  const due = new Date(r.dueDate).getTime();
  if (r.closedAt) return new Date(r.closedAt).getTime() > due;
  return nowMs > due;
}

export function RequestsInbox({ requests, staff, serverNow, labels, vendorNames, currentEmail }: {
  requests: Row[]; staff: Staff[]; serverNow: number; labels: TicketLabels; vendorNames: string[]; currentEmail: string | null;
}) {
  const router = useRouter();
  const { params, set: setUrl } = useUrlState();
  const [, startRow] = useTransition();
  // ค้างเฉพาะการ์ดที่กำลังอัปเดต — ไม่ freeze ทั้งกระดาน
  const [busyIds, setBusyIds] = useState<ReadonlySet<number>>(new Set());
  // นาฬิกาสำหรับคิด overdue ใหม่ — ตั้งต้นด้วยเวลาจาก server เพื่อให้ render แรกของ client
  // ตรงกับ HTML ที่ server ส่งมา (กัน hydration mismatch) แล้วค่อยเดินต่อเองหลัง mount
  const [nowMs, setNowMs] = useState(serverNow);
  const urlQuery = params.get("q") ?? "";
  // ช่องค้นหาต้องตอบสนองทุกคีย์ที่พิมพ์ จึงเก็บ state ในเครื่องแล้วค่อย debounce ลง URL
  const [search, setSearch] = useState(urlQuery);
  const lastPushedQuery = useRef(urlQuery);
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [unassignedOnly, setUnassignedOnly] = useState(false);
  const [kpiSlaBreachOnly, setKpiSlaBreachOnly] = useState(false);
  // ตัวกรองประเภทคำร้อง — ยังไม่มีค่าเริ่มต้นเป็นของใครคนใดคนหนึ่ง (ทุกคนเห็นทุก stream เท่ากันเสมอ
  // ตามที่ตกลงไว้ในแผน "ค่าเริ่มต้นเป็นตัวกรอง ไม่ใช่สิทธิ์") โผล่เป็นตัวเลือกก็ต่อเมื่อบอร์ดมีมากกว่า 1 stream จริง
  const [streamFilter, setStreamFilter] = useState<string | null>(null);
  // มุมมองอ่านจาก URL ก่อน (ลิงก์ที่แชร์กันชนะ) ถ้าไม่มีค่อยใช้ค่าที่จำไว้ใน localStorage
  const urlView = params.get("view");
  const [viewPref, setViewPref] = useState<"board" | "list">("board");
  const view: "board" | "list" = urlView === "board" || urlView === "list" ? urlView : viewPref;
  const [columnFilter, setColumnFilter] = useState<ColumnKey | null>(null);
  const [mobileColumn, setMobileColumn] = useState<ColumnKey>("new");
  const openDetail = (r: Row) => router.push(`/repairs/requests/${r.id}`);

  // การ์ด/แถวขยับทันทีที่กด ไม่ต้องรอ server — รับได้ทั้งใบเดียวและหลายใบพร้อมกัน
  const [rows, applyPatch] = useOptimistic(requests, (state: Row[], patch: Patch | Patch[]) => {
    const list = Array.isArray(patch) ? patch : [patch];
    const byId = new Map(list.map((p) => [p.id, p]));
    return state.map((r) => (byId.has(r.id) ? { ...r, ...byId.get(r.id)! } : r));
  });

  useEffect(() => {
    const saved = localStorage.getItem(VIEW_KEY);
    if (saved === "board" || saved === "list") setViewPref(saved);
  }, []);

  // Back/Forward หรือเปิดลิงก์ใหม่ → ดึงคำค้นจาก URL กลับเข้าช่อง (ข้ามค่าที่ตัวเองเพิ่งเขียนไป)
  useEffect(() => {
    if (urlQuery !== lastPushedQuery.current) {
      lastPushedQuery.current = urlQuery;
      setSearch(urlQuery);
    }
  }, [urlQuery]);

  // replace ไม่ใช่ push — ไม่งั้นพิมพ์ 20 ตัวอักษรจะเกิด history 20 ขั้น กด Back ออกจากหน้าไม่ได้
  useEffect(() => {
    if (search === urlQuery) return;
    const timer = setTimeout(() => {
      lastPushedQuery.current = search;
      setUrl({ q: search || null }, "replace");
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [search, urlQuery, setUrl]);

  // SLA เดินตลอดเวลา — ถ้าไม่เดินนาฬิกาเอง ธง "เกินกำหนด" จะค้างที่ค่าตอนโหลดหน้า
  // (งานด่วนสูง SLA 4 ชม. เจ้าหน้าที่เปิดบอร์ดทิ้งไว้ทั้งวันจะไม่มีวันเห็นแบดจ์แดง)
  useEffect(() => {
    const tick = () => { if (!document.hidden) setNowMs(Date.now()); };
    tick();
    const id = setInterval(tick, TICK_MS);
    document.addEventListener("visibilitychange", tick);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", tick); };
  }, []);
  // เปลี่ยนมุมมองแล้วล้าง tab/page/id ของโหมดรายการทิ้ง — มันไม่มีความหมายบนบอร์ด
  const switchView = (v: "board" | "list") => {
    setViewPref(v);
    localStorage.setItem(VIEW_KEY, v);
    setUrl({ view: v, tab: null, page: null, id: null });
  };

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
  const onStatus = (r: Row, status: EditableStatus) =>
    act({ id: r.id, status }, () => updateRequestStatus(r.id, status), "อัปเดตสถานะแล้ว");
  // ลากการ์ดหย่อนลงคอลัมน์ → เปลี่ยนสถานะ (reuse onStatus/optimistic)
  const onDropCard = (id: number, colKey: ColumnKey) => {
    const row = live.find((r) => r.id === id);
    if (!row || columnOf(row) === colKey) return; // ไม่พบ/คอลัมน์เดิม → ไม่ทำอะไร
    if (row.status === "converted") { toast.error("คำร้องที่ส่งซ่อมอยู่ ต้องจัดการจากใบซ่อม — ระบบจะปิดคำร้องให้เองเมื่อได้เครื่องคืน"); return; }
    // "ส่งซ่อมอยู่" ตั้งเองไม่ได้ ต้องเลือกอุปกรณ์เพื่อเปิดใบซ่อมก่อน
    if (colKey === "converted") { router.push(`/repairs/requests/${id}`); toast.info("เปิดใบซ่อม: เลือกอุปกรณ์ในหน้ารายละเอียด"); return; }
    onStatus(row, colKey);
  };
  const onAssign = (r: Row, email: string | null) =>
    act({ id: r.id, assignedToEmail: email }, () => assignRequest(r.id, email), email ? "มอบหมายแล้ว" : "ยกเลิกการมอบหมายแล้ว");

  // ── ลบคำร้อง ──
  // ไม่ optimistic: การลบเป็นการกระทำที่ย้อนยากกว่าเปลี่ยนสถานะ ให้เห็นผลจริงจากเซิร์ฟเวอร์ก่อน
  // ยืนยันด้วย <ConfirmDialog> ไม่ใช่ window.confirm (ดู DESIGN.md — กล่องเบราว์เซอร์ไม่เข้าธีมและปิดถาวรได้)
  const [toDelete, setToDelete] = useState<Row | null>(null);
  const [deleting, setDeleting] = useState(false);
  const confirmDelete = () => {
    const target = toDelete;
    if (!target) return;
    setDeleting(true);
    startRow(async () => {
      try {
        const res = await deleteRequest(target.id);
        if (res.success) { toast.success(`ลบคำร้อง ${target.requestNo} แล้ว`); setToDelete(null); router.refresh(); }
        else toast.error(res.error ?? "ลบไม่สำเร็จ");
      } finally { setDeleting(false); }
    });
  };

  // สั่งงานหลายใบพร้อมกัน — optimistic ทั้งชุด แล้วรายงานตามจริงว่าทำได้กี่ใบ ข้ามกี่ใบ
  const actBulk = (
    ids: number[],
    patch: Omit<Patch, "id">,
    fn: () => Promise<{ success: boolean; done: number; skipped: number; error?: string }>,
    verb: string
  ) => {
    if (ids.length === 0) return;
    setBusyIds((s) => { const n = new Set(s); ids.forEach((i) => n.add(i)); return n; });
    startRow(async () => {
      applyPatch(ids.map((id) => ({ id, ...patch })));
      try {
        const r = await fn();
        if (r.success) {
          toast.success(`${verb} ${r.done} รายการ${r.skipped > 0 ? ` · ข้าม ${r.skipped} (แก้จากหน้ารายการไม่ได้)` : ""}`);
          router.refresh();
        } else {
          toast.error(r.error ?? "ผิดพลาด");
        }
      } finally {
        setBusyIds((s) => { const n = new Set(s); ids.forEach((i) => n.delete(i)); return n; });
      }
    });
  };

  const onBulkStatus = (ids: number[], status: EditableStatus) =>
    actBulk(ids, { status }, () => bulkUpdateRequestStatus(ids, status), "อัปเดตสถานะ");
  const onBulkAssign = (ids: number[], email: string | null) =>
    actBulk(ids, { assignedToEmail: email }, () => bulkAssignRequests(ids, email), email ? "มอบหมาย" : "ยกเลิกการมอบหมาย");

  // คิด overdue ใหม่จาก dueDate ที่ส่งมาแล้ว — ไม่ต้องยิง query เพิ่ม
  const live = useMemo(
    () => rows.map((r) => {
      const od = isOpenish(r.status) && nowMs > new Date(r.dueDate).getTime();
      return od === r.overdue ? r : { ...r, overdue: od };
    }),
    [rows, nowMs]
  );

  // ผ่านช่องค้นหาอย่างเดียว — โหมดรายการใช้ชุดนี้ (มีแท็บกรองของตัวเอง)
  const baseSearched = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return live;
    return live.filter((r) =>
      [r.requestNo, r.reporterName, r.departmentName, r.location, r.description].filter(Boolean).join(" ").toLowerCase().includes(q)
    );
  }, [live, search]);

  // stream ที่ปนกันอยู่จริงในบอร์ด — โผล่เป็นตัวเลือกกรองก็ต่อเมื่อมีมากกว่า 1 ประเภท (เฟส 2: HIS/CRM)
  const streamOptions = useMemo(() => {
    const byCode = new Map<string, { code: string; name: string; count: number }>();
    for (const r of live) {
      const cur = byCode.get(r.streamCode);
      if (cur) cur.count++;
      else byCode.set(r.streamCode, { code: r.streamCode, name: r.streamName, count: 1 });
    }
    return [...byCode.values()];
  }, [live]);

  // + ตัวกรองของบอร์ด แต่ยังไม่กรองตามคอลัมน์ — ใช้คำนวณ colCounts ให้ตัวเลขบนชิปนิ่ง
  const baseFiltered = useMemo(
    () => baseSearched.filter((r) =>
      (!overdueOnly || r.overdue) &&
      (!unassignedOnly || !r.assignedToEmail) &&
      (!kpiSlaBreachOnly || isKpiSlaBreachThisMonth(r, nowMs)) &&
      (!streamFilter || r.streamCode === streamFilter)
    ),
    [baseSearched, overdueOnly, unassignedOnly, kpiSlaBreachOnly, nowMs, streamFilter]
  );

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
  const kpiSlaBreachCount = useMemo(() => live.filter((r) => isKpiSlaBreachThisMonth(r, nowMs)).length, [live, nowMs]);

  // คอลัมน์ที่ผูกกับสถานะใช้ป้ายที่ตั้งค่าได้; "repairing" เป็น pseudo-status ไม่มีใน labels → ใช้ default
  const colLabel = (c: KanbanColumn<ColumnKey>) => labels.status[c.key] ?? c.label;

  return (
    <TicketLabelsProvider value={labels}>
    <div className="space-y-3">
      {/* ---------- toolbar ---------- */}
      <div className="flex flex-col gap-2">
        {/* แถวที่ 1: ค้นหา + สลับมุมมอง — ไม่ wrap เดิม: ช่องค้นหา + ลิงก์ประวัติ (shrink-0) + ปุ่มสลับ
            บอร์ด/รายการ รวมกันกว้างกว่าจอมือถือ 320-412px แน่นอน ปุ่มสลับมุมมองท้ายแถวเลยล้นขอบขวาแล้ว
            โดน overflow-hidden ของ layout ตัดหายเงียบๆ (ผู้ใช้แจ้ง 2569-08-28 — สแกนหน้านี้ที่ 320-412px) */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 sm:flex-initial">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="ค้นหา: เลขคำร้อง / ชื่อ / แผนก / รายละเอียด…" aria-label="ค้นหาคำร้อง" className="w-full pl-8 sm:w-72" />
          </div>

          {/* หน้านี้โชว์เฉพาะคำร้องปิดแล้วในช่วง retentionDays ล่าสุด (ตั้งค่าที่ /settings/ticket-system) —
              ลิงก์นี้พาไปดูคำร้องปิดแล้วทั้งหมดแบบไม่จำกัดช่วงเวลา (/repairs/requests/history) */}
          <Link href="/repairs/requests/history" className="ml-auto flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl border border-border px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground sm:min-h-0">
            <History className="h-3.5 w-3.5" /> ประวัติคำร้องปิดแล้วทั้งหมด
          </Link>

          <div className="flex items-center gap-0.5 rounded-xl border border-border p-0.5" role="group" aria-label="รูปแบบการแสดงผล">
            {([["board", LayoutGrid, "บอร์ด"], ["list", List, "รายการ"]] as const).map(([v, Icon, label]) => (
              <button key={v} onClick={() => switchView(v)} aria-pressed={view === v}
                className={cn("flex min-h-11 items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 sm:min-h-0",
                  view === v ? "bg-primary/15 text-primary" : "text-muted-foreground hover:text-foreground")}>
                <Icon className="h-3.5 w-3.5" /> {label}
              </button>
            ))}
          </div>
        </div>

        {/* แถวที่ 2: ตัวกรองของบอร์ด (โหมดรายการมี tab ของตัวเองใน RequestList) */}
        {view === "board" && (
          <BoardFilters
            overdueOnly={overdueOnly} onOverdueOnly={setOverdueOnly}
            unassignedOnly={unassignedOnly} onUnassignedOnly={setUnassignedOnly}
            kpiSlaBreachOnly={kpiSlaBreachOnly} onKpiSlaBreachOnly={setKpiSlaBreachOnly}
            columnFilter={columnFilter} onColumnFilter={setColumnFilter}
            colCounts={colCounts} overdueCount={overdueCount} kpiSlaBreachCount={kpiSlaBreachCount}
            streamOptions={streamOptions} streamFilter={streamFilter} onStreamFilter={setStreamFilter}
          />
        )}
      </div>

      {/* ---------- แท็บคอลัมน์ (เฉพาะจอเล็ก โหมดบอร์ด) ---------- */}
      {view === "board" && (
        <KanbanColumnTabs columns={COLUMNS} value={mobileColumn} onChange={setMobileColumn} counts={colCounts} labelOf={colLabel} />
      )}

      {/* ---------- เนื้อหา ---------- */}
      {view === "board" ? (
        filtered.length === 0 ? (
          <Card className="p-8 text-center text-sm text-muted-foreground">ไม่มีรายการที่ตรงเงื่อนไข</Card>
        ) : (
          <RequestBoard rows={filtered} staff={staff} nameOf={nameOf} busyIds={busyIds}
            onOpen={openDetail} onStatus={onStatus} onAssign={onAssign} onDropCard={onDropCard} mobileColumn={mobileColumn} />
        )
      ) : (
        <RequestList rows={baseSearched} staff={staff} nameOf={nameOf} nowMs={nowMs} busyIds={busyIds}
          onOpen={openDetail} onStatus={onStatus} onAssign={onAssign}
          onBulkStatus={onBulkStatus} onBulkAssign={onBulkAssign} onDelete={setToDelete}
          streamOptions={streamOptions} streamFilter={streamFilter} onStreamFilter={setStreamFilter} />
      )}

      <ConfirmDialog
        open={toDelete !== null}
        onOpenChange={(v) => { if (!v) setToDelete(null); }}
        title={`ลบคำร้อง ${toDelete?.requestNo ?? ""}?`}
        description={
          <>
            <p>{toDelete?.description || "ไม่มีรายละเอียด"}</p>
            <p className="mt-2">
              ผู้แจ้ง {toDelete?.reporterName}
              {toDelete?.departmentName ? ` · ${toDelete.departmentName}` : ""}
            </p>
            {/* บอกผลที่ตามมาให้ครบ ไม่ใช่แค่ถามซ้ำ — ใบซ่อมที่ผูกอยู่จะถูกลบไปด้วย (ดู deleteRequest) */}
            {toDelete?.convertedTicket && (
              <p className="mt-2 font-medium text-destructive">
                มีใบซ่อม {toDelete.convertedTicket.ticketNo} ผูกอยู่ — จะถูกลบไปพร้อมกัน
              </p>
            )}
            <p className="mt-2 text-xs">คำร้องจะถูกย้ายไปถังขยะ กู้คืนได้ที่ ตั้งค่า → ถังขยะ</p>
          </>
        }
        confirmLabel="ลบคำร้อง"
        pending={deleting}
        onConfirm={confirmDelete}
      />
    </div>
    </TicketLabelsProvider>
  );
}
