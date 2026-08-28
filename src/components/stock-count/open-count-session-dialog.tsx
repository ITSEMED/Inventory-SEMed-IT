"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { openCountSession } from "@/lib/actions/stock-count";

export function OpenCountSessionDialog({ categories }: { categories: { id: number; nameTh: string }[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [categoryId, setCategoryId] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!categoryId) {
      toast.error("เลือกหมวดสินค้าก่อน");
      return;
    }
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
      <Button variant="primary" className="gap-1.5 shrink-0" onClick={() => setOpen(true)}>
        <Plus className="h-4 w-4" /> เปิดรอบนับใหม่
      </Button>
      <Dialog open={open} onOpenChange={(v) => { if (!submitting) setOpen(v); }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>เปิดรอบนับสต็อกใหม่</DialogTitle>
            <DialogDescription>เลือกหมวดสินค้าที่จะนับ — นับได้ทีละหมวดต่อรอบ</DialogDescription>
          </DialogHeader>
          <form onSubmit={submit} className="contents">
            <Field label="หมวดสินค้า">
              <Select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                <option value="">— เลือกหมวด —</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>{c.nameTh}</option>
                ))}
              </Select>
            </Field>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={submitting}>ยกเลิก</Button>
              <Button type="submit" variant="primary" disabled={submitting} className="gap-1.5">
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                เปิดรอบ
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
