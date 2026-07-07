"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { PackageCheck, XCircle, AlertTriangle, Paperclip, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { closeRepair, cancelRepair } from "@/lib/actions/repairs";
import { uploadRepairAttachment } from "@/lib/actions/media";

function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function RepairActions({ id, cost, receiverNames = [] }: { id: number; cost: number | null; receiverNames?: string[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [pending, start] = useTransition();
  const [resolution, setResolution] = useState("");
  const [finalCost, setFinalCost] = useState(cost != null ? String(cost) : "");
  const [returnedDate, setReturnedDate] = useState(todayISO());
  const [receivedBy, setReceivedBy] = useState("");
  const [receiptName, setReceiptName] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const listId = `receivers-${id}`;

  return (
    <div className="flex items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
      <Button variant="primary" size="sm" className="gap-1 text-xs" onClick={() => setOpen(true)}>
        <PackageCheck className="h-3.5 w-3.5" /> รับคืน
      </Button>
      <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-destructive"
        disabled={pending} title="ยกเลิกใบงาน"
        onClick={() => setConfirmCancel(true)}>
        <XCircle className="h-3.5 w-3.5" />
      </Button>

      {/* รับคืนจากซ่อม */}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>รับคืนจากซ่อม</DialogTitle></DialogHeader>
          <div className="grid gap-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1.5">
                <Label>วันที่รับคืนจริง</Label>
                <Input type="date" value={returnedDate} onChange={(e) => setReturnedDate(e.target.value)} />
              </div>
              <div className="grid gap-1.5">
                <Label>ผู้รับคืน</Label>
                <Input list={listId} value={receivedBy} onChange={(e) => setReceivedBy(e.target.value)} placeholder="เลือกหรือพิมพ์ชื่อ" />
                <datalist id={listId}>
                  {receiverNames.map((n) => <option key={n} value={n} />)}
                </datalist>
              </div>
            </div>
            <div className="grid gap-1.5">
              <Label>ค่าซ่อมจริง</Label>
              <Input type="number" value={finalCost} onChange={(e) => setFinalCost(e.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <Label>ผลการซ่อม</Label>
              <Textarea value={resolution} onChange={(e) => setResolution(e.target.value)} />
            </div>
            {/* แนบใบเสร็จ */}
            <div className="grid gap-1.5">
              <Label>แนบใบเสร็จ / รูปการซ่อม (ถ้ามี)</Label>
              <input ref={fileRef} type="file" accept="image/*,application/pdf" className="hidden"
                onChange={(e) => setReceiptName(e.target.files?.[0]?.name ?? "")} />
              <div className="flex items-center gap-2">
                <Button type="button" variant="outline" size="sm" className="gap-1 text-[11px]" onClick={() => fileRef.current?.click()}>
                  <Paperclip className="h-3 w-3" /> เลือกไฟล์
                </Button>
                <span className="truncate text-[11px] text-muted-foreground">{receiptName || "ยังไม่ได้เลือกไฟล์"}</span>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)} disabled={pending}>ยกเลิก</Button>
            <Button variant="primary" disabled={pending}
              onClick={() => start(async () => {
                const r = await closeRepair({ id, resolution: resolution || null, cost: finalCost ? Number(finalCost) : null, returnedDate: returnedDate || null, receivedBy: receivedBy || null });
                if (!r.ok) { toast.error(r.error ?? "ผิดพลาด"); return; }
                // อัปโหลดใบเสร็จ (ถ้าเลือกไฟล์)
                const file = fileRef.current?.files?.[0];
                if (file) {
                  const fd = new FormData();
                  fd.append("file", file);
                  const up = await uploadRepairAttachment(id, fd, "receipt");
                  if (!up.ok) toast.error(up.error ?? "แนบไฟล์ไม่สำเร็จ");
                }
                toast.success("รับคืนเรียบร้อย");
                setOpen(false);
                router.refresh();
              })}>
              {pending ? "กำลังบันทึก..." : "ยืนยันรับคืน"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ยืนยันยกเลิกใบงาน */}
      <Dialog open={confirmCancel} onOpenChange={setConfirmCancel}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="h-4 w-4" /> ยืนยันยกเลิกใบงาน
            </DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            เมื่อยกเลิกแล้ว ใบงานนี้จะ<strong className="text-foreground">ไม่ถูกนับเป็นค่าใช้จ่าย</strong> และจะ<strong className="text-foreground">ไม่แสดงในประวัติการซ่อมของเครื่อง</strong> ต้องการยกเลิกใช่หรือไม่?
          </p>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setConfirmCancel(false)} disabled={pending}>ไม่ยกเลิก</Button>
            <Button variant="destructive" disabled={pending}
              onClick={() => start(async () => {
                const r = await cancelRepair({ id });
                if (r.ok) { toast.success("ยกเลิกใบงานแล้ว"); setConfirmCancel(false); router.refresh(); }
                else toast.error(r.error ?? "ผิดพลาด");
              })}>
              {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <XCircle className="h-3.5 w-3.5" />} ยืนยันยกเลิก
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
