"use client";

import { useState, useEffect, useMemo, useRef, useTransition, useOptimistic, type CSSProperties } from "react";
import { useRouter } from "next/navigation";
import Link from "@/components/ui/link";
import { toast } from "sonner";
import type { ProcurementStatus, RequestPriority } from "@prisma/client";
import { Plus, ExternalLink, RefreshCw, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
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
  PROC_STATUS_TH, PROC_CLOSED, PROC_DROPPABLE, procColumnOf, validateItems, procFilterCounts, matchesProcFilter, procFilterTab, outstandingSummary,
  type ProcColumnKey, type ProcViewFilter,
} from "@/lib/procurement";
import { sessionErrorToast } from "@/lib/session-error";
import { ItemRowsEditor, blankItemRow, type ProcItemDraft } from "./item-rows-editor";
import { ProcurementNxList, type ProcSort } from "@/components/procurement/procurement-nx-list";
import { ProcurementNxBoard } from "@/components/procurement/procurement-nx-board";
import "@/styles/nx-theme.css";
import "@/components/stock/nx-stock.css";
import "@/components/procurement/nx-procurement.css";
import "@/components/procurement/nx-procurement-detail.css";
import { ProcurementTicketNx } from "@/components/procurement/procurement-ticket-nx";
import { NX_DIALOG } from "@/components/design/design-actions";
import { createProcurementRequest, setProcStatus, markProcurementRequestRead } from "@/lib/actions/procurement-requests";
import type { ProcRow } from "@/lib/queries/procurement-request-row";
export type { ProcItemRow, ProcRow } from "@/lib/queries/procurement-request-row";

const VIEW_KEY = "procurement:view";

type Dept = { id: number; name: string };
type SiteOpt = { id: number; code: string; name: string };
type Cat = { id: number; code: string; nameTh: string };
type StockPick = PickItem & { canConvertToAsset: boolean };

