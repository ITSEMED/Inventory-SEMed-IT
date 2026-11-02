"use client";

import { ImagePopupLink } from "@/components/ui/image-popup-link";
import { viewerImages } from "@/lib/image-viewer.pure";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Paperclip, FileText, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { focusFirstError } from "@/lib/focus-first-error";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { DatePicker } from "@/components/ui/date-picker";
import { EmployeeCombobox, type Emp } from "@/components/assets/employee-combobox";
import { LoanAccessoriesEditor } from "@/components/loans/loan-accessories-editor";
import { LoanReturnChecklist } from "@/components/loans/loan-return-checklist";
import { SignaturePad } from "@/components/repairs/signature-pad";
import {
  markLoanPickedUp, markLoanReturned, type LoanCustodyInput, type LoanConditionGrade, type LoanAccessoryItem,
} from "@/lib/actions/loans";
import { CUSTODY_LABELS } from "@/lib/loans/custody-labels";
import { searchItStaff } from "@/lib/actions/lookups";
import { uploadLoanAttachment, removeLoanAttachment } from "@/lib/actions/media";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { NX_DLG } from "@/styles/nx-fonts";

export type LoanCustodyDialogData = {
  id: number;
  loanNo: string;
  assetLabel: string;
  /** ผู้ยืมในใบ — ใช้เป็นค่าตั้งต้นของช่อง "ผู้รับอุปกรณ์/ผู้คืนของ" */
  borrowerFullName: string;
  /** ของแถมเริ่มต้นจากตัวเครื่อง (เฉพาะตอน handover) — ตอน return ใช้ค่าที่บันทึกไว้ตอน handover แทน */
  defaultAccessories: string[];
  attachments: { id: number; phase: "handover" | "returned"; fileName: string | null; contentType: string | null; url: string | null }[];
};

const CONDITION_LABEL: Record<LoanConditionGrade, string> = {
  good: "สมบูรณ์", minor_flaw: "มีตำหนิเล็กน้อย", damaged: "ชำรุด",
};

