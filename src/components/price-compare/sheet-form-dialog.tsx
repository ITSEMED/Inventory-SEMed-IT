"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Field } from "@/components/ui/field";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { NX_DIALOG } from "@/components/design/design-actions";
import { focusFirstError } from "@/lib/focus-first-error";
import { createPriceComparison, updatePriceComparisonHeader } from "@/lib/actions/price-compare";

/**
 * สร้างใบเปรียบเทียบราคาใหม่ (ไม่ส่ง initial) หรือแก้หัวใบ (ส่ง initial) — กรอกแค่ชื่อเรื่อง + หมายเหตุ
 * รายการที่จะซื้อ/ใบเสนอราคาเพิ่มต่อในหน้าใบ · ผู้เรียก mount เฉพาะตอนเปิด (เปิดใหม่ = state ใหม่เสมอ) แล้วรับ onClose
 */
export function SheetFormDialog({ initial, onClose }: { initial?: { id: number; title: string; note: string | null }; onClose: () => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [title, setTitle] = useState(initial?.title ?? "");
  const [note, setNote] = useState(initial?.note ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const summaryRef = useRef<HTMLDivElement>(null);
  const { confirm, dialog: confirmDialog } = useConfirm();
  const dirty = title !== (initial?.title ?? "") || note !== (initial?.note ?? "");
  const guardClose = useUnsavedChangesGuard(dirty, confirm);

  function submit(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!title.trim()) errs.title = "กรอกชื่อเรื่อง เช่น จัดซื้อ Desktop PC ฝ่ายบัญชี";
    else if (title.trim().length > 200) errs.title = "ชื่อเรื่องยาวเกิน 200 ตัวอักษร";
    setErrors(errs);
    if (Object.keys(errs).length > 0) { focusFirstError(errs, { summaryRef }); return; }
    start(async () => {
      if (initial) {
        const r = await updatePriceComparisonHeader(initial.id, { title, note });
        if (!r.ok) { toast.error(r.error); return; }
        toast.success("บันทึกหัวใบแล้ว");
        onClose();
        router.refresh();
        return;
      }
      const r = await createPriceComparison({ title, note });
      if (!r.ok) { toast.error(r.error); return; }
      toast.success(`สร้างใบ ${r.compareNo} แล้ว`);
      onClose();
      router.push(`/tools/price-compare/${r.compareNo}`);
    });
  }

  return (
    <>
      <Dialog open onOpenChange={(o) => { if (!pending) guardClose(o, (x) => { if (!x) onClose(); }); }}>
        <DialogContent className={NX_DIALOG}>
          <DialogHeader>
            <DialogTitle>{initial ? "แก้ไขหัวใบ" : "สร้างใบเปรียบเทียบราคา"}</DialogTitle>
            <DialogDescription>
              {initial ? "ชื่อเรื่องและหมายเหตุที่จะขึ้นหัวใบพิมพ์" : "ตั้งชื่อเรื่องก่อน แล้วค่อยเพิ่มรายการที่จะซื้อและใบเสนอราคาของแต่ละร้านในหน้าถัดไป"}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submit} className="grid gap-3">
            <FormErrorSummary ref={summaryRef} errors={errors} />
            <Field id="f-title" label="ชื่อเรื่อง" required error={errors.title}>
              <Input
                value={title} maxLength={200} placeholder="เช่น จัดซื้อ Desktop PC ฝ่ายบัญชี…"
                onChange={(e) => { setTitle(e.target.value); setErrors((er) => ({ ...er, title: "" })); }}
              />
            </Field>
            <Field id="f-note" label="หมายเหตุ" hint="ไม่บังคับ — เหตุผล/ที่มาของการซื้อ ขึ้นบนใบพิมพ์">
              <Textarea value={note} rows={3} onChange={(e) => setNote(e.target.value)} />
            </Field>
            <DialogFooter className="mt-1">
              <Button type="button" variant="ghost" disabled={pending} onClick={() => guardClose(false, (x) => { if (!x) onClose(); })}>ยกเลิก</Button>
              <Button type="submit" variant="primary" loading={pending}>{initial ? "บันทึก" : "สร้างใบ"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </>
  );
}