const PRIORITY_TH: Record<RequestPriority, string> = { low: "ไม่เร่ง", medium: "ปกติ", high: "เร่งด่วน" };
type DialogState =
  | null
  | { type: "create" }
  /** เก็บแค่ id — ตัวใบอ่านจากรายการล่าสุดทุกครั้ง จ่ายหรือตัดสินรายบรรทัดแล้วตัวเลขในหน้าต่างจึงอัปเดตตาม */
  | { type: "ticket"; id: number };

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
  // เปิดหน้ามาอยู่แท็บ "ต้องทำ" — ใบที่ปิดแล้วไม่ปนกับงานค้าง (แบบ B ที่ผู้ใช้เลือก 2569-11-06)
  const [filter, setFilter] = useState<ProcViewFilter>("open");
  const tab = procFilterTab(filter);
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
  // บอร์ดแยกคอลัมน์ตามสถานะเองอยู่แล้ว — แท็บ ต้องทำ/ปิดแล้ว ไม่ตัดคอลัมน์ทิ้ง กรองเฉพาะขั้น/ทางลัดที่เลือก
  const boardRows = useMemo(
    () => (filter === "open" || filter === "closed" ? searchedRows.filter((r) => prio === "all" || r.priority === prio) : rows),
    [filter, searchedRows, prio, rows],
  );
  const onHandById = useMemo(() => new Map(stockPick.map((s) => [s.id, s.onHand ?? 0])), [stockPick]);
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
    // เทียบเนื้อหาของแถว ไม่เทียบ key — blankItemRow() ออก key ใหม่ทุกครั้ง เดิมเทียบทั้งก้อนจึงถือว่าแก้ค้างเสมอ กดยกเลิกเฉย ๆ ก็ถูกถาม "ทิ้งการแก้ไข?"
    cItems.length !== 1 || cItems.some((r) => r.pick.itemDescription !== "" || r.pick.stockItemId != null || r.quantity !== "1" || r.requestKind !== "new" || r.categoryId !== "" || r.oldAsset != null)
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
    if (state?.type === "ticket" && unread.has(state.id)) {
      setUnread((s) => { const n = new Set(s); n.delete(state.id); return n; });
      markProcurementRequestRead(state.id).catch(() => {}); // ไม่บล็อก UI ถ้า mark read พลาด — แค่จุดจะไม่หายรอบหน้า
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

  const ticketId = dialog?.type === "ticket" ? dialog.id : null;
  // สรุปของหน้าต่างสร้างคำขอ — นับเฉพาะแถวที่ระบุอุปกรณ์แล้ว
  const cFilled = cItems.filter((r) => r.pick.itemDescription.trim() !== "");
  const cQty = cFilled.reduce((n, r) => n + (Number(r.quantity) || 0), 0);
  const cLinked = cFilled.filter((r) => r.pick.stockItemId != null);
  const cOut = cLinked.filter((r) => (onHandById.get(r.pick.stockItemId!) ?? 0) <= 0).length;

  const trow = ticketId != null ? optimisticRows.find((r) => r.id === ticketId) ?? null : null;

  const onDropCard = (id: number, col: ProcColumnKey) => {
    const row = rows.find((r) => r.id === id);
    if (!row) return;
    if (procColumnOf(row.status, row.items) === col) return;
    if (PROC_CLOSED.includes(row.status)) return;
    // คอลัมน์ที่ไม่ใช่ "สถานะใบ" (จ่ายแล้ว/รอของเข้า/ไม่อนุมัติ) เกิดจากการตัดสินรายรายการเท่านั้น
    // ลากเข้าไปจึงเปิดใบให้ตัดสินแทน ไม่เปลี่ยนสถานะเงียบ ๆ
    if (!PROC_DROPPABLE.includes(col)) {
      open({ type: "ticket", id: row.id });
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

  // กดขั้นที่เลือกอยู่ซ้ำ = กลับไปทั้งแท็บ (ไม่หลุดไปแท็บอื่น)
  const tabBase: ProcViewFilter = tab === "closed" ? "closed" : tab === "all" ? "all" : "open";
  const step = (key: ProcViewFilter, label: string, color: string, value: number, sub: string, hot = false) => (
    <button type="button" aria-pressed={filter === key} className={cn("st", hot && "hot")} style={{ "--c": color } as CSSProperties}
      onClick={() => setFilter(filter === key ? tabBase : key)}
      aria-label={`${label} ${value} ใบ — ${filter === key ? "กดเพื่อดูทั้งแท็บ" : "กดเพื่อกรอง"}`}>
      <span className="l">{label}</span><span className="v">{value.toLocaleString()}<small>ใบ</small></span><span className="s">{sub}</span>
    </button>
  );
  const tabBtn = (key: "open" | "closed" | "all", label: string, value: number, sub?: string) => (
    <button type="button" className="t" aria-pressed={tab === key} onClick={() => setFilter(key)}>
      <span>{label}</span><b>{value.toLocaleString()}</b>{sub && <small>{sub}</small>}
    </button>
  );
  const arrow = <span className="ar" aria-hidden="true"><ChevronRight /></span>;
  const FILTER_TH: Partial<Record<ProcViewFilter, string>> = {
    requested: "รอพิจารณา", verified: "ตรวจของชำรุด", awaiting: "รอของเข้า", pending: "ต้องจ่ายของ",
    overdue: "เลยวันที่ต้องการ", issued: "จ่ายแล้ว", rejected: "ไม่อนุมัติ / ยกเลิก",
  };
  const extra = [FILTER_TH[filter], prio !== "all" && PRIORITY_TH[prio], q && `ค้นหา “${search.trim()}”`].filter(Boolean) as string[];
  const clearExtra = () => { setFilter(tabBase); setPrio("all"); setSearch(""); };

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

        {/* แบบ B "แท็บงาน + เส้นทางขั้นตอน" (docs/mockups/procurement-queue-nx-b.src.html) — ตัวเลขทุกช่องมาจาก procFilterCounts ชุดเดียวกับบอร์ด */}
        <div className="nxpq-tabs" role="group" aria-label="กลุ่มคำขอ">
          {tabBtn("open", "ต้องทำ", counts.open)}
          {tabBtn("closed", "ปิดแล้ว", counts.closed, allClosed ? "ทั้งหมด" : "30 วันล่าสุด")}
          {tabBtn("all", "ทั้งหมด", counts.all)}
        </div>
        <div className="nx-card nxpq-lane nx-still">
          {tab === "open" && (<>
            <div className="flow" role="group" aria-label="ขั้นตอนของใบที่ยังไม่ปิด">
              <p className="cap">ขั้นตอน — กดเพื่อดูเฉพาะขั้น</p>
              <div className="row">
                {step("requested", "1 · รอพิจารณา", "var(--nx-info)", counts.requested, "ยังไม่ได้ตัดสิน")}{arrow}
                {step("verified", "2 · ตรวจของชำรุด", "var(--nx-warn)", counts.verified, "ตรวจของเก่าก่อนจ่าย")}{arrow}
                {step("awaiting", "3 · รอของเข้า", "var(--nxr-violet, #b9a2ff)", counts.awaiting, "ของหมด รอรับเข้าคลัง")}
              </div>
            </div>
            <div className="att" role="group" aria-label="ต้องรีบดู">
              <p className="cap">ต้องรีบดู</p>
              <div className="row">
                {step("pending", "ต้องจ่ายของ", "var(--nx-ok)", counts.pending, `${pendingQty.qty.toLocaleString()} ชิ้น · พร้อมจ่าย ${pendingQty.ready.toLocaleString()}`)}
                {step("overdue", "เลยวันที่ต้องการ", "var(--nx-crit)", counts.overdue, counts.overdue > 0 ? "ยังไม่ปิด ต้องรีบตาม" : "ไม่มีใบที่เลยกำหนด", counts.overdue > 0)}
              </div>
            </div>
          </>)}
          {tab === "closed" && (<>
            <div className="flow" role="group" aria-label="ผลของใบที่ปิดแล้ว">
              <p className="cap">ผลลัพธ์</p>
              <div className="row">
                {step("issued", "จ่ายแล้ว", "var(--nx-ok)", counts.issued, "ส่งมอบครบ")}
                {step("rejected", "ไม่อนุมัติ / ยกเลิก", "var(--nx-muted)", counts.rejected, "ไม่มีการจ่าย")}
              </div>
            </div>
            <div className="att">
              <p className="cap">หมายเหตุ</p>
              <p className="tx">{allClosed
                ? <>แสดงใบที่ปิดแล้วทั้งหมด · <Link href="/procurement">แสดงเฉพาะ 30 วันล่าสุด</Link></>
                : <>แสดงใบที่ปิดใน 30 วันล่าสุด · <Link href="/procurement?closed=all">ดูทั้งหมด</Link></>}</p>
            </div>
          </>)}
          {tab === "all" && (
            <div className="flow">
              <p className="cap">ภาพรวม</p>
              <p className="tx">ยังไม่ปิด <b>{counts.open.toLocaleString()}</b> ใบ · ปิดแล้ว <b>{counts.closed.toLocaleString()}</b> ใบ — ใบที่ปิดแล้วเรียงไว้ท้ายตาราง</p>
            </div>
          )}
        </div>

        <div className="nxpq-tools">
          <div className="grow">
            <input type="search" className="nxsk-in" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="ค้นหา เลขที่ ผู้ขอ แผนก อุปกรณ์" aria-label="ค้นหาคำขอ" />
          </div>
          <div className="nx-seg" role="group" aria-label="ความเร่งด่วน">
            {(["all", "high", "medium", "low"] as const).map((p) => (
              <button key={p} type="button" aria-pressed={prio === p} onClick={() => setPrio(p)}>{p === "all" ? "ทุกความเร่ง" : PRIORITY_TH[p]}</button>
            ))}
          </div>
          {view === "list" && (
            <Select className="nxpq-sel" aria-label="เรียงตาม" value={sort} onChange={(e) => setSort(e.target.value as ProcSort)}>
              <option value="needed">เรียง: วันที่ต้องการ (งานค้างก่อน)</option>
              <option value="recent">เรียง: ล่าสุด</option>
              <option value="who">เรียง: ผู้ขอ ก→ฮ</option>
              <option value="left">เรียง: ค้างมากสุดก่อน</option>
            </Select>
          )}
          <button type="button" className="nxsk-btn" onClick={refresh} disabled={refreshing} title="โหลดรายการคำขอใหม่"><RefreshCw className={refreshing ? "nxpq-spin" : undefined} aria-hidden="true" />รีเฟรช</button>
          <div className="nx-seg" role="group" aria-label="รูปแบบการแสดงผล">
            <button type="button" aria-pressed={view === "list"} onClick={() => switchView("list")}>รายการ</button>
            <button type="button" aria-pressed={view === "board"} onClick={() => switchView("board")}>บอร์ด</button>
          </div>
        </div>

        {/* บอกว่ากรองอะไรเพิ่มจากแท็บอยู่ — กันเห็นรายการว่างแล้วไม่รู้ว่าเพราะอะไร */}
        {extra.length > 0 && (
          <div className="nxpq-bar" role="status" aria-atomic="true">
            <p className="nxpq-now"><span>กรองเพิ่ม</span> {extra.map((t, i) => <span key={t}>{i > 0 && " + "}<b>{t}</b></span>)} · <b>{(view === "board" ? boardRows : rows).length.toLocaleString()}</b> ใบ</p>
            <button type="button" className="nxpq-chip clear" onClick={clearExtra}>ล้างตัวกรอง</button>
          </div>
        )}

        {view === "board" ? (
          <ProcurementNxBoard rows={boardRows} busyIds={busyIds} onDropCard={onDropCard} />
        ) : (
          <ProcurementNxList rows={rows} allRows={searchedRows} sort={sort} onHandById={onHandById} unreadIds={unread}
            hasFilter={filter !== "all" || prio !== "all" || q !== ""}
            title={tab === "closed" ? "ใบที่ปิดแล้ว" : tab === "all" ? "คำขอทั้งหมด" : "ใบที่ต้องทำ"}
            emptyText={extra.length > 0 ? { title: "ไม่มีคำขอที่ตรงตัวกรอง", hint: "กด “ล้างตัวกรอง” เพื่อดูทั้งแท็บ" }
              : tab === "open" ? { title: "ไม่มีงานค้าง", hint: "คำขอทุกใบปิดแล้ว — ดูได้ที่แท็บ “ปิดแล้ว”" }
              : tab === "closed" ? { title: "ยังไม่มีใบที่ปิด", hint: allClosed ? "ยังไม่เคยมีใบที่ปิดแล้ว" : "ใน 30 วันล่าสุด — กด “ดูทั้งหมด” ในกล่องหมายเหตุเพื่อดูใบเก่า" }
              : undefined}
            onOpen={(row) => open({ type: "ticket", id: row.id })} />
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
        <DialogContent className={cn(NX_DIALOG, "nxpw nxqd max-w-[900px]")}>
          <DialogHeader>
            <DialogTitle>สร้างคำขอเบิกอุปกรณ์</DialogTitle>
            <DialogDescription>IT คีย์คำขอแทนพนักงาน — ขอหลายอย่างในใบเดียวได้</DialogDescription>
          </DialogHeader>
          <form onSubmit={submitCreate} className="contents">
            <FormErrorSummary ref={cSummaryRef} errors={cErr} />
            <section className="nxpw-sec"><div className="nxpw-g2">
              <Field label="ชื่อผู้ขอ" required error={cErr.emp} id="f-emp">
                <EmployeeCombobox value={cEmp} onChange={(e) => { setCEmp(e); if (cErr.emp) setCErr((p) => ({ ...p, emp: undefined })); if (e?.department) { const d = departments.find((x) => x.name === e.department); if (d) setCDept(String(d.id)); } }} allowCustom={false} />
              </Field>
              <Field label="แผนก" required error={cErr.dept}>
                <Select value={cDept} onChange={(e) => { setCDept(e.target.value); if (cErr.dept) setCErr((p) => ({ ...p, dept: undefined })); }}>
                  <option value="">— เลือกแผนก —</option>
                  {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </Select>
              </Field>
            </div></section>
            <section className="nxpw-sec" id="f-items">
              <div className="nxpw-sh"><h3>ของที่ขอ</h3><span><b>{cFilled.length}</b> รายการ · <b>{cQty.toLocaleString()}</b> ชิ้น</span></div>
              <ItemRowsEditor value={cItems} onChange={(v) => { setCItems(v); if (cErr.items) setCErr((p) => ({ ...p, items: undefined })); }} stockItems={stockPick}
                categories={categories.map((c) => ({ id: c.id, label: `${c.code} · ${c.nameTh}` }))} showCategory showOnHand maxRows={20} employeeId={cEmp?.id ?? null} />
              {cErr.items && <p role="alert" className="nxqd-err">{cErr.items}</p>}
            </section>
            <section className="nxpw-sec">
              <div className="nxpw-g2">
                <Field label="ความเร่งด่วน">
                  <div className="nxqd-seg" role="group" aria-label="ความเร่งด่วน">
                    {(["low", "medium", "high"] as const).map((p) => <button key={p} type="button" aria-pressed={cPriority === p} onClick={() => setCPriority(p)}>{PRIORITY_TH[p]}</button>)}
                  </div>
                </Field>
                <Field label="ต้องการภายใน"><DatePicker value={cNeededBy} onChange={setCNeededBy} placeholder="วันที่" /></Field>
              </div>
              <Field label="เหตุผล / รายละเอียด"><Textarea value={cReason} onChange={(e) => setCReason(e.target.value)} placeholder="เช่น ตัวเดิมเสีย" /></Field>
            </section>
            <div className="nxpw-foot">
              <div className="nxpw-out">
                <span><b>{cFilled.length}</b> รายการ · <b>{cQty.toLocaleString()}</b> ชิ้น</span>
                {cFilled.length > 0 && <span>ผูกคลัง <b>{cLinked.length}</b> · พิมพ์ชื่อเอง <b>{cFilled.length - cLinked.length}</b></span>}
                {cOut > 0 && <span className="no">ของหมด {cOut} รายการ</span>}
              </div>
              <div className="nxpw-acts">
                <Button type="button" variant="outline" onClick={() => guardCloseCreate(false, setCreateOpen)} disabled={pending}>ยกเลิก</Button>
                <Button type="submit" variant="primary" loading={pending}>บันทึกคำขอ</Button>
              </div>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* ── ใบคำขอ (ticket) — รายละเอียด + สถานะ + รายการ ── */}
      {/* ใบเดียวกับหน้าเต็ม /procurement/[requestNo] (ProcurementTicketNx โหมดหน้าต่าง) — กล่อง .nasx ให้ตัวแปรสีของธีมกับเนื้อหาที่ถูกวาดนอกหน้า */}
      <Dialog open={trow !== null} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent className={cn(NX_DIALOG, "nxpd-dlgbox sm:max-w-[980px]")}>
          {trow && (
            <>
              <DialogHeader className="sr-only">
                <DialogTitle>คำขอเบิก {trow.requestNo}</DialogTitle>
                <DialogDescription>ผู้ขอ {trow.reporterName} · {trow.items.length} รายการ · {PROC_STATUS_TH[trow.status]}</DialogDescription>
              </DialogHeader>
              <div className="nasx nxpd-dlg">
                <ProcurementTicketNx key={trow.id} variant="dialog" row={trow} departments={departments} sites={sites} categories={categories}
                  stockPick={stockPick} vendorNames={vendorNames} onClose={() => setDialog(null)} />
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </div>
  );
}