function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function LoanCustodyDialog({
  loan, phase, currentUser, trigger,
}: {
  loan: LoanCustodyDialogData;
  phase: "handover" | "returned";
  /** คนที่ล็อกอินอยู่ — ใช้เติมช่องผู้ส่งมอบ/ผู้รับคืนอัตโนมัติ แก้ได้ — id เป็น employeeId จริงถ้าจับคู่อีเมลได้ ไม่งั้น null */
  currentUser: { id: number | null; fullName: string };
  trigger: React.ReactNode;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [uploading, setUploading] = useState(false);

  const isHandover = phase === "handover";
  // คำทุกคำมาจาก CUSTODY_LABELS ที่เดียว — กล่องอ่านผลในหน้ารายละเอียดใบยืมใช้ชุดเดียวกัน
  const L = CUSTODY_LABELS[phase];
  const title = L.dialogTitle;
  const byLabel = L.by;
  const toLabel = L.to;

  const [byEmp, setByEmp] = useState<Emp | null>({ id: currentUser.id, fullName: currentUser.fullName, department: null });
  const [toEmp, setToEmp] = useState<Emp | null>({ id: null, fullName: loan.borrowerFullName, department: null });
  const [at, setAt] = useState(todayISO());
  const [condition, setCondition] = useState<LoanConditionGrade>("good");
  const [note, setNote] = useState("");
  // ทั้งสองเฟสเก็บเป็น LoanAccessoryItem[] เหมือนกัน — handover ใช้แค่ name (ผ่าน LoanAccessoriesEditor ที่ยัง
  // เป็น string[] เดิม) ส่วน return ใช้ included/reason เต็มรูปแบบผ่าน LoanReturnChecklist
  const [accessories, setAccessories] = useState<LoanAccessoryItem[]>(
    loan.defaultAccessories.map((name) => ({ name, included: true }))
  );
  const [signature, setSignature] = useState<string | null>(null);
  // วาดลายเซ็นไว้แต่ยังไม่ได้กด "บันทึกลายเซ็น" — ถ้าปล่อยให้ยืนยันได้ ลายเซ็นจะหายเงียบ ๆ (ใบถูกบันทึกแบบไม่มีลายเซ็น)
  const [signaturePending, setSignaturePending] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const summaryRef = useRef<HTMLDivElement>(null);

  const isDirty = open && (
    condition !== "good" || note !== "" || signature !== null ||
    at !== todayISO() ||
    (byEmp?.fullName ?? "") !== currentUser.fullName || (toEmp?.fullName ?? "") !== loan.borrowerFullName ||
    JSON.stringify(accessories) !== JSON.stringify(loan.defaultAccessories.map((name) => ({ name, included: true })))
  );
  const { confirm, dialog: confirmDialog } = useConfirm();
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);

  function validate(): Record<string, string> {
    const next: Record<string, string> = {};
    if (!byEmp?.fullName.trim()) next.by = `กรุณาเลือก${byLabel}`;
    if (!toEmp?.fullName.trim()) next.to = `กรุณาเลือก${toLabel}`;
    if (!isHandover) {
      const missingNoReason = accessories.find((a) => !a.included && !a.reason?.trim());
      if (missingNoReason) next.accessories = `กรุณาระบุเหตุผลที่ไม่ได้คืน "${missingNoReason.name}"`;
    }
    if (!signature && signaturePending) next.signature = "วาดลายเซ็นไว้แล้วแต่ยังไม่ได้กด “บันทึกลายเซ็น” — กดบันทึกลายเซ็นก่อน หรือกด “ล้าง” ถ้าไม่ต้องการลายเซ็น";
    return next;
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const errs = validate();
    setErrors(errs);
    if (Object.keys(errs).length > 0) { focusFirstError(errs, { summaryRef }); return; }
    // validate() กันไว้แล้วว่า byEmp/toEmp ไม่ null (คืน error ถ้าไม่มีชื่อ) — TS มองไม่เห็นผ่าน
    // การเรียกฟังก์ชันแยก จึง narrow เองไม่ได้ ยืนยันด้วยมือแทน
    const by = byEmp!, to = toEmp!;
    const input: LoanCustodyInput = {
      at, byEmployeeId: by.id, by: by.fullName,
      toEmployeeId: to.id, to: to.fullName,
      condition, note: note || null,
      accessories,
      signatureDataUrl: signature ?? undefined,
    };
    start(async () => {
      const action = isHandover ? markLoanPickedUp : markLoanReturned;
      const r = await action(loan.id, input);
      if (r.success) {
        toast.success(isHandover ? "บันทึกส่งมอบแล้ว" : "บันทึกรับคืนแล้ว");
        setOpen(false);
        router.refresh();
      } else {
        toast.error(r.error ?? "บันทึกไม่สำเร็จ");
      }
    });
  }

  function onPickFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append("file", file);
    setUploading(true);
    (async () => {
      const r = await uploadLoanAttachment(loan.id, fd, phase);
      if (r.ok) { toast.success("แนบรูปแล้ว"); router.refresh(); } else toast.error(r.error ?? "ผิดพลาด");
      setUploading(false);
      e.target.value = "";
    })();
  }

  function onRemoveFile(id: number) {
    start(async () => {
      const r = await removeLoanAttachment(id);
      if (r.ok) { toast.success("ลบรูปแล้ว"); router.refresh(); } else toast.error(r.error ?? "ผิดพลาด");
    });
  }

  return (
    <>
      {/* trigger เป็น ReactNode ที่ผู้เรียกกำหนดเอง (อาจเป็นข้อความ/ไอคอนเฉยๆ ไม่ใช่ <button>) — ครอบด้วย
          role/tabIndex/onKeyDown ให้เปิด dialog ผ่านคีย์บอร์ดได้เสมอโดยไม่ต้องรู้ว่า trigger คืออะไร */}
      <span role="button" tabIndex={0} onClick={() => setOpen(true)}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setOpen(true); } }}>
        {trigger}
      </span>
      <Dialog open={open} onOpenChange={(o) => { if (!pending) guardClose(o, setOpen); }}>
        {/* dvh ไม่ใช่ vh — บนมือถือ vh ไม่หักแถบเครื่องมือของเบราว์เซอร์ ปุ่มยืนยันจะหลุดจอ */}
        <DialogContent className={`${NX_DLG} max-h-[88dvh] max-w-lg overflow-y-auto`}>
          <DialogHeader>
            <DialogTitle>{title} · {loan.loanNo}</DialogTitle>
          </DialogHeader>
          <p className="-mt-2 text-xs text-muted-foreground">{loan.assetLabel}</p>

          <form onSubmit={submit} className="contents">
          <div className="grid gap-3">
            <FormErrorSummary ref={summaryRef} errors={errors} />

            <div className="grid grid-cols-2 gap-3">
              <Field label={byLabel} required error={errors.by} id="f-by">
                <EmployeeCombobox value={byEmp} onChange={setByEmp} search={searchItStaff} placeholder="เลือกเจ้าหน้าที่..." />
              </Field>
              <Field label={toLabel} required error={errors.to} id="f-to">
                <EmployeeCombobox value={toEmp} onChange={setToEmp} placeholder="เลือกพนักงาน..." />
              </Field>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label={`วันที่${isHandover ? "ส่งมอบ" : "รับคืน"}`}>
                <DatePicker value={at} onChange={setAt} />
              </Field>
              <Field label="สภาพเครื่อง">
                <Select value={condition} onChange={(e) => setCondition(e.target.value as LoanConditionGrade)}>
                  {(Object.entries(CONDITION_LABEL) as [LoanConditionGrade, string][]).map(([v, label]) => (
                    <option key={v} value={v}>{label}</option>
                  ))}
                </Select>
              </Field>
            </div>

            <Field
              label={L.accessoriesInput}
              error={errors.accessories}
              hint={isHandover ? "แก้เพิ่ม/ลบได้เฉพาะใบนี้ ไม่กระทบค่าตั้งต้นที่ตัวเครื่อง" : "ติ๊กออกถ้าไม่ได้คืน แล้วระบุเหตุผล"}
            >
              {isHandover ? (
                <LoanAccessoriesEditor
                  items={accessories.map((a) => a.name)}
                  onChange={(names) => setAccessories(names.map((name) => ({ name, included: true })))}
                />
              ) : (
                <LoanReturnChecklist items={accessories} onChange={setAccessories} />
              )}
            </Field>

            <Field label="หมายเหตุ" hint="ไม่บังคับ">
              <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} />
            </Field>

            <div>
              <p className="mb-1.5 text-sm font-medium text-foreground">รูปสภาพเครื่อง</p>
              <div className="flex flex-wrap gap-2">
                {loan.attachments.filter((a) => a.phase === phase).map((a) => {
                  const isPdf = a.contentType === "application/pdf";
                  return (
                    <div key={a.id} className="group relative">
                      <ImagePopupLink href={a.url} images={viewerImages(loan.attachments.filter((f) => f.phase === phase))} className="block h-16 w-16 overflow-hidden rounded-lg border border-border bg-muted">
                        {isPdf || !a.url
                          ? <div className="flex h-full w-full flex-col items-center justify-center gap-0.5 text-muted-foreground"><FileText className="h-4 w-4" aria-hidden="true" /><span className="text-2xs">{isPdf ? "PDF" : "ไฟล์"}</span></div>
                          /* ใช้ <img> โดยตั้งใจ ไม่ใช่ next/image — url เป็น signed URL ของ Supabase
                             ที่หมดอายุและเปลี่ยนทุกครั้งที่โหลดหน้า ตัว optimizer จะแคชตาม URL
                             ทำให้ได้ภาพที่ลิงก์หมดอายุแล้ว และต้องประกาศ remotePatterns เพิ่มโดยไม่ได้อะไรกลับมา */
                          // eslint-disable-next-line @next/next/no-img-element
                          : <img src={a.url} alt={a.fileName ?? "รูปสภาพเครื่อง"} className="h-full w-full object-cover" />}
                      </ImagePopupLink>
                      <button type="button" onClick={() => onRemoveFile(a.id)} disabled={pending} aria-label="ลบรูปนี้"
                        className="absolute -right-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full border border-border bg-card text-muted-foreground opacity-0 transition-opacity hover:text-destructive focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 group-hover:opacity-100 [@media(hover:none)]:opacity-100">
                        <X className="h-3 w-3" aria-hidden="true" />
                      </button>
                    </div>
                  );
                })}
                <label className="flex h-16 w-16 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-border text-muted-foreground transition-colors hover:text-foreground">
                  <input type="file" accept="image/*,application/pdf" className="hidden" onChange={onPickFile} disabled={uploading} />
                  {uploading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Paperclip className="h-4 w-4" aria-hidden="true" />}
                  <span className="text-2xs">แนบรูป</span>
                </label>
              </div>
            </div>

            <div>
              <p className="mb-1.5 text-sm font-medium text-foreground">ลายเซ็น{toLabel}</p>
              {signature ? (
                <div className="flex items-center gap-3 rounded-xl border border-primary/30 bg-primary/5 px-3 py-2">
                  {/* ลายเซ็นเป็น data URL จาก canvas — next/image ทำอะไรกับมันไม่ได้ */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {/* .signature-surface ไม่ใช่ bg-card — หมึกสีเข้มบนพื้นโปร่ง วางบนการ์ดโหมดมืดแล้วมองไม่เห็นเลย */}
                  <img src={signature} alt="ลายเซ็น" className="signature-surface h-12 w-28 shrink-0 rounded-lg border border-border object-contain" />
                  <span className="min-w-0 flex-1 text-xs text-primary">เซ็นแล้ว</span>
                  <button type="button" onClick={() => setSignature(null)} className="min-h-[44px] shrink-0 touch-manipulation text-xs text-muted-foreground hover:text-foreground sm:min-h-0">เซ็นใหม่</button>
                </div>
              ) : (
                <SignaturePad onSave={(v) => { setSignature(v); setSignaturePending(false); }} quietSave onPendingChange={setSignaturePending} />
              )}
              {errors.signature && <p id="f-signature" role="alert" tabIndex={-1} className="mt-1.5 text-xs text-destructive">{errors.signature}</p>}
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => guardClose(false, setOpen)} disabled={pending}>ยกเลิก</Button>
            <Button type="submit" variant="primary" loading={pending}>ยืนยัน{title}</Button>
          </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </>
  );
}
