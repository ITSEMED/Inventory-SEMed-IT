"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ScrollText, Plus, Trash2, User2, Store, Wrench, CalendarCheck2, Paperclip, FileText, X, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Field } from "@/components/ui/field";
import { DatePicker } from "@/components/ui/date-picker";
import { SignaturePad } from "@/components/repairs/signature-pad";
import { ImageLightbox } from "@/components/ui/image-lightbox";
import { formatDate, formatDateTime, formatCurrency } from "@/lib/utils";
import { computeLineTotal, computePartsCost, computeVisitTotal } from "@/lib/utils/maintenance-cost";
import {
  updateVisitDetails, completeMaintenanceVisit, cancelMaintenanceVisit, deleteMaintenanceVisit,
  addMaintenanceSigner, deleteMaintenanceSigner, setVisitCompletedDate,
} from "@/lib/actions/maintenance-visits";
import { uploadMaintenanceAttachment, removeMaintenanceAttachment } from "@/lib/actions/media";

export type VisitPart = { name: string; quantity: number; unitPrice: number; remark?: string | null };
export type VisitSigner = { id: number; technicianName: string; signatureUrl: string | null; signedAt: string; note: string | null };
export type VisitAttachment = { id: number; fileName: string | null; contentType: string | null; url: string | null };

