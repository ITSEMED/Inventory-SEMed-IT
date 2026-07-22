"use client";

import { useState, useEffect, useTransition } from "react";
import { toast } from "sonner";
import type { ProcurementStatus, RequestPriority } from "@prisma/client";
import { Plus, ThumbsDown, ArrowUpFromLine, Trash2, Ban } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { DatePicker } from "@/components/ui/date-picker";
import { cn } from "@/lib/utils";
import { EmployeeCombobox, type Emp } from "@/components/assets/employee-combobox";
import { StockItemPicker, type PickItem } from "@/components/procurement/stock-item-picker";
import { IssueAssetExtras, emptyIssueExtras, buildIssuePayload, type IssueExtrasValue, type IssueMode, type OldAssetHit } from "@/components/procurement/issue-asset-extras";
import { getEmployeeAssets } from "@/lib/actions/lookups";
import { PROC_STATUS_TH, PROC_CLOSED } from "@/lib/procurement";
import {
  createProcurementRequest, rejectRequest,
  issueFromRequest, cancelRequest, deleteRequest,
} from "@/lib/actions/procurement-requests";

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
};

const PRIORITY_TH: Record<RequestPriority, string> = { low: "ไม่เร่ง", medium: "ปกติ", high: "เร่งด่วน" };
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
  | { type: "reject" | "issue"; row: ProcRow };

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
  const [dialog, setDialog] = useState<DialogState>(null);
  const [pending, startTransition] = useTransition();

  // --- shared form fields ---
  const [note, setNote] = useState("");
  const [emp, setEmp] = useState<Emp | null>(null);
  const [deptId, setDeptId] = useState("");
  const [siteId, setSiteId] = useState("");
  // issue: เลือกรายการคลังที่จะจ่าย + จำนวนรับเข้าก่อน (ถ้าหมด)
  const [issueStockId, setIssueStockId] = useState("");
  const [receiveQty, setReceiveQty] = useState("");
  // create form
  const [cEmp, setCEmp] = useState<Emp | null>(null);
  const [cDept, setCDept] = useState("");
  const [cItem, setCItem] = useState<{ stockItemId: number | null; itemDescription: string }>({ stockItemId: null, itemDescription: "" });
  const [cKind, setCKind] = useState<ItemKind>("new");
  const [cNeededBy, setCNeededBy] = useState("");
  const [cQty, setCQty] = useState("1");
  const [cReason, setCReason] = useState("");
  const [cPriority, setCPriority] = useState<RequestPriority>("medium");
  const [cOldAssetId, setCOldAssetId] = useState("");        // อุปกรณ์เดิม (กรณีทดแทน)
  const [cEmpAssets, setCEmpAssets] = useState<OldAssetHit[]>([]);
  // issue form — ฟิลด์ร่วม (ร้าน + ประกัน + SN/เลขประกัน + โหมด 3 ทาง + ของเก่า)
  const [extras, setExtras] = useState<IssueExtrasValue>(emptyIssueExtras());

  // create dialog: โหลดอุปกรณ์ของพนักงานที่เลือก เมื่อเป็นการทดแทน
  useEffect(() => {
    if (dialog?.type !== "create" || cKind === "new" || !cEmp?.id) { setCEmpAssets([]); return; }
    let active = true;
    getEmployeeAssets(cEmp.id).then((r) => { if (active) setCEmpAssets(r); });
    return () => { active = false; };
  }, [cEmp, cKind, dialog]);

  function reset() {
    setNote(""); setEmp(null); setDeptId(""); setSiteId("");
    setIssueStockId(""); setReceiveQty("");
    setCEmp(null); setCDept(""); setCItem({ stockItemId: null, itemDescription: "" }); setCKind("new"); setCNeededBy(""); setCQty("1"); setCReason(""); setCPriority("medium"); setCOldAssetId(""); setCEmpAssets([]);
    setExtras(emptyIssueExtras());
  }

  function open(state: DialogState) {
    reset();
    if (state && state.type !== "create") {
      setDeptId(state.row.departmentId ? String(state.row.departmentId) : "");
    }
    // issue: prefill โหมดจาก requestKind + รายการคลังที่ผู้ขอเลือกไว้
    if (state && state.type === "issue") {
      const k = state.row.requestKind;
      const mode: IssueMode = k === "replace_broken" ? "broken" : k === "replace_lost" ? "lost" : "new";
      setExtras(emptyIssueExtras(mode));
      setIssueStockId(state.row.stockItemId ? String(state.row.stockItemId) : "");
    }
    setDialog(state);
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

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">{requests.length} คำขอ</p>
        <Button variant="primary" size="sm" className="gap-1.5" onClick={() => open({ type: "create" })}>
          <Plus className="h-4 w-4" /> สร้างคำขอ (IT คีย์เอง)
        </Button>
      </div>

      <div className="overflow-x-auto rounded-xl border border-border">
        <table className="w-full min-w-[820px] text-sm">
          <thead>
            <tr className="border-b border-border bg-muted/30 text-left text-xs text-muted-foreground">
              <th className="px-3 py-2.5 font-medium">เลขที่ / สถานะ</th>
              <th className="px-3 py-2.5 font-medium">ผู้ขอ / แผนก</th>
              <th className="px-3 py-2.5 font-medium">อุปกรณ์</th>
              <th className="px-3 py-2.5 font-medium">เร่งด่วน</th>
              <th className="px-3 py-2.5 text-right font-medium">การดำเนินการ</th>
            </tr>
          </thead>
          <tbody>
            {requests.length === 0 && (
              <tr><td colSpan={5} className="px-3 py-10 text-center text-muted-foreground">ยังไม่มีคำร้อง</td></tr>
            )}
            {requests.map((r) => (
              <tr key={r.id} className="border-b border-border last:border-0 align-top">
                <td className="px-3 py-3">
                  <div className="font-mono text-xs font-semibold text-foreground">{r.requestNo}</div>
                  <span className={cn("mt-1 inline-block rounded-md px-1.5 py-0.5 text-2xs font-medium", STATUS_CLASS[r.status])}>{PROC_STATUS_TH[r.status]}</span>
                  {r.poNumber && <div className="mt-1 text-2xs text-muted-foreground">PO: {r.poNumber}</div>}
                </td>
                <td className="px-3 py-3">
                  <div className="text-foreground">{r.reporterName}</div>
                  <div className="text-xs text-muted-foreground">{r.departmentName ?? "—"}{r.reporterPhone ? ` · ${r.reporterPhone}` : ""}</div>
                </td>
                <td className="px-3 py-3">
                  <div className="text-foreground">{r.itemDescription} <span className="text-muted-foreground">× {r.quantity}</span></div>
                  <div className="flex flex-wrap gap-x-2 text-2xs text-muted-foreground">
                    {r.requestKind !== "new" && <span className="text-amber-600 dark:text-amber-400">{KIND_TH[r.requestKind as ItemKind] ?? r.requestKind}</span>}
                    {r.neededByDate && <span>ต้องการ: {r.neededByDate.slice(0, 10)}</span>}
                  </div>
                  {r.reason && <div className="max-w-[240px] truncate text-xs text-muted-foreground" title={r.reason}>{r.reason}</div>}
                  {r.oldAssetLabel && <div className="text-2xs text-amber-600 dark:text-amber-400">แทนที่: {r.oldAssetLabel}</div>}
                </td>
                <td className="px-3 py-3">
                  <span className={cn("inline-block rounded-md px-1.5 py-0.5 text-2xs font-medium", PRIORITY_CLASS[r.priority])}>{PRIORITY_TH[r.priority]}</span>
                </td>
                <td className="px-3 py-3">
                  <div className="flex flex-wrap items-center justify-end gap-1.5">
                    {!PROC_CLOSED.includes(r.status) && (
                      <>
                        <Button variant="primary" size="sm" className="gap-1 text-xs" onClick={() => open({ type: "issue", row: r })}><ArrowUpFromLine className="h-3.5 w-3.5" /> จ่ายอุปกรณ์</Button>
                        <Button variant="outline" size="sm" className="gap-1 text-xs" onClick={() => open({ type: "reject", row: r })}><ThumbsDown className="h-3.5 w-3.5" /> ตีกลับ</Button>
                        <Button variant="ghost" size="icon" className="h-8 w-8" title="ยกเลิกคำขอ" aria-label="ยกเลิกคำขอ"
                          onClick={() => run(() => cancelRequest(r.id), "ยกเลิกคำขอแล้ว")}><Ban className="h-3.5 w-3.5" /></Button>
                      </>
                    )}
                    {PROC_CLOSED.includes(r.status) && (
                      <Button variant="ghost" size="icon" className="h-8 w-8" title="ลบ (ย้ายไปถังขยะ)" aria-label="ลบคำขอ"
                        onClick={() => run(() => deleteRequest(r.id), "ลบคำขอแล้ว")}><Trash2 className="h-3.5 w-3.5" /></Button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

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
              <Select value={cKind} onChange={(e) => { setCKind(e.target.value as ItemKind); setCOldAssetId(""); }}>
                <option value="new">เบิกใหม่ (ไม่เคยมี)</option>
                <option value="replace_broken">ทดแทนของเสีย</option>
                <option value="replace_lost">ทดแทนของหาย</option>
              </Select>
            </Field>
            {cKind !== "new" && (
              <Field label="อุปกรณ์เดิม (ที่เสีย/หาย)">
                <Select value={cOldAssetId} onChange={(e) => setCOldAssetId(e.target.value)}>
                  <option value="">— เลือกอุปกรณ์เดิมของผู้ขอ —</option>
                  {cEmpAssets.map((a) => <option key={a.id} value={a.id}>{a.assetId} · {a.label}</option>)}
                </Select>
                {cEmp && cEmpAssets.length === 0 && <p className="mt-1 text-2xs text-muted-foreground">ไม่พบอุปกรณ์ที่ถือครองของผู้ขอ (เลือกตอนจ่ายได้)</p>}
                {!cEmp && <p className="mt-1 text-2xs text-muted-foreground">เลือกชื่อผู้ขอก่อน</p>}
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
            <Button variant="primary" loading={pending} disabled={!cEmp?.fullName?.trim() || !cItem.itemDescription.trim()}
              onClick={() => run(() => createProcurementRequest({
                reporterName: cEmp!.fullName,
                departmentId: cDept ? Number(cDept) : null,
                itemDescription: cItem.itemDescription, stockItemId: cItem.stockItemId,
                requestKind: cKind, neededByDate: cNeededBy || null,
                quantity: Number(cQty) || 1,
                oldAssetId: cOldAssetId ? Number(cOldAssetId) : null,
                reason: cReason || null, priority: cPriority,
              }), "สร้างคำขอเรียบร้อย")}>
              บันทึกคำขอ
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── ตีกลับ ── */}
      <Dialog open={dialog?.type === "reject"} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>ตีกลับคำขอ</DialogTitle></DialogHeader>
          <Field label="เหตุผลที่ตีกลับ *"><Textarea value={note} onChange={(e) => setNote(e.target.value)} /></Field>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setDialog(null)} disabled={pending}>ยกเลิก</Button>
            <Button variant="primary" loading={pending} disabled={!note.trim()}
              onClick={() => dialog?.type === "reject" && run(() => rejectRequest(dialog.row.id, note), "ตีกลับคำขอแล้ว")}>
              ยืนยันตีกลับ
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── จ่ายอุปกรณ์ → สร้าง Asset ── */}
      <Dialog open={dialog?.type === "issue"} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>จ่ายอุปกรณ์ + สร้าง Asset</DialogTitle>
            <DialogDescription>{dialog?.type === "issue" ? `${dialog.row.itemDescription} — ผู้ขอ: ${dialog.row.reporterName}` : ""}</DialogDescription>
          </DialogHeader>
          <div className="grid max-h-[70vh] gap-3 overflow-y-auto pr-1">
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
            <Field label="ผู้เบิก *"><EmployeeCombobox value={emp} onChange={setEmp} allowCustom={false} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="แผนก">
                <Select value={deptId} onChange={(e) => setDeptId(e.target.value)}>
                  <option value="">— เลือกแผนก —</option>
                  {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </Select>
              </Field>
              <Field label="อาคาร/สาขา">
                <Select value={siteId} onChange={(e) => setSiteId(e.target.value)}>
                  <option value="">— ไม่ระบุ —</option>
                  {sites.map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}
                </Select>
              </Field>
            </div>

            {/* ร้าน + ประกัน + SN/เลขประกันรายชิ้น + โหมด 3 ทาง + ของเก่า (บาร์โค้ดได้) */}
            <IssueAssetExtras value={extras} onChange={setExtras} vendorNames={vendorNames}
              oldQueryPrefill={dialog?.type === "issue" ? dialog.row.reporterName : ""} />

            <Field label="หมายเหตุ"><Textarea value={note} onChange={(e) => setNote(e.target.value)} /></Field>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setDialog(null)} disabled={pending}>ยกเลิก</Button>
            <Button variant="primary" loading={pending} disabled={!emp?.id || !issueStockId || (extras.mode !== "new" && !extras.oldAsset) || (issueOutOfStock && !(Number(receiveQty) > 0))}
              onClick={() => dialog?.type === "issue" && emp?.id && run(() => {
                const p = buildIssuePayload(extras);
                return issueFromRequest(dialog.row.id, {
                  employeeId: emp.id!,
                  stockItemId: Number(issueStockId),
                  receiveQty: issueOutOfStock && Number(receiveQty) > 0 ? Number(receiveQty) : null,
                  departmentId: deptId ? Number(deptId) : null,
                  siteId: siteId ? Number(siteId) : null,
                  note: note || null,
                  vendorName: p.vendorName, warrantyEnd: p.warrantyEnd, pieces: p.pieces,
                  oldAssetId: p.oldAssetId,
                  oldDisposition: p.oldDisposition,
                });
              }, "จ่ายอุปกรณ์ + สร้าง Asset เรียบร้อย")}>
              ยืนยันเบิก + สร้าง Asset
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
