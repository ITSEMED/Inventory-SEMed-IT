"use client";

import { useState, useEffect, useMemo, useRef, useTransition, useOptimistic, type CSSProperties } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import type { ProcurementStatus, RequestPriority } from "@prisma/client";
import { Plus, ExternalLink, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { DatePicker } from "@/components/ui/date-picker";
import { cn } from "@/lib/utils";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { focusFirstError } from "@/lib/focus-first-error";
import { EmployeeCombobox, type Emp } from "@/components/assets/employee-combobox";
import { type PickItem } from "@/components/procurement/stock-item-picker";
import {
  PROC_STATUS_TH, PROC_CLOSED, PROC_DROPPABLE, procColumnOf, validateItems, procFilterCounts, matchesProcFilter, outstandingSummary,
  type ProcColumnKey, type ProcViewFilter,
} from "@/lib/procurement";
import { sessionErrorToast } from "@/lib/session-error";
import { ItemRowsEditor, blankItemRow, type ProcItemDraft } from "./item-rows-editor";
import { ProcurementNxList, type ProcSort } from "@/components/procurement/procurement-nx-list";
import { ProcurementNxBoard } from "@/components/procurement/procurement-nx-board";
import "@/styles/nx-theme.css";
import "@/components/stock/nx-stock.css";
import "@/components/procurement/nx-procurement.css";
import { ProcurementTicketBody } from "@/components/procurement/procurement-ticket-body";
import { createProcurementRequest, setProcStatus, markProcurementRequestRead } from "@/lib/actions/procurement-requests";
import type { ProcRow } from "@/lib/queries/procurement-request-row";
export type { ProcItemRow, ProcRow } from "@/lib/queries/procurement-request-row";

const VIEW_KEY = "procurement:view";

type Dept = { id: number; name: string };
type SiteOpt = { id: number; code: string; name: string };
type Cat = { id: number; code: string; nameTh: string };
type StockPick = PickItem & { canConvertToAsset: boolean };

const PRIORITY_TH: Record<RequestPriority, string> = { low: "ไม่เร่ง", medium: "ปกติ", high: "เร่งด่วน" };
const PRIORITY_CLASS: Record<RequestPriority, string> = {
  low: "bg-muted text-muted-foreground",
  medium: "bg-violet/10 text-violet",
  high: "bg-destructive/10 text-destructive",
};
const STATUS_CLASS: Record<ProcurementStatus, string> = {
  requested: "bg-muted text-muted-foreground",
  verified: "bg-violet/10 text-violet",
  // approved/ordered/received ไม่มีทางตั้งได้แล้ว (สั่งซื้ออยู่นอกระบบ) — คงสีไว้ให้แถวเก่าถ้ามี
  approved: "bg-violet/10 text-violet",
  ordered: "bg-violet/10 text-violet",
  received: "bg-violet/10 text-violet",
  issued: "bg-primary/10 text-primary",
  rejected: "bg-destructive/10 text-destructive",
  cancelled: "bg-muted text-muted-foreground",
};

type DialogState =
  | null
  | { type: "create" }
  | { type: "ticket"; row: ProcRow };

export function ProcurementInbox({
  requests, departments, sites, categories, stockPick, vendorNames = [], unreadIds = [], allClosed = false,
}: {
  requests: ProcRow[];
  departments: Dept[];
  sites: SiteOpt[];
  categories: Cat[];
  stockPick: StockPick[];
  vendorNames?: string[];
  /** คำขอที่ผู้ใช้ปัจจุบันยังไม่เคยเปิดดู — ใบไหนใหม่แล้วยังไม่ได้คลิกเข้าไปดู จะมีจุดเด่นที่แถว */
  unreadIds?: number[];
  /** กำลังแสดงใบที่ปิดแล้วทั้งหมด (?closed=all) ไม่ใช่แค่ 30 วันล่าสุด */
  allClosed?: boolean;
}) {
  const router = useRouter();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const [dialog, setDialog] = useState<DialogState>(null);
  // ลบออกจากเซ็ต "ยังไม่อ่าน" ทันทีที่เปิดดู (optimistic) — ไม่ต้องรอ router.refresh() ถึงจะหายจุด
  const [unread, setUnread] = useState<ReadonlySet<number>>(() => new Set(unreadIds));
  const [pending, startTransition] = useTransition();
  const [, startRow] = useTransition();
  const [view, setView] = useState<"board" | "list">("list");
  const [busyIds, setBusyIds] = useState<ReadonlySet<number>>(new Set());
  const [optimisticRows, applyPatch] = useOptimistic(requests, (state: ProcRow[], patch: { id: number; status: ProcurementStatus }) =>
    state.map((r) => (r.id === patch.id ? { ...r, ...patch } : r))
  );

  const [search, setSearch] = useState("");
  // ตัวกรองเดียวใช้ร่วมกันทั้งการ์ดสรุป แท็บในโหมดรายการ และบอร์ด — สลับโหมดแล้วตัวกรองไม่หาย
  // และตัวเลขทุกที่มาจาก procFilterCounts ชุดเดียว (เดิมหัวหน้านับตามสถานะใบ แท็บนับตามคอลัมน์ ไม่ตรงกัน)
  const [filter, setFilter] = useState<ProcViewFilter>("all");
  const q = search.toLowerCase().trim();
  const searchedRows = useMemo(() => optimisticRows.filter((r) =>
    !q || [r.requestNo, r.reporterName, r.departmentName, ...r.items.map((i) => i.itemDescription)].some((s) => (s ?? "").toLowerCase().includes(q))
  ), [optimisticRows, q]);
  const counts = useMemo(() => procFilterCounts(searchedRows), [searchedRows]);
  const [prio, setPrio] = useState<"all" | RequestPriority>("all");
  const [sort, setSort] = useState<ProcSort>("needed");
  const [refreshing, setRefreshing] = useState(false);
  const rows = useMemo(
    () => searchedRows.filter((r) => matchesProcFilter(r, filter) && (prio === "all" || r.priority === prio)),
    [searchedRows, filter, prio],
  );
  // ของค้างจ่ายรวม (ชิ้น) และส่วนที่ไม่ได้รอของเข้า — ใช้ outstandingSummary ชุดเดียวกับป้ายในแถว
  const pendingQty = useMemo(() => searchedRows.filter((r) => !PROC_CLOSED.includes(r.status)).reduce((acc, r) => {
    const o = outstandingSummary(r.items);
    return { qty: acc.qty + o.qty, ready: acc.ready + o.ready };
  }, { qty: 0, ready: 0 }), [searchedRows]);
  const onHandById = useMemo(() => new Map(stockPick.map((s) => [s.id, s.onHand ?? 0])), [stockPick]);
  const openCount = searchedRows.filter((r) => !PROC_CLOSED.includes(r.status)).length;
  function refresh() {
    setRefreshing(true);
    router.refresh();
    setTimeout(() => setRefreshing(false), 600);
  }

  useEffect(() => {
    const saved = localStorage.getItem(VIEW_KEY);
    if (saved === "board" || saved === "list") setView(saved);
  }, []);
  const switchView = (v: "board" | "list") => { setView(v); localStorage.setItem(VIEW_KEY, v); };

  // create form — หลายรายการ
  const [cEmp, setCEmp] = useState<Emp | null>(null);
  const [cDept, setCDept] = useState("");
  const [cNeededBy, setCNeededBy] = useState("");
  const [cReason, setCReason] = useState("");
  const [cPriority, setCPriority] = useState<RequestPriority>("medium");
  const [cItems, setCItems] = useState<ProcItemDraft[]>([blankItemRow()]);
  const [cErr, setCErr] = useState<{ emp?: string; dept?: string; items?: string }>({});
  const cSummaryRef = useRef<HTMLDivElement>(null);

  function reset() {
    setCEmp(null); setCDept(""); setCNeededBy(""); setCReason(""); setCPriority("medium"); setCItems([blankItemRow()]); setCErr({});
  }

  const isDirtyCreate = dialog?.type === "create" && (
    cEmp !== null || cDept !== "" || cNeededBy !== "" || cReason !== "" || cPriority !== "medium" ||
    JSON.stringify(cItems) !== JSON.stringify([blankItemRow()])
  );
  const guardCloseCreate = useUnsavedChangesGuard(isDirtyCreate, confirm);
  const setCreateOpen = (v: boolean) => setDialog(v ? { type: "create" } : null);

  // ตรวจ inline ก่อนส่ง — โชว์ error ใต้ช่องที่ผิด แทน toast แดงอย่างเดียว
  function submitCreate(e: React.FormEvent) {
    e.preventDefault();
    const err: { emp?: string; dept?: string; items?: string } = {};
    if (!cEmp?.fullName?.trim()) err.emp = "กรุณาเลือกชื่อผู้ขอ";
    if (!cDept) err.dept = "กรุณาเลือกแผนก";
    const itemErr = validateItems(cItems.map((r) => ({ itemDescription: r.pick.itemDescription, quantity: Number(r.quantity) || 0 })));
    if (itemErr) err.items = itemErr;
    setCErr(err);
    if (Object.keys(err).length > 0) { focusFirstError(err, { summaryRef: cSummaryRef }); return; }
    run(() => createProcurementRequest({
      reporterName: cEmp!.fullName,
      requesterEmployeeId: cEmp!.id,
      departmentId: cDept ? Number(cDept) : null,
      neededByDate: cNeededBy || null,
      reason: cReason || null, priority: cPriority,
      items: cItems.map((it) => ({
        itemDescription: it.pick.itemDescription,
        stockItemId: it.pick.stockItemId,
        quantity: Number(it.quantity) || 1,
        categoryId: it.categoryId ? Number(it.categoryId) : null,
        requestKind: it.requestKind,
        oldAssetId: it.requestKind !== "new" ? (it.oldAsset?.id ?? null) : null,
      })),
    }), "สร้างคำขอเรียบร้อย");
  }

  function open(state: DialogState) {
    if (!state || state.type !== "ticket") reset();
    setDialog(state);
    if (state?.type === "ticket" && unread.has(state.row.id)) {
      setUnread((s) => { const n = new Set(s); n.delete(state.row.id); return n; });
      markProcurementRequestRead(state.row.id).catch(() => {}); // ไม่บล็อก UI ถ้า mark read พลาด — แค่จุดจะไม่หายรอบหน้า
    }
  }

  // NB: ต้อง try/catch — ถ้า server action reject (เช่น action-id ไม่ตรงหลัง deploy/รีสตาร์ท,
  // เน็ตหลุด) จะเด้ง error boundary โชว์ "ref: <digest>" แทน toast ที่อ่านรู้เรื่อง
  function run(fn: () => Promise<{ success: boolean; error?: string }>, msg: string) {
    startTransition(async () => {
      try {
        const res = await fn();
        if (res.success) { toast.success(msg); setDialog(null); reset(); }
        else toast.error(res.error ?? "เกิดข้อผิดพลาด");
      } catch {
        sessionErrorToast();
      }
    });
  }

  const trow = dialog?.type === "ticket" ? dialog.row : null;

  const onDropCard = (id: number, col: ProcColumnKey) => {
    const row = rows.find((r) => r.id === id);
    if (!row) return;
    if (procColumnOf(row.status, row.items) === col) return;
    if (PROC_CLOSED.includes(row.status)) return;
    // คอลัมน์ที่ไม่ใช่ "สถานะใบ" (จ่ายแล้ว/รอของเข้า/ไม่อนุมัติ) เกิดจากการตัดสินรายรายการเท่านั้น
    // ลากเข้าไปจึงเปิดใบให้ตัดสินแทน ไม่เปลี่ยนสถานะเงียบ ๆ
    if (!PROC_DROPPABLE.includes(col)) {
      open({ type: "ticket", row });
      toast.info(
        col === "issued" ? "เปิดใบเพื่อจ่ายรายการ"
        : col === "awaiting" ? "เปิดใบเพื่อตั้งรายการเป็น \"รอของเข้า\""
        : "เปิดใบเพื่อไม่อนุมัติ/ยกเลิก (ต้องระบุเหตุผล)",
      );
      return;
    }
    setBusyIds((s) => new Set(s).add(id));
    startRow(async () => {
      applyPatch({ id, status: col as "requested" | "verified" });
      try {
        const res = await setProcStatus(id, col as "requested" | "verified");
        if (res.success) { toast.success("อัปเดตสถานะแล้ว"); router.refresh(); }
        else toast.error(res.error ?? "เกิดข้อผิดพลาด");
      } catch {
        // เดิมไม่มี catch — server action พัง (deploy ใหม่/เน็ตหลุด) เด้งหน้า error ทั้งหน้าแทน toast
        sessionErrorToast();
      } finally {
        setBusyIds((s) => { const n = new Set(s); n.delete(id); return n; });
      }
    });
  };

  const cell = (key: ProcViewFilter, label: string, color: string, value: number, sub: string, hot = false) => (
    <button type="button" aria-pressed={filter === key} className={hot ? "hot" : undefined} style={{ "--c": color } as CSSProperties}
      onClick={() => setFilter(filter === key ? "all" : key)}
      aria-label={`${label} ${value} ใบ — ${filter === key ? "กดเพื่อล้างตัวกรอง" : "กดเพื่อกรอง"}`}>
      <span className="l">{label}</span><span className="v">{value.toLocaleString()}<small>ใบ</small></span><span className="s">{sub}</span>
    </button>
  );

  return (
    <div className="nxsk nxpq">
      <div className="nxsk-page nx-enter">
        <header className="nxsk-head">
          <div>
            <h1>คำขอเบิกอุปกรณ์</h1>
            <p>{searchedRows.length === optimisticRows.length ? `${optimisticRows.length} คำขอ` : `พบ ${searchedRows.length} จาก ${optimisticRows.length} คำขอ`} · IT ตัดสินทีละรายการ: จ่าย / ไม่อนุมัติ / รอของเข้า</p>
          </div>
          <div className="nxsk-acts">
            <a className="nxsk-btn" href="/procurement-request" target="_blank" rel="noopener noreferrer"><ExternalLink aria-hidden="true" />เปิดฟอร์มพนักงาน</a>
            <button type="button" className="nxsk-btn solid" onClick={() => open({ type: "create" })}><Plus aria-hidden="true" />สร้างคำขอ (IT คีย์เอง)</button>
          </div>
        </header>

        {/* แถบคิว — ตัวเลขทุกช่องมาจาก procFilterCounts ชุดเดียวกับบอร์ด กดช่องที่เลือกอยู่ซ้ำ = ล้างตัวกรอง */}
        <div className="nx-card nxpq-strip nx-still" role="group" aria-label="กรองคำขอตามคิว">
          {cell("all", "ทั้งหมด", "var(--nx-soft)", counts.all, `ยังไม่ปิด ${openCount} ใบ`)}
          {cell("requested", "รอพิจารณา", "var(--nx-info)", counts.requested, "ยังไม่ได้ตัดสิน จ่าย / ไม่อนุมัติ")}
          {cell("verified", "ตรวจของชำรุด", "var(--nx-warn)", counts.verified, "กำลังตรวจของเก่าก่อนจ่าย")}
          {cell("awaiting", "รอของเข้า", "var(--nxr-violet, #b9a2ff)", counts.awaiting, "ของหมด รอรับเข้าคลัง")}
          {cell("pending", "ค้างจ่าย", "var(--nx-ok)", counts.pending, `${pendingQty.qty.toLocaleString()} ชิ้น · พร้อมจ่าย ${pendingQty.ready.toLocaleString()}`)}
          {cell("overdue", "เลยวันที่ต้องการ", "var(--nx-crit)", counts.overdue, counts.overdue > 0 ? "ยังไม่ปิด ต้องรีบตาม" : "ไม่มีใบที่เลยกำหนด", counts.overdue > 0)}
        </div>

        <div className="nxpq-tools">
          <div className="grow">
            <input type="search" className="nxsk-in" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="ค้นหา เลขที่ ผู้ขอ แผนก อุปกรณ์" aria-label="ค้นหาคำขอ" />
          </div>
          <button type="button" className="nxpq-chip" aria-pressed={filter === "issued"} onClick={() => setFilter(filter === "issued" ? "all" : "issued")}>จ่ายแล้ว <b>{counts.issued}</b></button>
          <button type="button" className="nxpq-chip" aria-pressed={filter === "rejected"} onClick={() => setFilter(filter === "rejected" ? "all" : "rejected")}>ไม่อนุมัติ / ยกเลิก <b>{counts.rejected}</b></button>
          <div className="nx-seg" role="group" aria-label="ความเร่งด่วน">
            {(["all", "high", "medium", "low"] as const).map((p) => (
              <button key={p} type="button" aria-pressed={prio === p} onClick={() => setPrio(p)}>{p === "all" ? "ทุกความเร่ง" : PRIORITY_TH[p]}</button>
            ))}
          </div>
          {view === "list" && (
            <select className="nxpq-sel" aria-label="เรียงตาม" value={sort} onChange={(e) => setSort(e.target.value as ProcSort)}>
              <option value="needed">เรียง: วันที่ต้องการ (งานค้างก่อน)</option>
              <option value="recent">เรียง: ล่าสุด</option>
              <option value="who">เรียง: ผู้ขอ ก→ฮ</option>
              <option value="left">เรียง: ค้างมากสุดก่อน</option>
            </select>
          )}
          <button type="button" className="nxsk-btn" onClick={refresh} disabled={refreshing} title="โหลดรายการคำขอใหม่"><RefreshCw className={refreshing ? "nxpq-spin" : undefined} aria-hidden="true" />รีเฟรช</button>
          <div className="nx-seg" role="group" aria-label="รูปแบบการแสดงผล">
            <button type="button" aria-pressed={view === "list"} onClick={() => switchView("list")}>รายการ</button>
            <button type="button" aria-pressed={view === "board"} onClick={() => switchView("board")}>บอร์ด</button>
          </div>
        </div>

        {view === "board" ? (
          <ProcurementNxBoard rows={rows} busyIds={busyIds} onDropCard={onDropCard} />
        ) : (
          <ProcurementNxList rows={rows} allRows={searchedRows} sort={sort} onHandById={onHandById} unreadIds={unread}
            hasFilter={filter !== "all" || prio !== "all" || q !== ""} onOpen={(row) => open({ type: "ticket", row })} />
        )}

        {/* ใบที่ปิดเกิน 30 วันไม่โหลดมาโดยปริยาย (หน้าเบา) — ลิงก์นี้คือทางเดียวที่หาใบเก่าเจอจากหน้านี้ */}
        <p className="nxpq-foot">
          {allClosed ? (
            <>กำลังแสดงคำขอที่ปิดแล้วทั้งหมด · <Link href="/procurement">แสดงเฉพาะ 30 วันล่าสุด</Link></>
          ) : (
            <>คำขอที่ปิดแล้วแสดงเฉพาะ 30 วันล่าสุด · <Link href="/procurement?closed=all">แสดงทั้งหมด</Link></>
          )}
        </p>
      </div>

      {/* ── สร้างคำร้อง (IT คีย์เอง) — หลายรายการ ── */}
      <Dialog open={dialog?.type === "create"} onOpenChange={(o) => { if (!pending) guardCloseCreate(o, setCreateOpen); }}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>สร้างคำขอเบิกอุปกรณ์</DialogTitle>
            <DialogDescription>IT คีย์คำขอแทนพนักงาน — ขอหลายอย่างในใบเดียวได้</DialogDescription>
          </DialogHeader>
          <form onSubmit={submitCreate} className="contents">
          <div className="grid max-h-[70dvh] gap-3 overflow-y-auto pr-1">
            <FormErrorSummary ref={cSummaryRef} errors={cErr} />
            <div className="grid grid-cols-2 gap-3">
              <Field label="ชื่อผู้ขอ" required error={cErr.emp} id="f-emp">
                <EmployeeCombobox value={cEmp} onChange={(e) => { setCEmp(e); if (cErr.emp) setCErr((p) => ({ ...p, emp: undefined })); if (e?.department) { const d = departments.find((x) => x.name === e.department); if (d) setCDept(String(d.id)); } }} allowCustom={false} />
              </Field>
              <Field label="แผนก" error={cErr.dept}>
                <Select value={cDept} onChange={(e) => { setCDept(e.target.value); if (cErr.dept) setCErr((p) => ({ ...p, dept: undefined })); }}>
                  <option value="">— เลือกแผนก —</option>
                  {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </Select>
              </Field>
            </div>
            <div id="f-items">
              <ItemRowsEditor value={cItems} onChange={(v) => { setCItems(v); if (cErr.items) setCErr((p) => ({ ...p, items: undefined })); }} stockItems={stockPick}
                categories={categories.map((c) => ({ id: c.id, label: `${c.code} · ${c.nameTh}` }))} showCategory showOnHand maxRows={20} employeeId={cEmp?.id ?? null} />
              {cErr.items && <p role="alert" className="mt-1 text-xs text-destructive">{cErr.items}</p>}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="ความเร่งด่วน">
                <Select value={cPriority} onChange={(e) => setCPriority(e.target.value as RequestPriority)}>
                  <option value="low">ไม่เร่ง</option>
                  <option value="medium">ปกติ</option>
                  <option value="high">เร่งด่วน</option>
                </Select>
              </Field>
              <Field label="ต้องการภายใน"><DatePicker value={cNeededBy} onChange={setCNeededBy} placeholder="วันที่" /></Field>
            </div>
            <Field label="เหตุผล / รายละเอียด"><Textarea value={cReason} onChange={(e) => setCReason(e.target.value)} placeholder="เช่น ตัวเดิมเสีย" /></Field>
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => guardCloseCreate(false, setCreateOpen)} disabled={pending}>ยกเลิก</Button>
            <Button type="submit" variant="primary" loading={pending}>
              บันทึกคำขอ
            </Button>
          </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ── ใบคำขอ (ticket) — รายละเอียด + สถานะ + รายการ ── */}
      <Dialog open={dialog?.type === "ticket"} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent className="sm:max-w-2xl">
          {trow && (
            <>
              <DialogHeader>
                <DialogTitle className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-base">{trow.requestNo}</span>
                  <span className={cn("rounded-md px-1.5 py-0.5 text-2xs font-medium", STATUS_CLASS[trow.status])}>{PROC_STATUS_TH[trow.status]}</span>
                  <span className={cn("rounded-md px-1.5 py-0.5 text-2xs font-medium", PRIORITY_CLASS[trow.priority])}>{PRIORITY_TH[trow.priority]}</span>
                  <Link href={`/procurement/${trow.requestNo}`} className="ml-auto inline-flex items-center gap-1 text-2xs font-normal text-muted-foreground hover:text-primary">
                    <ExternalLink className="h-3 w-3" aria-hidden="true" /> เปิดเต็มหน้า
                  </Link>
                </DialogTitle>
                <DialogDescription>ผู้ขอ: {trow.reporterName} · {trow.items.length} รายการ</DialogDescription>
              </DialogHeader>

              <ProcurementTicketBody
                row={trow} departments={departments} sites={sites} categories={categories} stockPick={stockPick} vendorNames={vendorNames}
                onClose={() => setDialog(null)}
              />
            </>
          )}
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </div>
  );
}
