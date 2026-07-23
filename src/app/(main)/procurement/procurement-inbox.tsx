"use client";

import { useState, useEffect, useMemo, useTransition, useOptimistic } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { ProcurementStatus, RequestPriority } from "@prisma/client";
import { Plus, ThumbsDown, Trash2, Ban, ExternalLink, ChevronRight, LayoutGrid, List, Link2, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { DatePicker } from "@/components/ui/date-picker";
import { cn } from "@/lib/utils";
import { EmployeeCombobox, type Emp } from "@/components/assets/employee-combobox";
import { StockItemPicker, type PickItem, type PickValue } from "@/components/procurement/stock-item-picker";
import { IssueAssetExtras, emptyIssueExtras, buildIssuePayload, type IssueExtrasValue, type IssueMode } from "@/components/procurement/issue-asset-extras";
import { OldAssetPicker, type OldAssetHit } from "@/components/procurement/old-asset-picker";
import { searchEmployees } from "@/lib/actions/lookups";
import { PROC_STATUS_TH, PROC_CLOSED, PROC_INTERIM, IT_APPROVERS, procColumnOf, type ProcColumnKey } from "@/lib/procurement";
import { formatTrackToken } from "@/lib/track-token";
import { ProcurementBoard } from "./procurement-board";
import {
  createProcurementRequest, rejectRequest, setProcStatus,
  issueFromRequest, cancelRequest, deleteRequest,
} from "@/lib/actions/procurement-requests";

const VIEW_KEY = "procurement:view";

type Dept = { id: number; name: string };
type SiteOpt = { id: number; code: string; name: string };
type StockOpt = { id: number; name: string; onHand: number; unit: string };
type ItemKind = "new" | "replace_broken" | "replace_lost";
const KIND_TH: Record<ItemKind, string> = { new: "เบิกใหม่", replace_broken: "ทดแทนของเสีย", replace_lost: "ทดแทนของหาย" };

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
  itemDescription: string;
  quantity: number;
  categoryId: number | null;
  categoryLabel: string | null;
  stockItemId: number | null;
  requestKind: string;
  neededByDate: string | null;
  reason: string | null;
  priority: RequestPriority;
  status: ProcurementStatus;
  poNumber: string | null;
  vendorName: string | null;
  oldAssetId: number | null;
  oldAssetLabel: string | null;
  createdStockItemId: number | null;
  createdAssetId: number | null;
  verifiedByEmail: string | null;
  verifyNote: string | null;
  approvedByEmail: string | null;
  approveNote: string | null;
  resolutionNote: string | null;
  createdAt: string;
  closedAt: string | null;
  issuedAssetTag: string | null;
  issuedAssetSN: string | null;
  issuedAssetWarranty: string | null;
  issuedAssetWarrantyAdvice: string | null;
  issuedAssetVendor: string | null;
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
  requests, departments, sites, stockItems, stockPick, vendorNames = [],
}: {
  requests: ProcRow[];
  departments: Dept[];
  sites: SiteOpt[];
  stockItems: StockOpt[];
  stockPick: PickItem[];
  vendorNames?: string[];
}) {
  const router = useRouter();
  const [dialog, setDialog] = useState<DialogState>(null);
  const [pending, startTransition] = useTransition();
  const [, startRow] = useTransition();
  const [view, setView] = useState<"board" | "list">("list");
  // ค้างเฉพาะการ์ดที่กำลังอัปเดต (drag บนบอร์ด) — ไม่ freeze ทั้งบอร์ด
  const [busyIds, setBusyIds] = useState<ReadonlySet<number>>(new Set());
  // การ์ดย้ายคอลัมน์ทันทีที่ลาก ไม่ต้องรอ server round-trip
  const [optimisticRows, applyPatch] = useOptimistic(requests, (state: ProcRow[], patch: { id: number; status: ProcurementStatus }) =>
    state.map((r) => (r.id === patch.id ? { ...r, ...patch } : r))
  );

  // ค้นหา/กรองสถานะบน toolbar — ใช้ทั้ง list และ board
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
    if (q && ![r.requestNo, r.reporterName, r.departmentName, r.itemDescription].some((s) => (s ?? "").toLowerCase().includes(q))) return false;
    return true;
  }), [optimisticRows, statusFilter, q]);

  useEffect(() => {
    const saved = localStorage.getItem(VIEW_KEY);
    if (saved === "board" || saved === "list") setView(saved);
  }, []);
  const switchView = (v: "board" | "list") => { setView(v); localStorage.setItem(VIEW_KEY, v); };

  // --- ticket/issue form fields ---
  const [note, setNote] = useState("");
  const [emp, setEmp] = useState<Emp | null>(null);
  const [siteId, setSiteId] = useState("");
  const [rejectReason, setRejectReason] = useState("");
  const [rejecting, setRejecting] = useState(false);
  // issue: เลือกรายการคลังที่จะจ่าย + จำนวนรับเข้าก่อน (ถ้าหมด) + ผู้อนุมัติ (IT)
  const [issueStockId, setIssueStockId] = useState("");
  const [receiveQty, setReceiveQty] = useState("");
  const [approver, setApprover] = useState("");
  const [linkCopied, setLinkCopied] = useState(false);
  // create form
  const [cEmp, setCEmp] = useState<Emp | null>(null);
  const [cDept, setCDept] = useState("");
  const [cItem, setCItem] = useState<PickValue>({ stockItemId: null, itemDescription: "" });
  const [cKind, setCKind] = useState<ItemKind>("new");
  const [cNeededBy, setCNeededBy] = useState("");
  const [cQty, setCQty] = useState("1");
  const [cReason, setCReason] = useState("");
  const [cPriority, setCPriority] = useState<RequestPriority>("medium");
  const [cOldAsset, setCOldAsset] = useState<OldAssetHit | null>(null); // อุปกรณ์เดิม (กรณีทดแทนของเสีย)
  // issue form — ฟิลด์ร่วม (ร้าน + ประกัน + SN/เลขประกัน + โหมด 3 ทาง + ของเก่า)
  const [extras, setExtras] = useState<IssueExtrasValue>(emptyIssueExtras());

  function reset() {
    setNote(""); setEmp(null); setSiteId(""); setRejectReason(""); setRejecting(false);
    setIssueStockId(""); setReceiveQty(""); setApprover("");
    setCEmp(null); setCDept(""); setCItem({ stockItemId: null, itemDescription: "" }); setCKind("new"); setCNeededBy(""); setCQty("1"); setCReason(""); setCPriority("medium"); setCOldAsset(null);
    setExtras(emptyIssueExtras());
  }

  function open(state: DialogState) {
    reset();
    // ticket: prefill โหมด (เฉพาะเสีย/ใหม่ — ตัด lost) + รายการคลังที่ผู้ขอเลือกไว้
    if (state && state.type === "ticket") {
      const mode: IssueMode = state.row.requestKind === "replace_broken" ? "broken" : "new";
      setExtras(emptyIssueExtras(mode));
      setIssueStockId(state.row.stockItemId ? String(state.row.stockItemId) : "");
    }
    setDialog(state);
  }

  // legacy: คำขอที่ไม่มี requesterEmployeeId → ลอง resolve ชื่อผู้ขอเป็นพนักงานให้ IT (prefill ผู้เบิก)
  useEffect(() => {
    if (dialog?.type !== "ticket" || dialog.row.requesterEmployeeId || !dialog.row.reporterName) return;
    let active = true;
    searchEmployees(dialog.row.reporterName).then((rs) => {
      if (!active) return;
      const hit = rs.find((r) => r.fullName === dialog.row.reporterName) ?? (rs.length === 1 ? rs[0] : null);
      if (hit) setEmp({ id: hit.id, fullName: hit.fullName, department: hit.department });
    });
    return () => { active = false; };
  }, [dialog]);

  // ลิงก์ติดตามสำหรับส่งให้ผู้แจ้งทางไลน์เวลาทำรหัสหาย
  async function copyProcTrackLink(token: string) {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/track-request/${token}`);
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 1500);
    } catch { /* ignore */ }
  }

  function run(fn: () => Promise<{ success: boolean; error?: string; createdAssetId?: string }>, msg: string) {
    startTransition(async () => {
      const res = await fn();
      if (res.success) {
        toast.success(res.createdAssetId ? `${msg} — Asset ID: ${res.createdAssetId}` : msg);
        setDialog(null); reset();
      } else {
        toast.error(res.error ?? "เกิดข้อผิดพลาด");
      }
    });
  }

  const issueStockSel = stockItems.find((s) => String(s.id) === issueStockId);
  const issueOutOfStock = !!issueStockSel && issueStockSel.onHand <= 0;
  const trow = dialog?.type === "ticket" ? dialog.row : null;
  const trowClosed = trow ? PROC_CLOSED.includes(trow.status) : false;

  // ลากการ์ดบนบอร์ดหย่อนลงคอลัมน์ → เปลี่ยนสถานะ optimistic ทันที
  const onDropCard = (id: number, col: ProcColumnKey) => {
    const row = rows.find((r) => r.id === id);
    if (!row) return;
    if (procColumnOf(row.status) === col) return; // คอลัมน์เดิม → ไม่ทำอะไร
    if (PROC_CLOSED.includes(row.status)) return; // ปิดงานแล้ว ย้ายต่อไม่ได้
    if (col === "issued") {
      // จ่ายอุปกรณ์ต้องกรอกฟอร์ม (เลือกของ/ผู้อนุมัติ) เปิดใบรายละเอียดแทนการเปลี่ยนสถานะตรงๆ
      open({ type: "ticket", row });
      toast.info("เปิดใบเพื่อกรอกการจ่าย");
      return;
    }
    setBusyIds((s) => new Set(s).add(id));
    startRow(async () => {
      applyPatch({ id, status: col });
      try {
        const res = await setProcStatus(id, col);
        if (res.success) { toast.success("อัปเดตสถานะแล้ว"); router.refresh(); }
        else toast.error(res.error ?? "เกิดข้อผิดพลาด");
      } finally {
        setBusyIds((s) => { const n = new Set(s); n.delete(id); return n; });
      }
    });
  };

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
            {rows.map((r) => (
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
                  <div className="text-foreground">{r.itemDescription} <span className="text-muted-foreground">× {r.quantity}</span></div>
                  {r.requestKind !== "new" && <span className="text-2xs text-amber-600 dark:text-amber-400">{KIND_TH[r.requestKind as ItemKind] ?? r.requestKind}</span>}
                  {r.categoryLabel && <div className="text-2xs text-muted-foreground">{r.categoryLabel}</div>}
                  {r.reason && <div className="text-2xs text-muted-foreground truncate max-w-[220px]">เหตุผล: {r.reason}</div>}
                  {["ordered", "received"].includes(r.status) && (r.poNumber || r.vendorName) && (
                    <div className="text-2xs text-muted-foreground">PO: {r.poNumber ?? "-"}{r.vendorName ? ` · ${r.vendorName}` : ""}</div>
                  )}
                  {r.issuedAssetTag && <div className="text-2xs text-emerald-600 dark:text-emerald-400">→ จ่าย: <span className="font-mono">{r.issuedAssetTag}</span></div>}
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
            ))}
          </tbody>
        </table>
      </div>
      )}

      {/* ── สร้างคำร้อง (IT คีย์เอง) ── */}
      <Dialog open={dialog?.type === "create"} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>สร้างคำขอเบิกอุปกรณ์</DialogTitle>
            <DialogDescription>IT คีย์คำขอแทนพนักงานที่เดินมาแจ้ง/ส่งของเสียมา</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            <div className="grid grid-cols-2 gap-3">
              <Field label="ชื่อผู้ขอ *">
                <EmployeeCombobox value={cEmp} onChange={(e) => { setCEmp(e); if (e?.department) { const d = departments.find((x) => x.name === e.department); if (d) setCDept(String(d.id)); } }} allowCustom={false} />
              </Field>
              <Field label="แผนก">
                <Select value={cDept} onChange={(e) => setCDept(e.target.value)}>
                  <option value="">— เลือกแผนก —</option>
                  {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </Select>
              </Field>
            </div>
            <Field label="อุปกรณ์ที่ต้องการ *">
              <StockItemPicker items={stockPick} value={cItem} onChange={setCItem} showOnHand
                inputClassName="h-10 rounded-lg border border-border bg-transparent py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20" />
            </Field>
            <Field label="ประเภทการขอ">
              <Select value={cKind} onChange={(e) => { setCKind(e.target.value as ItemKind); setCOldAsset(null); }}>
                <option value="new">เบิกใหม่ (ไม่เคยมี)</option>
                <option value="replace_broken">ทดแทนของเสีย</option>
                <option value="replace_lost">ทดแทนของหาย</option>
              </Select>
            </Field>
            {cKind === "replace_broken" && (
              <Field label="อุปกรณ์เดิมที่เสีย (ค้น/สแกน)">
                <OldAssetPicker value={cOldAsset} onChange={setCOldAsset} queryPrefill={cEmp?.fullName ?? ""} dispositionLabel="ชำรุด" />
              </Field>
            )}
            <div className="grid grid-cols-3 gap-3">
              <Field label="จำนวน"><Input type="number" min={1} value={cQty} onChange={(e) => setCQty(e.target.value)} /></Field>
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
            <Button variant="primary" loading={pending} disabled={!cEmp?.fullName?.trim() || !cDept || !(cItem.stockItemId != null || cItem.custom)}
              onClick={() => run(() => createProcurementRequest({
                reporterName: cEmp!.fullName,
                requesterEmployeeId: cEmp!.id,
                departmentId: cDept ? Number(cDept) : null,
                itemDescription: cItem.itemDescription, stockItemId: cItem.stockItemId,
                requestKind: cKind, neededByDate: cNeededBy || null,
                quantity: Number(cQty) || 1,
                oldAssetId: cKind === "replace_broken" ? (cOldAsset?.id ?? null) : null,
                reason: cReason || null, priority: cPriority,
              }), "สร้างคำขอเรียบร้อย")}>
              บันทึกคำขอ
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── ใบคำขอ (ticket) — รายละเอียด + สถานะ + จ่าย + ตีกลับ ── */}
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
                <DialogDescription>{trow.itemDescription} × {trow.quantity} · ผู้ขอ: {trow.reporterName}</DialogDescription>
              </DialogHeader>

              <div className="grid max-h-[68vh] gap-4 overflow-y-auto pr-1">
                {/* รายละเอียดคำขอ */}
                <div>
                  <p className="mb-1.5 text-2xs font-medium uppercase tracking-wide text-muted-foreground">ข้อมูลคำขอ</p>
                  <div className="grid grid-cols-2 gap-x-6 gap-y-3 rounded-lg border border-border bg-muted/20 p-3 text-xs md:grid-cols-3">
                    <Detail label="ผู้ขอ / แผนก" value={`${trow.reporterName}${trow.departmentName ? ` · ${trow.departmentName}` : ""}`} />
                    <Detail label="ประเภทการขอ" value={KIND_TH[trow.requestKind as ItemKind] ?? trow.requestKind} />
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
                    {trow.oldAssetLabel && <Detail label="อุปกรณ์เดิมที่ทดแทน" value={trow.oldAssetLabel} amber />}
                  </div>
                </div>

                {trowClosed ? (
                  trow.issuedAssetTag ? (
                    <div>
                      <p className="mb-1.5 text-2xs font-medium uppercase tracking-wide text-muted-foreground">ผลการจ่าย</p>
                      <div className="grid grid-cols-2 gap-x-6 gap-y-3 rounded-lg border border-emerald-500/25 bg-emerald-500/[0.06] p-3 text-xs md:grid-cols-3">
                        <Detail label="Asset ที่จ่าย" value={trow.issuedAssetTag} mono />
                        <Detail label="SN" value={trow.issuedAssetSN ?? "—"} mono />
                        <Detail label="ร้านที่ซื้อ" value={trow.issuedAssetVendor ?? "—"} />
                        <Detail label="วันหมดประกัน" value={fmtDate(trow.issuedAssetWarranty)} />
                        {trow.issuedAssetWarrantyAdvice && <Detail label="เลขประกัน" value={trow.issuedAssetWarrantyAdvice} />}
                        <Detail label="ผู้อนุมัติ" value={trow.approvedByEmail ?? "—"} />
                        <Detail label="วันที่จ่าย" value={fmtDate(trow.closedAt)} />
                      </div>
                    </div>
                  ) : trow.resolutionNote ? (
                    <div className="rounded-lg border border-destructive/25 bg-destructive/[0.06] p-3 text-xs text-destructive">ปิดเรื่อง: {trow.resolutionNote}</div>
                  ) : null
                ) : (
                  <>
                    <Field label="อัปเดตสถานะ (ระหว่างดำเนินการ)">
                      <Select value={["requested", "verified", "ordered"].includes(trow.status) ? trow.status : "requested"}
                        onChange={(e) => run(() => setProcStatus(trow.id, e.target.value as "requested" | "verified" | "ordered"), "อัปเดตสถานะแล้ว")}>
                        {PROC_INTERIM.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
                      </Select>
                    </Field>

                    {/* จ่ายอุปกรณ์ + สร้าง Asset */}
                    <div className="space-y-3 rounded-xl border border-primary/20 bg-primary/[0.04] p-3">
                      <p className="text-xs font-semibold text-primary">จ่ายอุปกรณ์ + สร้าง Asset</p>
                      <Field label="รายการคลังที่จะจ่าย *">
                        <Select value={issueStockId} onChange={(e) => setIssueStockId(e.target.value)}>
                          <option value="">— เลือกรายการคลัง —</option>
                          {stockItems.map((s) => <option key={s.id} value={s.id}>{s.name} (คงเหลือ {s.onHand} {s.unit})</option>)}
                        </Select>
                        {issueOutOfStock && (
                          <div className="mt-2 space-y-1.5 rounded-lg border border-amber-500/25 bg-amber-500/[0.08] px-3 py-2">
                            <p className="text-2xs text-amber-700 dark:text-amber-300">ของหมด — ระบุจำนวนที่รับเข้าก่อนจ่าย</p>
                            <Input type="number" min={1} value={receiveQty} onChange={(e) => setReceiveQty(e.target.value)} placeholder="จำนวนรับเข้า" />
                          </div>
                        )}
                      </Field>
                      <div className="grid grid-cols-2 gap-3">
                        {trow.requesterEmployeeId ? (
                          <Field label="ผู้เบิก (= ผู้ขอ)">
                            <div className="flex h-9 items-center truncate rounded-xl border border-border bg-muted/30 px-3 text-sm text-foreground" title={trow.reporterName}>{trow.reporterName}</div>
                          </Field>
                        ) : (
                          <Field label="ผู้เบิก (= ผู้ขอ) *"><EmployeeCombobox value={emp} onChange={setEmp} allowCustom={false} /></Field>
                        )}
                        <Field label="อาคาร/สาขา">
                          <Select value={siteId} onChange={(e) => setSiteId(e.target.value)}>
                            <option value="">— ไม่ระบุ —</option>
                            {sites.map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}
                          </Select>
                        </Field>
                      </div>
                      <Field label="ผู้อนุมัติจ่าย (IT) *">
                        <Select value={approver} onChange={(e) => setApprover(e.target.value)}>
                          <option value="">— เลือกผู้อนุมัติ (เจ้าหน้าที่ IT) —</option>
                          {IT_APPROVERS.map((a) => <option key={a} value={a}>{a}</option>)}
                        </Select>
                      </Field>
                      <IssueAssetExtras value={extras} onChange={setExtras} vendorNames={vendorNames} allowLost={false} />
                      <Field label="หมายเหตุ"><Textarea value={note} onChange={(e) => setNote(e.target.value)} /></Field>
                      <Button variant="primary" className="w-full" loading={pending}
                        disabled={!issueStockId || !approver || (!trow.requesterEmployeeId && !emp?.id) || (extras.mode !== "new" && !extras.oldAsset) || (issueOutOfStock && !(Number(receiveQty) > 0))}
                        onClick={() => run(() => {
                          const empId = trow.requesterEmployeeId ?? emp?.id ?? null;
                          if (!empId) return Promise.resolve({ success: false, error: "ต้องระบุผู้เบิก (ผู้ขอ)" });
                          const p = buildIssuePayload(extras);
                          return issueFromRequest(trow.id, {
                            employeeId: empId,
                            stockItemId: Number(issueStockId),
                            receiveQty: issueOutOfStock && Number(receiveQty) > 0 ? Number(receiveQty) : null,
                            departmentId: trow.departmentId,
                            siteId: siteId ? Number(siteId) : null,
                            approverName: approver || null,
                            note: note || null,
                            vendorName: p.vendorName, warrantyEnd: p.warrantyEnd, pieces: p.pieces,
                            oldAssetId: p.oldAssetId,
                            oldDisposition: p.oldDisposition,
                          });
                        }, "จ่ายอุปกรณ์ + สร้าง Asset เรียบร้อย")}>
                        ยืนยันจ่าย + สร้าง Asset
                      </Button>
                    </div>
                  </>
                )}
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
                  <Button variant="ghost" size="sm" className="gap-1" onClick={() => run(() => cancelRequest(trow.id), "ยกเลิกคำขอแล้ว")}><Ban className="h-3.5 w-3.5" /> ยกเลิกคำขอ</Button>
                )}
                {trowClosed && (
                  <Button variant="ghost" size="sm" className="gap-1 text-destructive" onClick={() => run(() => deleteRequest(trow.id), "ลบคำขอแล้ว")}><Trash2 className="h-3.5 w-3.5" /> ลบ</Button>
                )}
                {!rejecting && <Button variant="ghost" size="sm" onClick={() => setDialog(null)}>ปิด</Button>}
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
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
