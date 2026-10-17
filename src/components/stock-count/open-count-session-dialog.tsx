"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { openCountSession } from "@/lib/actions/stock-count";
import { NX_DLG } from "@/styles/nx-fonts";

export function OpenCountSessionDialog({ categories, presetCategoryId, triggerClassName, triggerLabel = "เปิดรอบนับใหม่", hideIcon }: {
  categories: { id: number; nameTh: string }[];
  /** เลือกหมวดนี้ไว้ให้ตอนเปิดหน้าต่าง (ปุ่ม "เปิดรอบ" ของการ์ดหมวด) */
  presetCategoryId?: number;
  /** ส่งมาเมื่อปุ่มอยู่ในหน้าธีม nx — วาดเป็น <button> ธรรมดาด้วยคลาสนี้ (reset ของ .nasx ล้างสไตล์ของ <Button> กลาง) */
  triggerClassName?: string;
  triggerLabel?: string;
  hideIcon?: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [categoryId, setCategoryId] = useState("");
  const [categoryError, setCategoryError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const { confirm, dialog: confirmDialog } = useConfirm();
  const preset = presetCategoryId != null ? String(presetCategoryId) : "";
  const guardClose = useUnsavedChangesGuard(open && categoryId !== preset, confirm);
  const openDialog = () => { setCategoryId(preset); setCategoryError(""); setOpen(true); };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!categoryId) {
      setCategoryError("กรุณาเลือกหมวดสินค้าก่อน");
      return;
    }
    setCategoryError("");
    setSubmitting(true);
    const res = await openCountSession({ categoryId: Number(categoryId) });
    setSubmitting(false);
    if (!res.ok || !res.sessionId) {
      toast.error(res.error ?? "เปิดรอบไม่สำเร็จ");
      return;
    }
    toast.success("เปิดรอบนับแล้ว");
    setOpen(false);
    router.push(`/stock/count/${res.sessionId}`);
  }

  return (
    <>
      {triggerClassName ? (
        <button type="button" className={triggerClassName} onClick={openDialog}>{!hideIcon && <Plus aria-hidden="true" />}{triggerLabel}</button>
      ) : (
        <Button variant="primary" className="gap-1.5 shrink-0" onClick={openDialog}>
          <Plus className="h-4 w-4" /> {triggerLabel}
        </Button>
      )}
      <Dialog open={open} onOpenChange={(v) => { if (!submitting) guardClose(v, setOpen); }}>
        <DialogContent className={`${NX_DLG} max-w-sm`}>
          <DialogHeader>
            <DialogTitle>เปิดรอบนับสต็อกใหม่</DialogTitle>
            <DialogDescription>เลือกหมวดสินค้าที่จะนับ — นับได้ทีละหมวดต่อรอบ</DialogDescription>
          </DialogHeader>
          <form onSubmit={submit} className="contents">
            <Field label="หมวดสินค้า" required error={categoryError}>
              <Select value={categoryId} onChange={(e) => { setCategoryId(e.target.value); if (categoryError) setCategoryError(""); }}>
                <option value="">— เลือกหมวด —</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>{c.nameTh}</option>
                ))}
              </Select>
            </Field>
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
