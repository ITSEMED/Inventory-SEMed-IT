"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { NX_DIALOG } from "@/components/design/design-actions";
import { focusFirstError } from "@/lib/focus-first-error";
import { copyPriceComparison } from "@/lib/actions/price-compare";

/**
 * คัดลอกใบเป็นใบใหม่ (เลขที่ใหม่ สถานะร่าง) — คัดลอกรายการและน้ำหนักคะแนนเสมอ
 * "พาร้านมาด้วย" พาเฉพาะชื่อร้าน แบบ VAT และเงื่อนไขชำระเงิน ช่องราคาว่าง (ราคาเก่าที่ติดมาจะถูกเข้าใจว่าเป็นราคาปัจจุบัน)
 * ผู้เรียก mount เฉพาะตอนเปิด
 */
export function CopySheetDialog({ source, onClose }: {
  source: { id: number; compareNo: string; title: string; itemCount: number; quoteCount: number };
  onClose: () => void;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const initialTitle = `${source.title} (สำเนา)`.slice(0, 200);
  const [title, setTitle] = useState(initialTitle);
  const [withVendors, setWithVendors] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const summaryRef = useRef<HTMLDivElement>(null);
  const { confirm, dialog: confirmDialog } = useConfirm();
  const guardClose = useUnsavedChangesGuard(title !== initialTitle || withVendors, confirm);

  function submit(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!title.trim()) errs.title = "กรอกชื่อเรื่องของใบใหม่";
    else if (title.trim().length > 200) errs.title = "ชื่อเรื่องยาวเกิน 200 ตัวอักษร";
    setErrors(errs);
    if (Object.keys(errs).length > 0) { focusFirstError(errs, { summaryRef }); return; }
    start(async () => {
      const r = await copyPriceComparison(source.id, { title, withVendors });
      if (!r.ok) { toast.error(r.error); return; }
      toast.success(`สร้างใบ ${r.compareNo} จาก ${source.compareNo} แล้ว`);
      onClose();
      router.push(`/tools/price-compare/${r.compareNo}`);
    });
  }

  return (
    <>
    <Dialog open onOpenChange={(o) => { if (!pending) guardClose(o, (x) => { if (!x) onClose(); }); }}>
      <DialogContent className={NX_DIALOG}>
        <DialogHeader>
          <DialogTitle>คัดลอกเป็นใบใหม่</DialogTitle>
          <DialogDescription>จาก {source.compareNo} · ใบใหม่ได้เลขที่ใหม่และเป็นใบร่าง ใบเดิมไม่เปลี่ยน</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-3">
          <FormErrorSummary ref={summaryRef} errors={errors} />
          <Field id="f-title" label="ชื่อเรื่องของใบใหม่" required error={errors.title}>
            <Input value={title} maxLength={200} onChange={(e) => { setTitle(e.target.value); setErrors({}); }} />
          </Field>
          <p className="text-xs text-muted-foreground">คัดลอกเสมอ: รายการ {source.itemCount} รายการ (ชื่อ จำนวน หน่วย ราคาที่เคยซื้อ) และน้ำหนักคะแนน</p>
          <label className={`flex min-h-11 items-start gap-3 rounded-xl border border-border px-3 py-2.5 text-sm ${source.quoteCount ? "cursor-pointer" : "text-muted-foreground"}`}>
            <input
              type="checkbox" checked={withVendors} disabled={source.quoteCount === 0} className="mt-0.5 h-4 w-4 shrink-0 accent-primary"
              onChange={(e) => setWithVendors(e.target.checked)}
            />
            <span className="min-w-0">
              <span className="block font-medium text-foreground">พาร้านมาด้วย {source.quoteCount} ร้าน</span>
              <span className="block text-xs text-muted-foreground">
                {source.quoteCount ? "เฉพาะชื่อร้าน แบบ VAT และเงื่อนไขชำระเงิน ช่องราคาว่างให้กรอกใหม่" : "ใบนี้ยังไม่มีใบเสนอราคา"}
              </span>
            </span>
          </label>
          <p className="text-xs text-muted-foreground">ไม่คัดลอก: ราคา ไฟล์แนบ เลขที่และวันที่ใบเสนอราคา วันยืนราคา คะแนนคุณภาพ ผู้ชนะและเหตุผล</p>
          <DialogFooter className="mt-1">
            <Button type="button" variant="ghost" disabled={pending} onClick={() => guardClose(false, (x) => { if (!x) onClose(); })}>ยกเลิก</Button>
            <Button type="submit" variant="primary" loading={pending}>สร้างใบใหม่</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
    {confirmDialog}
    </>
  );
}
