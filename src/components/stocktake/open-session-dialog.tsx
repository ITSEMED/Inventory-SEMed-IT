"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { openSession } from "@/lib/actions/stocktake";

// ปีงบประมาณไทยปัจจุบัน (พ.ศ.) — ใช้เป็นค่าตั้งต้นให้กรอกน้อยที่สุด ยังแก้เองได้
const CURRENT_FISCAL_YEAR = new Date().getFullYear() + 543;

export function OpenSessionDialog() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [fiscalYear, setFiscalYear] = useState(String(CURRENT_FISCAL_YEAR));
  const [title, setTitle] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function submit() {
    const fy = Number(fiscalYear);
    if (!Number.isFinite(fy) || fy < 2500 || fy > 2700) {
      toast.error("ปีงบประมาณไม่ถูกต้อง — ใส่เป็น พ.ศ. เช่น 2569");
      return;
    }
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
      <Button variant="primary" className="gap-1.5 shrink-0" onClick={() => setOpen(true)}>
        <Plus className="h-4 w-4" /> เปิดรอบใหม่
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>เปิดรอบตรวจนับใหม่</DialogTitle>
            <DialogDescription>ครอบคลุมทั้งองค์กรทุกอุปกรณ์ที่ใช้งาน/สำรองอยู่</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <Field label="ปีงบประมาณ (พ.ศ.)">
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
            <Button variant="outline" onClick={() => setOpen(false)} disabled={submitting}>ยกเลิก</Button>
            <Button variant="primary" onClick={submit} disabled={submitting} className="gap-1.5">
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              เปิดรอบ
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
