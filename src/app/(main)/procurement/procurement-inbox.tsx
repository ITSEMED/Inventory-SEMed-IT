"use client";

import { useState, useEffect, useMemo, useTransition, useOptimistic } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { ProcurementStatus, RequestPriority } from "@prisma/client";
import { Plus, ThumbsDown, Trash2, Ban, ExternalLink, ChevronRight, LayoutGrid, List, Link2, Check, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { DatePicker } from "@/components/ui/date-picker";
import { cn } from "@/lib/utils";
import { EmployeeCombobox, type Emp } from "@/components/assets/employee-combobox";
import { type PickItem } from "@/components/procurement/stock-item-picker";
import { PROC_STATUS_TH, PROC_CLOSED, PROC_INTERIM, procColumnOf, issuedProgress, validateItems, type ProcColumnKey, type ItemStatus } from "@/lib/procurement";
import { sessionErrorToast } from "@/lib/session-error";
import { formatTrackToken } from "@/lib/track-token";
import { ProcurementBoard } from "./procurement-board";
import { ItemRowsEditor, blankItemRow, type ProcItemDraft } from "./item-rows-editor";
import { RequestItemsPanel, type PanelItem } from "./request-items-panel";
import { IssueItemDialog, type IssueItem } from "./issue-item-dialog";
import {
  createProcurementRequest, rejectRequest, setProcStatus, cancelRequest, deleteRequest,
  cancelRequestItem, markItemAwaitingStock, reopenProcRequest,
} from "@/lib/actions/procurement-requests";

const VIEW_KEY = "procurement:view";

type Dept = { id: number; name: string };
type SiteOpt = { id: number; code: string; name: string };
type Cat = { id: number; code: string; nameTh: string };
type StockPick = PickItem & { canConvertToAsset: boolean };

export type ProcItemRow = {
  id: number; lineNo: number; itemDescription: string; quantity: number;
  stockItemId: number | null; categoryId: number | null; categoryCode: string | null; categoryLabel: string | null;
  status: ItemStatus; issueMode: string | null;
  createdAssetLabel: string | null; oldAssetLabel: string | null;
};

export type ProcRow = {
  id: number;
  requestNo: string;
  trackToken: string | null;
  source: string;
  reporterName: string;
  reporterPhone: string | null;
  requesterEmployeeId: number | null;
  departmentId: number | null;
  departmentName: string | null;
  neededByDate: string | null;
  reason: string | null;
  priority: RequestPriority;
  status: ProcurementStatus;
  poNumber: string | null;
  vendorName: string | null;
  verifiedByEmail: string | null;
  verifyNote: string | null;
  approvedByEmail: string | null;
  approveNote: string | null;
  resolutionNote: string | null;
  createdAt: string;
  closedAt: string | null;
  items: ProcItemRow[];
};

const PRIORITY_TH: Record<RequestPriority, string> = { low: "ไม่เร่ง", medium: "ปกติ", high: "เร่งด่วน" };
const fmtDate = (iso: string | null) => (iso ? iso.slice(0, 10) : "—");
const PRIORITY_CLASS: Record<RequestPriority, string> = {
  low: "bg-muted text-muted-foreground",
  medium: "bg-sky-500/10 text-sky-600 dark:text-sky-400",
  high: "bg-red-500/10 text-red-600 dark:text-red-400",
};
const STATUS_CLASS: Record<ProcurementStatus, string> = {
  requested: "bg-slate-500/10 text-slate-600 dark:text-slate-300",
  verified: "bg-sky-500/10 text-sky-600 dark:text-sky-400",
  approved: "bg-violet-500/10 text-violet-600 dark:text-violet-400",
  ordered: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
  received: "bg-cyan-500/10 text-cyan-600 dark:text-cyan-400",
  issued: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  rejected: "bg-red-500/10 text-red-600 dark:text-red-400",
  cancelled: "bg-muted text-muted-foreground",
};

type DialogState =
  | null
  | { type: "create" }
  | { type: "ticket"; row: ProcRow };

export function ProcurementInbox({
  requests, departments, sites, categories, stockPick, vendorNames = [],
}: {
  requests: ProcRow[];
  departments: Dept[];
  sites: SiteOpt[];
  categories: Cat[];
  stockPick: StockPick[];
  vendorNames?: string[];
}) {
  const router = useRouter();
  const [dialog, setDialog] = useState<DialogState>(null);
  const [pending, startTransition] = useTransition();
  const [, startRow] = useTransition();
  const [view, setView] = useState<"board" | "list">("list");
  const [busyIds, setBusyIds] = useState<ReadonlySet<number>>(new Set());
  const [optimisticRows, applyPatch] = useOptimistic(requests, (state: ProcRow[], patch: { id: number; status: ProcurementStatus }) =>
    state.map((r) => (r.id === patch.id ? { ...r, ...patch } : r))
  );

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<ProcurementStatus | "all">("all");
  const statusCounts = useMemo(() => {
    const m: Partial<Record<ProcurementStatus, number>> = {};
    for (const r of optimisticRows) m[r.status] = (m[r.status] ?? 0) + 1;
    return m;
  }, [optimisticRows]);
  const q = search.toLowerCase().trim();
  const rows = useMemo(() => optimisticRows.filter((r) => {
    if (statusFilter !== "all" && r.status !== statusFilter) return false;
    if (q && ![r.requestNo, r.reporterName, r.departmentName, ...r.items.map((i) => i.itemDescription)].some((s) => (s ?? "").toLowerCase().includes(q))) return false;
    return true;
  }), [optimisticRows, statusFilter, q]);

  useEffect(() => {
    const saved = localStorage.getItem(VIEW_KEY);
    if (saved === "board" || saved === "list") setView(saved);
  }, []);
  const switchView = (v: "board" | "list") => { setView(v); localStorage.setItem(VIEW_KEY, v); };

  const [rejectReason, setRejectReason] = useState("");
  const [rejecting, setRejecting] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  // จ่ายรายการ (dialog ซ้อน)
  const [issuing, setIssuing] = useState<IssueItem | null>(null);
  // create form — หลายรายการ
  const [cEmp, setCEmp] = useState<Emp | null>(null);
  const [cDept, setCDept] = useState("");
  const [cNeededBy, setCNeededBy] = useState("");
  const [cReason, setCReason] = useState("");
  const [cPriority, setCPriority] = useState<RequestPriority>("medium");
  const [cItems, setCItems] = useState<ProcItemDraft[]>([blankItemRow()]);
  const [cErr, setCErr] = useState<{ dept?: string; items?: string }>({});

  function reset() {
    setRejectReason(""); setRejecting(false);
    setCEmp(null); setCDept(""); setCNeededBy(""); setCReason(""); setCPriority("medium"); setCItems([blankItemRow()]); setCErr({});
  }

  // ตรวจ inline ก่อนส่ง — โชว์ error ใต้ช่องที่ผิด แทน toast แดงอย่างเดียว
  function submitCreate() {
    const err: { dept?: string; items?: string } = {};
    if (!cDept) err.dept = "กรุณาเลือกแผนก";
    const itemErr = validateItems(cItems.map((r) => ({ itemDescription: r.pick.itemDescription, quantity: Number(r.quantity) || 0 })));
    if (itemErr) err.items = itemErr;
    setCErr(err);
    if (err.dept || err.items) return;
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
  }

  async function copyProcTrackLink(token: string) {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/track-request/${token}`);
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 1500);
    } catch { /* ignore */ }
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

  // ยืนยันก่อนทำงานที่ย้อนกลับยาก (กันกดพลาด) — ใช้แพทเทิร์นเดียวกับที่อื่นในระบบ
  function confirmRun(message: string, fn: () => Promise<{ success: boolean; error?: string }>, msg: string, refreshOnly = false) {
    if (typeof window !== "undefined" && !window.confirm(message)) return;
    (refreshOnly ? runItem : run)(fn, msg);
  }

  // สั่งงานระดับรายการ (ตัดออก / รอของเข้า) — refresh แล้วอัปเดตใบในมือ
  function runItem(fn: () => Promise<{ success: boolean; error?: string }>, msg: string) {
    startTransition(async () => {
      try {
        const res = await fn();
        if (res.success) { toast.success(msg); router.refresh(); }
        else toast.error(res.error ?? "เกิดข้อผิดพลาด");
      } catch {
        sessionErrorToast();
      }
    });
  }

  const trow = dialog?.type === "ticket" ? dialog.row : null;
  const trowClosed = trow ? PROC_CLOSED.includes(trow.status) : false;

  const onDropCard = (id: number, col: ProcColumnKey) => {
    const row = rows.find((r) => r.id === id);
    if (!row) return;
    if (procColumnOf(row.status) === col) return;
    if (PROC_CLOSED.includes(row.status)) return;
    if (col === "issued") {
      open({ type: "ticket", row });
      toast.info("เปิดใบเพื่อจ่ายรายการ");
      return;
    }
    if (col === "rejected") {
      // ตีกลับ/ยกเลิกต้องมีเหตุผล — เปิดใบให้กรอก ไม่เปลี่ยนสถานะเงียบ ๆ
      open({ type: "ticket", row });
      toast.info("เปิดใบเพื่อตีกลับ/ยกเลิก (ระบุเหตุผล)");
      return;
    }
    setBusyIds((s) => new Set(s).add(id));
    startRow(async () => {
      applyPatch({ id, status: col });
      try {
        const res = await setProcStatus(id, col as "requested" | "verified" | "ordered");
        if (res.success) { toast.success("อัปเดตสถานะแล้ว"); router.refresh(); }
        else toast.error(res.error ?? "เกิดข้อผิดพลาด");
      } finally {
        setBusyIds((s) => { const n = new Set(s); n.delete(id); return n; });
      }
    });
  };

  const stockById = useMemo(() => new Map(stockPick.map((s) => [s.id, s])), [stockPick]);
  const panelItems: PanelItem[] = trow ? trow.items.map((i) => ({ id: i.id, lineNo: i.lineNo, itemDescription: i.itemDescription, quantity: i.quantity, status: i.status, createdAssetLabel: i.createdAssetLabel })) : [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          {rows.length === optimisticRows.length ? `${rows.length} คำขอ` : `${rows.length} / ${optimisticRows.length} คำขอ`}
        </p>
        <div className="flex items-center gap-2">
          <a href="/procurement-request" target="_blank" rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-sm font-medium text-foreground transition-colors hover:bg-foreground/[0.04]">
            <ExternalLink className="h-4 w-4" /> เปิดฟอร์มพนักงาน
          </a>
          <Button variant="primary" size="sm" className="gap-1.5" onClick={() => open({ type: "create" })}>
            <Plus className="h-4 w-4" /> สร้างคำขอ (IT คีย์เอง)
          </Button>
          <div className="flex items-center gap-0.5 rounded-xl border border-border p-0.5" role="group" aria-label="รูปแบบการแสดงผล">
            {([["board", LayoutGrid, "บอร์ด"], ["list", List, "รายการ"]] as const).map(([v, Icon, label]) => (
              <button key={v} onClick={() => switchView(v)} aria-pressed={view === v}
                className={cn("flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
                  view === v ? "bg-primary/15 text-primary" : "text-muted-foreground hover:text-foreground")}>
                <Icon className="h-3.5 w-3.5" /> {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="ค้นหา เลขที่/ผู้ขอ/แผนก/อุปกรณ์…"
          className="h-8 w-56 rounded-lg border border-border bg-card/60 px-2.5 text-xs focus:border-primary/40 focus:outline-none focus:ring-2 focus:ring-primary/15" />
        <button onClick={() => setStatusFilter("all")} className={cn("rounded-full px-2.5 py-1 text-xs", statusFilter === "all" ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground")}>ทั้งหมด ({optimisticRows.length})</button>
        {(Object.keys(statusCounts) as ProcurementStatus[]).map((s) => (
          <button key={s} onClick={() => setStatusFilter((cur) => (cur === s ? "all" : s))}
            className={cn("rounded-full px-2.5 py-1 text-xs", statusFilter === s ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground")}>
            {PROC_STATUS_TH[s]} ({statusCounts[s]})
          </button>
        ))}
      </div>

      {view === "board" ? (
        <ProcurementBoard rows={rows} busyIds={busyIds} onDropCard={onDropCard} onOpen={(row) => open({ type: "ticket", row })} />
      ) : (
      <div className="overflow-x-auto rounded-xl border border-border">
        <table className="w-full min-w-[820px] text-sm">
          <thead>
            <tr className="border-b border-border bg-muted/30 text-left text-xs text-muted-foreground">
              <th className="px-3 py-2.5 font-medium">เลขที่ / สถานะ</th>
              <th className="px-3 py-2.5 font-medium">ผู้ขอ / แผนก</th>
              <th className="px-3 py-2.5 font-medium">อุปกรณ์</th>
              <th className="px-3 py-2.5 font-medium">ยื่นเมื่อ / ต้องการ</th>
              <th className="px-3 py-2.5 font-medium">เร่งด่วน</th>
              <th className="w-8 px-2 py-2.5" />
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr><td colSpan={6} className="px-3 py-10 text-center text-muted-foreground">ยังไม่มีคำขอ</td></tr>
            )}
            {rows.map((r) => {
              const prog = issuedProgress(r.items);
              const first = r.items[0];
              return (
              <tr key={r.id} onClick={() => open({ type: "ticket", row: r })}
                className="cursor-pointer border-b border-border align-top transition-colors last:border-0 hover:bg-foreground/[0.03]">
                <td className="px-3 py-3">
                  <div className="font-mono text-xs font-semibold text-foreground">{r.requestNo}</div>
                  <span className={cn("mt-1 inline-block rounded-md px-1.5 py-0.5 text-2xs font-medium", STATUS_CLASS[r.status])}>{PROC_STATUS_TH[r.status]}</span>
                  <div className="mt-1 text-2xs text-muted-foreground">{r.source === "public" ? "🌐 ฟอร์มออนไลน์" : "⌨️ IT คีย์"}</div>
                </td>
                <td className="px-3 py-3">
                  <div className="text-foreground">{r.reporterName}</div>
                  <div className="text-xs text-muted-foreground">{r.departmentName ?? "—"}</div>
                  {r.reporterPhone && <div className="text-2xs text-muted-foreground">{r.reporterPhone}</div>}
                </td>
                <td className="px-3 py-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-foreground">{first?.itemDescription ?? "—"} <span className="text-muted-foreground">× {first?.quantity ?? 0}</span></span>
                    {r.items.length > 1 && <span className="text-2xs text-muted-foreground">+{r.items.length - 1}</span>}
                    {prog.total > 1 && <span className="text-2xs tabular-nums text-emerald-600 dark:text-emerald-400">จ่ายแล้ว {prog.done}/{prog.total}</span>}
                  </div>
                  {["ordered", "received"].includes(r.status) && (r.poNumber || r.vendorName) && (
                    <div className="text-2xs text-muted-foreground">PO: {r.poNumber ?? "-"}{r.vendorName ? ` · ${r.vendorName}` : ""}</div>
                  )}
                </td>
                <td className="px-3 py-3 text-xs text-muted-foreground">
                  <div>{fmtDate(r.createdAt)}</div>
                  {r.neededByDate && <div className="text-amber-600 dark:text-amber-400">ต้องการ {fmtDate(r.neededByDate)}</div>}
                </td>
                <td className="px-3 py-3">
                  <span className={cn("inline-block rounded-md px-1.5 py-0.5 text-2xs font-medium", PRIORITY_CLASS[r.priority])}>{PRIORITY_TH[r.priority]}</span>
                </td>
                <td className="px-2 py-3 text-muted-foreground"><ChevronRight className="h-4 w-4" /></td>
              </tr>
            );})}
          </tbody>
        </table>
      </div>
      )}

      {/* ── สร้างคำร้อง (IT คีย์เอง) — หลายรายการ ── */}
      <Dialog open={dialog?.type === "create"} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>สร้างคำขอเบิกอุปกรณ์</DialogTitle>
            <DialogDescription>IT คีย์คำขอแทนพนักงาน — ขอหลายอย่างในใบเดียวได้</DialogDescription>
          </DialogHeader>
          <div className="grid max-h-[70vh] gap-3 overflow-y-auto pr-1">
            <div className="grid grid-cols-2 gap-3">
              <Field label="ชื่อผู้ขอ *">
                <EmployeeCombobox value={cEmp} onChange={(e) => { setCEmp(e); if (e?.department) { const d = departments.find((x) => x.name === e.department); if (d) setCDept(String(d.id)); } }} allowCustom={false} />
              </Field>
              <Field label="แผนก" error={cErr.dept}>
                <Select value={cDept} onChange={(e) => { setCDept(e.target.value); if (cErr.dept) setCErr((p) => ({ ...p, dept: undefined })); }}>
                  <option value="">— เลือกแผนก —</option>
                  {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </Select>
              </Field>
            </div>
            <div>
              <ItemRowsEditor value={cItems} onChange={(v) => { setCItems(v); if (cErr.items) setCErr((p) => ({ ...p, items: undefined })); }} stockItems={stockPick}
                categories={categories.map((c) => ({ id: c.id, label: `${c.code} · ${c.nameTh}` }))} showCategory showOnHand maxRows={20} />
              {cErr.items && <p className="mt-1 text-xs text-destructive">{cErr.items}</p>}
            </div>
            <div className="grid grid-cols-2 gap-3">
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
            <Button variant="ghost" onClick={() => setDialog(null)} disabled={pending}>ยกเลิก</Button>
            {/* คงปุ่มไว้เสมอ (disable แค่ตอนไม่มีชื่อผู้ขอ) — ให้กดแล้วเห็น error inline ของ แผนก/รายการ */}
            <Button variant="primary" loading={pending} disabled={!cEmp?.fullName?.trim()} onClick={submitCreate}>
              บันทึกคำขอ
            </Button>
          </DialogFooter>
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
                </DialogTitle>
                <DialogDescription>ผู้ขอ: {trow.reporterName} · {trow.items.length} รายการ</DialogDescription>
              </DialogHeader>

              <div className="grid max-h-[68vh] gap-4 overflow-y-auto pr-1">
                <div>
                  <p className="mb-1.5 text-2xs font-medium uppercase tracking-wide text-muted-foreground">ข้อมูลคำขอ</p>
                  <div className="grid grid-cols-2 gap-x-6 gap-y-3 rounded-lg border border-border bg-muted/20 p-3 text-xs md:grid-cols-3">
                    <Detail label="ผู้ขอ / แผนก" value={`${trow.reporterName}${trow.departmentName ? ` · ${trow.departmentName}` : ""}`} />
                    <Detail label="ต้องการภายใน" value={fmtDate(trow.neededByDate)} />
                    <Detail label="ยื่นเมื่อ" value={fmtDate(trow.createdAt)} />
                    <Detail label="ที่มา" value={trow.source === "public" ? "ฟอร์มออนไลน์ (พนักงาน)" : "IT คีย์เอง"} />
                    {trow.trackToken ? (
                      <div className="space-y-0.5">
                        <span className="block text-2xs text-muted-foreground">รหัสติดตาม</span>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs text-foreground">{formatTrackToken(trow.trackToken)}</span>
                          <Button variant="outline" size="sm" className="h-7 gap-1" onClick={() => copyProcTrackLink(trow.trackToken!)}>
                            {linkCopied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Link2 className="h-3.5 w-3.5" />}
                            {linkCopied ? "คัดลอกแล้ว" : "คัดลอกลิงก์ติดตาม"}
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <Detail label="รหัสติดตาม" value="—" mono />
                    )}
                    {trow.reason && <Detail label="เหตุผล/รายละเอียด" value={trow.reason} span />}
                  </div>
                </div>

                {!trowClosed && (
                  <Field label="อัปเดตสถานะ (ระหว่างดำเนินการ)">
                    <Select value={["requested", "verified", "ordered"].includes(trow.status) ? trow.status : "requested"}
                      onChange={(e) => run(() => setProcStatus(trow.id, e.target.value as "requested" | "verified" | "ordered"), "อัปเดตสถานะแล้ว")}>
                      {PROC_INTERIM.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
                    </Select>
                  </Field>
                )}

                {/* รายการในใบ + จ่าย/รอ/ตัดรายชิ้น */}
                <div>
                  <p className="mb-1.5 text-2xs font-medium uppercase tracking-wide text-muted-foreground">รายการ ({trow.items.length})</p>
                  <RequestItemsPanel items={panelItems} requestClosed={trowClosed}
                    onIssue={(it) => {
                      const full = trow.items.find((x) => x.id === it.id);
                      if (full) setIssuing({ id: full.id, lineNo: full.lineNo, itemDescription: full.itemDescription, quantity: full.quantity, stockItemId: full.stockItemId, categoryId: full.categoryId, categoryCode: full.categoryCode });
                    }}
                    onAwaitStock={(it) => runItem(() => markItemAwaitingStock(it.id), "ตั้งเป็นรอของเข้าแล้ว")}
                    onCancelItem={(it) => confirmRun(`ตัดรายการ #${it.lineNo} (${it.itemDescription}) ออกจากคำขอ?`, () => cancelRequestItem(it.id), "ตัดรายการออกแล้ว", true)} />
                </div>
              </div>

              <DialogFooter className="flex-wrap gap-2">
                {!trowClosed && !rejecting && (
                  <Button variant="outline" size="sm" className="gap-1 border-destructive/40 text-destructive hover:bg-destructive/10" onClick={() => setRejecting(true)}><ThumbsDown className="h-3.5 w-3.5" /> ตีกลับ</Button>
                )}
                {!trowClosed && rejecting && (
                  <div className="flex flex-1 items-center gap-2">
                    <Input value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} placeholder="เหตุผลที่ตีกลับ" className="flex-1" />
                    <Button variant="primary" size="sm" loading={pending} disabled={!rejectReason.trim()}
                      onClick={() => run(() => rejectRequest(trow.id, rejectReason), "ตีกลับคำขอแล้ว")}>ยืนยันตีกลับ</Button>
                    <Button variant="ghost" size="sm" onClick={() => { setRejecting(false); setRejectReason(""); }}>ยกเลิก</Button>
                  </div>
                )}
                {!trowClosed && !rejecting && (
                  <Button variant="ghost" size="sm" className="gap-1" onClick={() => confirmRun(`ยกเลิกคำขอ ${trow.requestNo}? รายการที่ยังไม่จ่ายจะถูกปิดทั้งหมด`, () => cancelRequest(trow.id), "ยกเลิกคำขอแล้ว")}><Ban className="h-3.5 w-3.5" /> ยกเลิกคำขอ</Button>
                )}
                {trowClosed && (trow.status === "rejected" || trow.status === "cancelled") && (
                  <Button variant="outline" size="sm" className="gap-1" onClick={() => confirmRun(`เปิดเคส ${trow.requestNo} ใหม่? สถานะจะกลับไป "รอดำเนินการ"`, () => reopenProcRequest(trow.id), "เปิดเคสใหม่แล้ว")}><RotateCcw className="h-3.5 w-3.5" /> เปิดเคสใหม่</Button>
                )}
                {trowClosed && (
                  <Button variant="ghost" size="sm" className="gap-1 text-destructive" onClick={() => confirmRun(`ลบคำขอ ${trow.requestNo}? (ย้ายไปถังขยะ กู้คืนได้)`, () => deleteRequest(trow.id), "ลบคำขอแล้ว")}><Trash2 className="h-3.5 w-3.5" /> ลบ</Button>
                )}
                {!rejecting && <Button variant="ghost" size="sm" onClick={() => setDialog(null)}>ปิด</Button>}
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* ── จ่ายรายการ (dialog ซ้อน) ── */}
      {issuing && (
        <IssueItemDialog item={issuing}
          stock={issuing.stockItemId != null ? (() => { const s = stockById.get(issuing.stockItemId!); return s ? { canConvertToAsset: s.canConvertToAsset, onHand: s.onHand ?? 0 } : null; })() : null}
          departments={departments} sites={sites} categories={categories.map((c) => ({ code: c.code, nameTh: c.nameTh }))} vendorNames={vendorNames}
          onClose={() => setIssuing(null)}
          onDone={() => { setIssuing(null); router.refresh(); }} />
      )}
    </div>
  );
}

function Detail({ label, value, mono, amber, span }: { label: string; value: string; mono?: boolean; amber?: boolean; span?: boolean }) {
  return (
    <div className={cn("space-y-0.5", span && "col-span-2 md:col-span-3")}>
      <span className="block text-2xs text-muted-foreground">{label}</span>
      <span className={cn("block break-words text-sm text-foreground", mono && "font-mono text-xs", amber && "text-amber-600 dark:text-amber-400")}>{value}</span>
    </div>
  );
}
