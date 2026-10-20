"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { NX_DIALOG } from "@/components/design/design-actions";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { openSession } from "@/lib/actions/stocktake";

/** solid = เป็นปุ่มหลักของหน้า (ใช้เมื่อไม่มีรอบเปิดอยู่) — ปุ่มใช้คลาสของธีม nx เพราะหน้าที่เรียกอยู่ใต้ .nasx
 *  currentFiscalYear = ปีงบประมาณไทยปัจจุบัน (พ.ศ.) คิดฝั่ง server ด้วย currentFiscalYearBE() เป็นค่าตั้งต้นให้กรอกน้อยที่สุด
 *  (เดิมคิดในไฟล์นี้เป็น ปี ค.ศ. + 543 ซึ่งผิดช่วง ต.ค.–ธ.ค. — ปีงบเริ่ม 1 ต.ค.) */
export function OpenSessionDialog({ solid = false, currentFiscalYear }: { solid?: boolean; currentFiscalYear: number }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [fiscalYear, setFiscalYear] = useState(String(currentFiscalYear));
  const [title, setTitle] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [fyError, setFyError] = useState<string | null>(null);

  const isDirty = open && (fiscalYear !== String(currentFiscalYear) || title !== "");
  const { confirm, dialog: confirmDialog } = useConfirm();
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const fy = Number(fiscalYear);
    if (!Number.isFinite(fy) || fy < 2500 || fy > 2700) {
      setFyError("ปีงบประมาณไม่ถูกต้อง — ใส่เป็น พ.ศ. เช่น 2569");
      return;
    }
    setFyError(null);
    setSubmitting(true);
    const res = await openSession({ fiscalYear: fy, title: title.trim() || null });
    setSubmitting(false);
    if (!res.ok || !res.sessionId) {
      toast.error(res.error ?? "เปิดรอบไม่สำเร็จ");
      return;
    }
    toast.success("เปิดรอบตรวจนับแล้ว");
    setOpen(false);
    router.push(`/stocktake/${res.sessionId}`);
  }

  return (
    <>
      <button type="button" className={`nxst-btn${solid ? " solid" : ""}`} onClick={() => setOpen(true)}>เปิดรอบใหม่</button>
      <Dialog open={open} onOpenChange={(v) => { if (!submitting) guardClose(v, setOpen); }}>
        <DialogContent className={`max-w-sm ${NX_DIALOG}`}>
          <DialogHeader>
            <DialogTitle>เปิดรอบตรวจนับใหม่</DialogTitle>
            <DialogDescription>ครอบคลุมทั้งองค์กรทุกอุปกรณ์ที่ใช้งาน/สำรองอยู่</DialogDescription>
          </DialogHeader>
          <form onSubmit={submit} className="contents">
            <div className="space-y-3">
              <Field label="ปีงบประมาณ (พ.ศ.)" required error={fyError ?? undefined}>
                <Input
                  inputMode="numeric"
                  value={fiscalYear}
                  onChange={(e) => setFiscalYear(e.target.value)}
                  placeholder="เช่น 2569"
                />
              </Field>
              <Field label="ชื่อรอบ (ไม่บังคับ)" hint="ปล่อยว่างได้ ระบบจะใช้ &ldquo;รอบตรวจนับปี…&rdquo; แทน">
                <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="เช่น รอบตรวจนับกลางปี" />
              </Field>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => guardClose(false, setOpen)} disabled={submitting}>ยกเลิก</Button>
              <Button type="submit" variant="primary" disabled={submitting} className="gap-1.5">
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                เปิดรอบ
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </>
  );
}
