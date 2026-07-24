"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ScrollText, Plus, Trash2, ShieldCheck, User2, Store, Wrench } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Field } from "@/components/ui/field";
import { SignaturePad } from "@/components/repairs/signature-pad";
import { formatDate, formatDateTime, formatCurrency } from "@/lib/utils";
import { computeLineTotal, computePartsCost, computeVisitTotal } from "@/lib/utils/maintenance-cost";
import {
  saveVisitSignature, updateVisitDetails,
  completeMaintenanceVisit, cancelMaintenanceVisit, deleteMaintenanceVisit,
} from "@/lib/actions/maintenance-visits";

export type VisitPart = { name: string; quantity: number; unitPrice: number; remark?: string | null };

export type VisitDetailFull = {
  id: number;
  visitNo: string;
  assetId: string;
  assetLabel: string;
  visitDate: string;
  kind: "corrective" | "preventive";
  status: "open" | "completed" | "cancelled";
  vendorName: string | null;
  technicianName: string | null;
  signaturePath: string | null;
  signatureUrl: string | null;
  signedAt: string | null;
  workSummary: string | null;
  laborCost: number | null;
  parts: VisitPart[];
};

const STATUS: Record<string, { label: string; cls: string; dot: string }> = {
  open:      { label: "กำลังดำเนินการ", cls: "border-amber-500/30 bg-amber-500/15 text-amber-500", dot: "bg-amber-500" },
  completed: { label: "เสร็จสิ้น",       cls: "border-emerald-500/30 bg-emerald-500/15 text-emerald-500", dot: "bg-emerald-500" },
  cancelled: { label: "ยกเลิก",          cls: "border-red-500/30 bg-red-500/15 text-red-500", dot: "bg-red-500" },
};
const KIND_LABEL: Record<string, string> = { corrective: "ซ่อมเสีย", preventive: "บำรุงรักษา" };

function InfoTile({ Icon, label, value }: { Icon: typeof Store; label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-border bg-foreground/[0.02] p-2.5">
      <p className="flex items-center gap-1.5 text-2xs uppercase tracking-wider text-muted-foreground"><Icon className="h-3 w-3" /> {label}</p>
      <p className="mt-0.5 truncate text-xs font-medium text-foreground">{value ?? "-"}</p>
    </div>
  );
}

