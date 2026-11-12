"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { uploadStockItemImage } from "@/lib/actions/stock";
import { cn } from "@/lib/utils";
import { NX_DIALOG } from "@/components/design/design-actions";
import { StockImagePicker, takeStockImage } from "./stock-identity-fields";
import "@/components/pm/nx-pm-dialogs.css";
import "@/components/procurement/nx-procurement-dialogs.css";

export type StockImageTarget = { id: number; brand: string | null; name: string; model: string | null; imageSrc: string | null };

/** หน้าต่างใส่/เปลี่ยนรูปจากหน้าคลัง (docs/mockups/stock-complete.html ข้อ 2) — เปิดจากกรอบเส้นประหน้าแถว
 *  ป้าย "+ รูป" หรือเมนู ⋯ "ใส่รูป/เปลี่ยนรูป" · บันทึกแล้วอัปโหลดทันที (ไม่ต้องผ่านฟอร์มแก้ไขทั้งชุด)
 *  วาดครั้งเดียวที่ระดับหน้า ไม่ใช่ใต้เมนู (หน้าต่างใต้ DropdownMenuContent ถูกถอดตอนเมนูปิด) */
export function StockImageDialog({ target, onClose }: { target: StockImageTarget | null; onClose: () => void }) {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [forId, setForId] = useState<number | null>(null);
  // เปลี่ยนรายการ = ล้างรูปที่เลือกค้างไว้ของรายการก่อน
  if ((target?.id ?? null) !== forId) { setForId(target?.id ?? null); setFile(null); setErr(null); }

  function close(v: boolean) { if (!v && !pending) onClose(); }

  function save() {
    if (!target) return;
    if (!file) { setErr("ยังไม่ได้เลือกรูป"); return; }
    start(async () => {
      const fd = new FormData();
      fd.append("file", file);
      const res = await uploadStockItemImage(target.id, fd);
      if (res.ok) { toast.success(target.imageSrc ? "เปลี่ยนรูปแล้ว" : "ใส่รูปแล้ว"); onClose(); router.refresh(); }
      else setErr(res.error ?? "อัปโหลดไม่สำเร็จ");
    });
  }

  return (
    <Dialog open={!!target} onOpenChange={close}>
      <DialogContent className={cn(NX_DIALOG, "nxpw nxqd max-w-[480px]")}
        onPaste={(e) => { const r = takeStockImage(e.clipboardData.files?.[0]); if (r) { if (r.file) { setFile(r.file); setErr(null); } else setErr(r.error); } }}>
        <DialogHeader>
          <DialogTitle>{target?.imageSrc ? "เปลี่ยนรูปอุปกรณ์" : "ใส่รูปอุปกรณ์"}</DialogTitle>
          <DialogDescription>
            {target && <><b className="font-bold text-foreground">{target.brand || "ไม่ระบุยี่ห้อ"}</b> · {target.name}{target.model ? ` · ${target.model}` : ""}</>}
          </DialogDescription>
        </DialogHeader>
        <StockImagePicker file={file} onChange={(f) => { setFile(f); setErr(null); }} currentSrc={target?.imageSrc ?? null}
          pendingNote="จะอัปโหลดเมื่อกดบันทึกรูป" optional={false} />
        {err && <p className="text-[13px] text-destructive" role="alert">{err}</p>}
        <div className="nxpw-foot">
          <div className="nxpw-out"><span>PNG JPG WebP · ไม่เกิน 2MB</span></div>
          <div className="nxpw-acts">
            <Button type="button" variant="outline" onClick={onClose} disabled={pending}>ยกเลิก</Button>
            <Button type="button" variant="primary" loading={pending} onClick={save}>บันทึกรูป</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