export type VisitDetailFull = {
  id: number;
  visitNo: string;
  assetId: string;
  assetLabel: string;
  visitDate: string;
  /** วันจบงาน — แยกจากวันที่เข้า เพราะช่างอาจเข้าวันหนึ่งแต่จบงานอีกวัน (รอของ/นัดหลายรอบ) */
  completedDate: string | null;
  kind: "corrective" | "preventive";
  status: "open" | "completed" | "cancelled";
  vendorName: string | null;
  /** (เลิกใช้) ชื่อช่างคนแรกที่เคยเซ็นแบบคอลัมน์เดี่ยว — ดู signers สำหรับรายชื่อทั้งหมด */
  technicianName: string | null;
  signaturePath: string | null;
  signatureUrl: string | null;
  signedAt: string | null;
  workSummary: string | null;
  laborCost: number | null;
  parts: VisitPart[];
  /** ลายเซ็นช่างทุกคน/ทุกรอบที่เข้า — เรียงตามเวลาเซ็น = ไทม์ไลน์การเข้าหน้างาน */
  signers: VisitSigner[];
  attachments: VisitAttachment[];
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
  const [completedDate, setCompletedDate] = useState(visit.completedDate ? visit.completedDate.slice(0, 10) : "");
  const [newTechnician, setNewTechnician] = useState("");
  const [addingSignature, setAddingSignature] = useState(false);
  const attachInputRef = useRef<HTMLInputElement>(null);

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

  function saveNewSigner(signatureDataUrl: string) {
    if (!newTechnician.trim()) { toast.error("กรุณากรอกชื่อช่างก่อนเซ็น"); return; }
    start(async () => {
      const r = await addMaintenanceSigner(visit.id, signatureDataUrl, newTechnician);
      if (r.success) { toast.success("เพิ่มลายเซ็นแล้ว"); setNewTechnician(""); setAddingSignature(false); router.refresh(); }
      else toast.error(r.error ?? "บันทึกไม่สำเร็จ");
    });
  }
  function removeSigner(id: number) {
    if (!confirm("ลบลายเซ็นนี้?")) return;
    start(async () => {
      const r = await deleteMaintenanceSigner(id);
      if (r.success) { toast.success("ลบลายเซ็นแล้ว"); router.refresh(); } else toast.error(r.error ?? "ลบไม่สำเร็จ");
    });
  }

  function saveCompletedDate(value: string) {
    setCompletedDate(value);
    start(async () => {
      const r = await setVisitCompletedDate(visit.id, value || null);
      if (r.success) { toast.success(value ? "บันทึกวันจบงานแล้ว" : "ล้างวันจบงานแล้ว"); router.refresh(); }
      else toast.error(r.error ?? "บันทึกไม่สำเร็จ");
    });
  }

  function onPickAttachment(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append("file", file);
    start(async () => {
      const r = await uploadMaintenanceAttachment(visit.id, fd, "photo");
      if (r.ok) { toast.success("แนบไฟล์แล้ว"); router.refresh(); } else toast.error(r.error ?? "ผิดพลาด");
      if (attachInputRef.current) attachInputRef.current.value = "";
    });
  }
  function removeAttachment(id: number) {
    start(async () => {
      const r = await removeMaintenanceAttachment(id);
      if (r.ok) { toast.success("ลบไฟล์แล้ว"); router.refresh(); } else toast.error(r.error ?? "ผิดพลาด");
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
        {/* dvh ไม่ใช่ vh — บนมือถือ vh ไม่หักแถบเครื่องมือของเบราว์เซอร์ ปุ่มท้ายฟอร์มจะหลุดจอ */}
        <DialogContent className="max-h-[88dvh] max-w-xl overflow-y-auto p-0">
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
              <InfoTile Icon={User2} label="จำนวนช่างที่เซ็น" value={visit.signers.length > 0 ? `${visit.signers.length} คน` : "-"} />
            </div>

            {/* วันจบงาน */}
            <Field label="วันจบงาน (แยกจากวันที่เข้า — เผื่อรอของ/นัดหลายรอบ)">
              <div className="flex items-center gap-2">
                <DatePicker value={completedDate} onChange={saveCompletedDate} />
                <CalendarCheck2 className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              </div>
            </Field>

            {/* ลายเซ็นช่าง — หลายคน/หลายรอบ */}
            <div className="rounded-xl border border-border bg-foreground/[0.02] p-3">
              <p className="mb-1 text-xs font-semibold text-foreground">ลายเซ็นช่าง ({visit.signers.length})</p>
              <p className="mb-2 text-2xs text-muted-foreground">งานนี้เข้าได้หลายวัน/หลายคน — กด &ldquo;เพิ่มลายเซ็นช่าง&rdquo; ทุกครั้งที่มีช่างเข้าหน้างานรอบใหม่ รายชื่อจะเรียงตามเวลาเซ็นเป็นไทม์ไลน์ด้านล่าง</p>
              {visit.signers.length > 0 && (
                <div className="mb-3 space-y-2">
                  {visit.signers.map((s) => (
                    <div key={s.id} className="group flex items-center gap-3 rounded-lg border border-border px-2.5 py-2">
                      {s.signatureUrl ? (
                        <ImageLightbox
                          src={s.signatureUrl}
                          alt={`ลายเซ็น ${s.technicianName}`}
                          className="h-12 w-28 shrink-0 rounded-lg border border-border bg-white"
                        />
                      ) : (
                        <div className="flex h-12 w-28 shrink-0 items-center justify-center rounded-lg border border-border bg-muted text-2xs text-muted-foreground">ไม่พบรูป</div>
                      )}
                      <div className="min-w-0 flex-1 text-xs text-muted-foreground">
                        <p className="truncate font-medium text-foreground">{s.technicianName}</p>
                        <p>{formatDateTime(s.signedAt)}</p>
                      </div>
                      {!closed && (
                        <button onClick={() => removeSigner(s.id)} disabled={pending} aria-label={`ลบลายเซ็น ${s.technicianName}`}
                          className="shrink-0 text-muted-foreground opacity-0 transition-opacity hover:text-destructive group-hover:opacity-100">
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
              {!closed && (
                addingSignature ? (
                  <div className="space-y-2">
                    <Field label="ชื่อช่าง / ผู้เข้างานคนนี้">
                      <Input value={newTechnician} onChange={(e) => setNewTechnician(e.target.value)} placeholder="ชื่อ-นามสกุล" />
                    </Field>
                    <SignaturePad onSave={saveNewSigner} />
                    <button type="button" onClick={() => { setAddingSignature(false); setNewTechnician(""); }} className="text-xs text-muted-foreground hover:text-foreground">ยกเลิก</button>
                  </div>
                ) : (
                  <Button size="sm" variant="outline" className="gap-1.5 text-xs" onClick={() => setAddingSignature(true)}>
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" /> เพิ่มลายเซ็นช่าง
                  </Button>
                )
              )}
            </div>

            {/* สรุปงาน */}
            <Field label="สรุปงาน / อาการ+ผลการซ่อม">
              <Textarea value={workSummary} onChange={(e) => setWorkSummary(e.target.value)} disabled={closed} rows={3} />
            </Field>

            {/* ไฟล์แนบ (รูปอะไหล่/บิล) */}
            <div>
              <div className="mb-2 flex items-center justify-between">
                <p className="text-xs font-semibold text-foreground">ไฟล์แนบ (รูปอะไหล่/บิล) — {visit.attachments.length}</p>
                {!closed && (
                  <>
                    <input ref={attachInputRef} type="file" accept="image/*,application/pdf" className="hidden" onChange={onPickAttachment} />
                    <Button variant="outline" size="sm" className="gap-1 text-xs" disabled={pending} onClick={() => attachInputRef.current?.click()}>
                      {pending ? <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" /> : <Paperclip className="h-3 w-3" aria-hidden="true" />} แนบไฟล์
                    </Button>
                  </>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                {visit.attachments.length === 0 && <p className="text-xs text-muted-foreground">ยังไม่มีไฟล์แนบ</p>}
                {visit.attachments.map((a) => {
                  const isPdf = a.contentType === "application/pdf";
                  return (
                    <div key={a.id} className="group relative">
                      <a href={a.url ?? "#"} target="_blank" rel="noopener noreferrer" className="block h-16 w-16 overflow-hidden rounded-lg border border-border bg-muted">
                        {isPdf || !a.url
                          ? <div className="flex h-full w-full flex-col items-center justify-center gap-0.5 text-muted-foreground"><FileText className="h-4 w-4" aria-hidden="true" /><span className="text-2xs">{isPdf ? "PDF" : "ไฟล์"}</span></div>
                          // eslint-disable-next-line @next/next/no-img-element
                          : <img src={a.url} alt={a.fileName ?? "แนบ"} className="h-full w-full object-cover" />}
                      </a>
                      {!closed && (
                        <button onClick={() => removeAttachment(a.id)} disabled={pending} aria-label="ลบไฟล์แนบนี้"
                          className="absolute -right-1.5 -top-1.5 flex h-4 w-4 items-center justify-center rounded-full border border-border bg-card text-muted-foreground opacity-0 transition-opacity hover:text-destructive group-hover:opacity-100">
                          <X className="h-2.5 w-2.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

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
              {/* overflow-x-auto ไม่ใช่ overflow-hidden — ตารางอะไหล่ 5 คอลัมน์ (มี input) กว้างเกินจอมือถือ
                  ถ้า hidden จะถูกตัดหาย กดแก้ไม่ได้ ต้องให้เลื่อนแนวนอนแทน */}
              <div className="overflow-x-auto rounded-xl border border-border">
                <table className="w-full min-w-[30rem] text-xs">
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