export function VisitDetailDialog({ visit, triggerLabel }: { visit: VisitDetailFull; triggerLabel?: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();

  const [workSummary, setWorkSummary] = useState(visit.workSummary ?? "");
  const [laborCost, setLaborCost] = useState(visit.laborCost != null ? String(visit.laborCost) : "");
  const [parts, setParts] = useState<VisitPart[]>(visit.parts.length > 0 ? visit.parts : []);
  const [technicianName, setTechnicianName] = useState(visit.technicianName ?? "");
  const [signature, setSignature] = useState<string | null>(null);

  const partsCost = computePartsCost(parts.map((p) => ({ quantity: Math.max(1, Number(p.quantity) || 1), unitPrice: Number(p.unitPrice) || 0 })));
  const laborNum = laborCost.trim() === "" ? 0 : Number(laborCost) || 0;
  const grandTotal = computeVisitTotal(partsCost, laborNum);

  const closed = visit.status !== "open";

  function addPart() {
    setParts((p) => [...p, { name: "", quantity: 1, unitPrice: 0, remark: "" }]);
  }
  function removePart(i: number) {
    setParts((p) => p.filter((_, idx) => idx !== i));
  }
  function updatePart(i: number, patch: Partial<VisitPart>) {
    setParts((p) => p.map((row, idx) => (idx === i ? { ...row, ...patch } : row)));
  }

  function buildDetailsPayload() {
    return {
      workSummary: workSummary || null,
      laborCost: laborCost.trim() === "" ? null : Number(laborCost),
      parts: parts.map((p) => ({ name: p.name, quantity: Math.max(1, Number(p.quantity) || 1), unitPrice: Number(p.unitPrice) || 0, remark: p.remark || null })),
    };
  }

  function saveDetails() {
    start(async () => {
      const r = await updateVisitDetails(visit.id, buildDetailsPayload());
      if (r.success) { toast.success("บันทึกรายละเอียดแล้ว"); router.refresh(); } else toast.error(r.error ?? "บันทึกไม่สำเร็จ");
    });
  }

  function saveSignatureNow() {
    if (!signature || !technicianName.trim()) { toast.error("กรุณาเซ็นและกรอกชื่อช่าง"); return; }
    start(async () => {
      const r = await saveVisitSignature(visit.id, signature, technicianName);
      if (r.success) { toast.success("บันทึกลายเซ็นแล้ว"); router.refresh(); } else toast.error(r.error ?? "บันทึกไม่สำเร็จ");
    });
  }

  function onComplete() {
    start(async () => {
      const saveResult = await updateVisitDetails(visit.id, buildDetailsPayload());
      if (!saveResult.success) { toast.error(saveResult.error ?? "บันทึกรายละเอียดไม่สำเร็จ"); return; }
      const r = await completeMaintenanceVisit(visit.id);
      if (r.success) { toast.success("ปิดงานเรียบร้อย"); router.refresh(); } else toast.error(r.error ?? "ผิดพลาด");
    });
  }
  function onCancel() {
    if (!confirm(`ยกเลิกการเข้าซ่อม ${visit.visitNo}?`)) return;
    start(async () => {
      const r = await cancelMaintenanceVisit(visit.id);
      if (r.success) { toast.success("ยกเลิกรายการแล้ว"); router.refresh(); } else toast.error(r.error ?? "ผิดพลาด");
    });
  }
  function onDelete() {
    if (!confirm(`ลบประวัติการเข้าซ่อม ${visit.visitNo} ถาวร?\nประวัตินี้จะหายจากระบบและกู้คืนไม่ได้`)) return;
    start(async () => {
      const r = await deleteMaintenanceVisit(visit.id);
      if (r.success) { toast.success("ลบประวัติแล้ว"); setOpen(false); router.refresh(); } else toast.error(r.error ?? "ลบไม่สำเร็จ");
    });
  }

  return (
    <>
      <Button variant="outline" size="sm" className="gap-1 text-xs" onClick={() => setOpen(true)}>
        <ScrollText className="h-3.5 w-3.5" /> {triggerLabel ?? "รายละเอียด"}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[88vh] max-w-xl overflow-y-auto p-0">
          <div className="relative overflow-hidden border-b border-border bg-gradient-to-br from-primary/12 via-card to-card px-6 pb-4 pt-5">
            <div className="pointer-events-none absolute -right-8 -top-10 h-32 w-32 rounded-full bg-primary/10 blur-3xl" />
            <DialogHeader>
              <DialogTitle className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-lg tracking-tight text-primary">{visit.visitNo}</span>
                <span className="inline-flex items-center rounded-full border border-border bg-muted px-2 py-0.5 text-2xs font-semibold text-muted-foreground">
                  {KIND_LABEL[visit.kind]}
                </span>
                <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-2xs font-semibold ${STATUS[visit.status]?.cls ?? ""}`}>
                  <span className={`h-1.5 w-1.5 rounded-full ${STATUS[visit.status]?.dot ?? "bg-muted"}`} />
                  {STATUS[visit.status]?.label ?? visit.status}
                </span>
              </DialogTitle>
            </DialogHeader>
            <p className="mt-1 text-sm text-foreground">
              <span className="font-mono text-primary/90">{visit.assetId}</span>
              <span className="mx-1.5 text-muted-foreground">·</span>
              <span className="text-muted-foreground">{visit.assetLabel}</span>
            </p>
          </div>

          <div className="space-y-4 p-6 pt-4">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              <InfoTile Icon={Wrench} label="วันที่เข้า" value={formatDate(visit.visitDate)} />
              <InfoTile Icon={Store} label="ร้าน/บริษัท" value={visit.vendorName} />
              <InfoTile Icon={User2} label="ช่าง" value={visit.technicianName} />
            </div>

            {/* ลายเซ็น */}
            {visit.signaturePath ? (
              <div className="rounded-xl border border-border bg-foreground/[0.02] p-3">
                <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-foreground">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" /> ลายเซ็นช่าง (บันทึกแล้ว)
                </p>
                <div className="flex items-center gap-3">
                  {visit.signatureUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={visit.signatureUrl} alt="ลายเซ็นช่าง" className="h-16 w-36 rounded-lg border border-border bg-white object-contain" />
                  ) : (
                    <div className="flex h-16 w-36 items-center justify-center rounded-lg border border-border bg-muted text-2xs text-muted-foreground">ไม่พบรูป</div>
                  )}
                  <div className="text-xs text-muted-foreground">
                    <p>{visit.technicianName ?? "-"}</p>
                    <p>{visit.signedAt ? formatDateTime(visit.signedAt) : "-"}</p>
                  </div>
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-border bg-foreground/[0.02] p-3">
                <p className="mb-2 text-xs font-semibold text-foreground">ยังไม่มีลายเซ็นช่าง — เก็บตอนนี้</p>
                <Field label="ชื่อช่าง / ผู้เข้างาน" className="mb-2">
                  <Input value={technicianName} onChange={(e) => setTechnicianName(e.target.value)} placeholder="ชื่อ-นามสกุล" disabled={closed} />
                </Field>
                {signature ? (
                  <div className="flex items-center gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/5 px-3 py-2">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={signature} alt="ลายเซ็น" className="h-12 w-28 rounded-lg border border-border bg-white object-contain" />
                    <Button size="sm" variant="primary" className="ml-auto text-xs" onClick={saveSignatureNow} loading={pending} disabled={closed}>บันทึกลายเซ็น</Button>
                    <button type="button" onClick={() => setSignature(null)} className="text-xs text-muted-foreground hover:text-foreground">เซ็นใหม่</button>
                  </div>
                ) : (
                  !closed && <SignaturePad onSave={setSignature} />
                )}
              </div>
            )}

            {/* สรุปงาน */}
            <Field label="สรุปงาน / อาการ+ผลการซ่อม">
              <Textarea value={workSummary} onChange={(e) => setWorkSummary(e.target.value)} disabled={closed} rows={3} />
            </Field>

            {/* Parts table */}
            <div>
              <div className="mb-2 flex items-center justify-between">
                <p className="text-xs font-semibold text-foreground">รายการอะไหล่/ชิ้นส่วน</p>
                {!closed && (
                  <Button size="sm" variant="outline" className="gap-1 text-xs" onClick={addPart}>
                    <Plus className="h-3 w-3" /> เพิ่มรายการ
                  </Button>
                )}
              </div>
              <div className="overflow-hidden rounded-xl border border-border">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-border bg-foreground/[0.03] text-2xs uppercase tracking-wider text-muted-foreground">
                      <th className="px-2 py-1.5 text-left">รายการ</th>
                      <th className="w-16 px-2 py-1.5 text-right">จำนวน</th>
                      <th className="w-24 px-2 py-1.5 text-right">ราคา/หน่วย</th>
                      <th className="w-24 px-2 py-1.5 text-right">รวม</th>
                      {!closed && <th className="w-8" />}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {parts.length === 0 && (
                      <tr><td colSpan={5} className="px-2 py-3 text-center text-muted-foreground">ยังไม่มีรายการอะไหล่</td></tr>
                    )}
                    {parts.map((p, i) => (
                      <tr key={i}>
                        <td className="px-2 py-1.5">
                          <Input value={p.name} onChange={(e) => updatePart(i, { name: e.target.value })} disabled={closed} placeholder="ชื่ออะไหล่" aria-label="ชื่ออะไหล่" className="h-7 px-2 text-xs" />
                        </td>
                        <td className="px-2 py-1.5">
                          <Input type="number" min={1} value={p.quantity} onChange={(e) => updatePart(i, { quantity: Number(e.target.value) })} disabled={closed} aria-label="จำนวน" className="h-7 px-2 text-right text-xs" />
                        </td>
                        <td className="px-2 py-1.5">
                          <Input type="number" min={0} value={p.unitPrice} onChange={(e) => updatePart(i, { unitPrice: Number(e.target.value) })} disabled={closed} aria-label="ราคาต่อหน่วย" className="h-7 px-2 text-right text-xs" />
                        </td>
                        <td className="px-2 py-1.5 text-right tabular-nums text-foreground">{formatCurrency(computeLineTotal(Math.max(1, Number(p.quantity) || 1), Number(p.unitPrice) || 0))}</td>
                        {!closed && (
                          <td className="px-1 text-right">
                            <button type="button" aria-label="ลบรายการ" onClick={() => removePart(i)} className="text-muted-foreground hover:text-destructive">
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Field label="ค่าแรง">
                <Input type="number" min={0} value={laborCost} onChange={(e) => setLaborCost(e.target.value)} disabled={closed} />
              </Field>
              <div className="flex flex-col items-end justify-end rounded-xl border border-primary/25 bg-primary/5 px-3 py-2">
                <p className="text-2xs uppercase tracking-wider text-muted-foreground">ยอดรวมทั้งหมด</p>
                <p className="font-manrope text-lg font-bold tabular-nums text-primary">{formatCurrency(grandTotal)}</p>
              </div>
            </div>

            {!closed && (
              <div className="flex justify-end">
                <Button size="sm" variant="outline" className="text-xs" onClick={saveDetails} loading={pending}>บันทึกรายละเอียด</Button>
              </div>
            )}

            {/* Actions */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
              <button onClick={onDelete} disabled={pending}
                className="inline-flex items-center gap-1.5 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-1.5 text-xs font-medium text-destructive transition-colors hover:bg-destructive/20 disabled:opacity-50">
                <Trash2 className="h-3.5 w-3.5" /> ลบประวัตินี้ถาวร
              </button>
              {visit.status === "open" && (
                <div className="flex gap-2">
                  <Button size="sm" variant="ghost" className="text-xs" onClick={onCancel} disabled={pending}>ยกเลิกงาน</Button>
                  <Button size="sm" variant="primary" className="text-xs" onClick={onComplete} loading={pending}>เสร็จสิ้น</Button>
                </div>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
