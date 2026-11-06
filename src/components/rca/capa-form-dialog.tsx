"use client";

import { DatePicker } from "@/components/ui/date-picker";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Field } from "@/components/ui/field";
import { FormPanel } from "@/components/ui/form-panel";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { focusFirstError } from "@/lib/focus-first-error";
import { assessActionDraft } from "@/lib/rca/rca.pure";
import { CAPA_KIND_META } from "@/lib/rca/status";
import { saveCapaAction } from "@/lib/actions/rca";
import type { CapaKind } from "@prisma/client";
import { NX_DIALOG } from "@/components/design/design-actions";

export type CapaFormValue = {
  id?: number;
  kind: CapaKind;
  title: string;
  detail: string;
  addressesCause: string;
  ownerEmail: string;
  dueDateKey: string;
  successCriteria: string;
  verifyAfterDateKey: string;
};

const EMPTY: Omit<CapaFormValue, "ownerEmail"> = { kind: "corrective", title: "", detail: "", addressesCause: "", dueDateKey: "", successCriteria: "", verifyAfterDateKey: "" };

/** เพิ่ม/แก้มาตรการ — preventive บังคับเกณฑ์ว่า "ได้ผล" + วันตรวจผล · แก้กำหนดเสร็จต้องกรอกเหตุผล (เก็บประวัติเลื่อน) */
export function CapaFormDialog({ caseId, owners, meEmail, causes, initial, open, onOpenChange, trigger, presetCause }: {
  caseId: number;
  owners: { email: string; name: string }[];
  meEmail: string | null;
  causes: string[];
  initial?: CapaFormValue;
  open?: boolean;
  onOpenChange?: (o: boolean) => void;
  /** แสดงปุ่ม "เพิ่มมาตรการ" เอง (ใช้ตอนไม่ควบคุม open จากข้างนอก) */
  trigger?: boolean;
  /** เพิ่มมาตรการใหม่โดยเลือกสาเหตุข้อนี้ไว้ให้แล้ว (จากรายการ "สาเหตุที่ยังไม่มีมาตรการ") — ไม่มีผลเมื่อส่ง initial */
  presetCause?: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [selfOpen, setSelfOpen] = useState(false);
  const isOpen = open ?? selfOpen;
  const setOpen = onOpenChange ?? setSelfOpen;
  const defaultOwner = owners.find((o) => o.email.toLowerCase() === meEmail?.toLowerCase())?.email ?? owners[0]?.email ?? "";
  const base: CapaFormValue = initial ?? { ...EMPTY, ownerEmail: defaultOwner, addressesCause: (presetCause ?? "").slice(0, 300) };
  const [v, setV] = useState<CapaFormValue>(base);
  const [dueReason, setDueReason] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const summaryRef = useRef<HTMLDivElement>(null);
  const set = <K extends keyof CapaFormValue>(k: K, val: CapaFormValue[K]) => { setV((p) => ({ ...p, [k]: val })); setErrors((e) => ({ ...e, [k]: "" })); };

  const dirty = isOpen && (JSON.stringify(v) !== JSON.stringify(base) || dueReason !== "");
  const { confirm, dialog: confirmDialog } = useConfirm();
  const guardClose = useUnsavedChangesGuard(dirty, confirm);
  const dueChanged = !!initial && v.dueDateKey !== initial.dueDateKey;

  function reset() { setV(base); setDueReason(""); setErrors({}); }

  function submit(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    const draftErr = assessActionDraft({
      kind: v.kind, title: v.title, ownerEmail: v.ownerEmail, dueDateKey: v.dueDateKey || null,
      successCriteria: v.successCriteria, verifyAfterDateKey: v.verifyAfterDateKey || null,
    });
    if (draftErr) {
      // ผูกข้อความเข้ากับช่องที่ผิดเพื่อให้โฟกัส/โชว์ใต้ช่องถูกที่
      const key = !v.title.trim() ? "title" : !v.ownerEmail ? "ownerEmail" : !v.dueDateKey ? "dueDateKey"
        : v.kind === "preventive" && !v.successCriteria.trim() ? "successCriteria"
        : v.kind === "preventive" && !v.verifyAfterDateKey ? "verifyAfterDateKey" : "verifyAfterDateKey";
      errs[key] = draftErr;
    }
    if (dueChanged && !dueReason.trim()) errs.dueReason = "กรอกเหตุผลที่เลื่อนกำหนดเสร็จ";
    setErrors(errs);
    if (Object.keys(errs).length > 0) { focusFirstError(errs, { summaryRef }); return; }
    start(async () => {
      const r = await saveCapaAction(caseId, {
        kind: v.kind, title: v.title, detail: v.detail, addressesCause: v.addressesCause, ownerEmail: v.ownerEmail,
        dueDate: v.dueDateKey, successCriteria: v.successCriteria, verifyAfterDate: v.verifyAfterDateKey || null, dueChangeReason: dueReason,
      }, initial?.id);
      if (!r.ok) { toast.error(r.error); return; }
      toast.success(initial ? "บันทึกมาตรการแล้ว" : "เพิ่มมาตรการแล้ว");
      setOpen(false);
      if (!initial) setV({ ...EMPTY, ownerEmail: defaultOwner });
      setDueReason("");
      router.refresh();
    });
  }

  return (
    <>
      {trigger && (
        <button type="button" className="nxr-btn" onClick={() => { reset(); setOpen(true); }}>
          <Plus aria-hidden="true" />เพิ่มมาตรการ
        </button>
      )}
      <Dialog open={isOpen} onOpenChange={(o) => { if (!pending) guardClose(o, (x) => { setOpen(x); if (!x) reset(); }); }}>
        <DialogContent className={NX_DIALOG}>
          <DialogHeader>
            <DialogTitle>{initial ? "แก้ไขมาตรการ" : "เพิ่มมาตรการ"}</DialogTitle>
            <DialogDescription>{CAPA_KIND_META[v.kind].hint}</DialogDescription>
          </DialogHeader>
          <form onSubmit={submit} className="contents">
            <div className="grid gap-3">
              <FormErrorSummary ref={summaryRef} errors={errors} />
              <Field id="f-kind" label="ประเภทมาตรการ" required>
                <Select value={v.kind} onChange={(e) => set("kind", e.target.value as CapaKind)}>
                  {(Object.keys(CAPA_KIND_META) as CapaKind[]).map((k) => <option key={k} value={k}>{CAPA_KIND_META[k].label}</option>)}
                </Select>
              </Field>
              <Field id="f-title" label="มาตรการ" required error={errors.title}>
                <Input value={v.title} onChange={(e) => set("title", e.target.value)} maxLength={300} placeholder="เช่น เปลี่ยนแบตเตอรี่ UPS ทุกตัวในห้องเซิร์ฟเวอร์" />
              </Field>
              <Field id="f-addressesCause" label="แก้สาเหตุข้อไหน" hint="ไม่บังคับ — เลือกจากสาเหตุที่วิเคราะห์ไว้ หรือพิมพ์เอง">
                <Input value={v.addressesCause} onChange={(e) => set("addressesCause", e.target.value)} list="rca-causes" maxLength={300} />
                <datalist id="rca-causes">{causes.map((c) => <option key={c} value={c.slice(0, 300)} />)}</datalist>
              </Field>
              <Field id="f-detail" label="รายละเอียด" hint="ไม่บังคับ">
                <Textarea value={v.detail} onChange={(e) => set("detail", e.target.value)} rows={2} />
              </Field>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field id="f-ownerEmail" label="ผู้รับผิดชอบ" required error={errors.ownerEmail}>
                  <Select value={v.ownerEmail} onChange={(e) => set("ownerEmail", e.target.value)}>
                    {owners.map((o) => <option key={o.email} value={o.email}>{o.name}</option>)}
                  </Select>
                </Field>
                <Field id="f-dueDateKey" label="กำหนดเสร็จ" required error={errors.dueDateKey}>
                  <DatePicker value={v.dueDateKey} onChange={(nv: string) => set("dueDateKey", nv)} quick="future" />
                </Field>
              </div>
              {dueChanged && (
                <FormPanel tone="warm">
                  <Field id="f-dueReason" label="เหตุผลที่เลื่อนกำหนดเสร็จ" required error={errors.dueReason} hint="เก็บเป็นประวัติการเลื่อน — ผู้ตรวจ ISO ถามหากำหนดเดิมกับที่เลื่อน">
                    <Input value={dueReason} onChange={(e) => { setDueReason(e.target.value); setErrors((er) => ({ ...er, dueReason: "" })); }} />
                  </Field>
                </FormPanel>
              )}
              {v.kind === "preventive" && (
                <FormPanel tone="violet">
                  <Field id="f-successCriteria" label="เกณฑ์ที่ถือว่า &quot;ได้ผล&quot;" required error={errors.successCriteria} hint="เช่น ไม่เสียซ้ำใน 90 วัน · อุณหภูมิห้องไม่เกิน 27°C ตลอด 1 เดือน">
                    <Textarea value={v.successCriteria} onChange={(e) => set("successCriteria", e.target.value)} rows={2} />
                  </Field>
                  <Field id="f-verifyAfterDateKey" label="ตรวจผลได้ตั้งแต่วันที่" required error={errors.verifyAfterDateKey} hint="ต้องไม่ก่อนกำหนดเสร็จ — ตรวจก่อนวันนี้ได้แต่ต้องอธิบายเหตุผล">
                    <DatePicker value={v.verifyAfterDateKey} onChange={(nv: string) => set("verifyAfterDateKey", nv)} quick="future" />
                  </Field>
                </FormPanel>
              )}
            </div>
            <DialogFooter className="mt-4">
              <Button type="button" variant="ghost" onClick={() => guardClose(false, (x) => { setOpen(x); reset(); })} disabled={pending}>ยกเลิก</Button>
              <Button type="submit" variant="primary" loading={pending}>{initial ? "บันทึก" : "เพิ่มมาตรการ"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </>
  );
}
