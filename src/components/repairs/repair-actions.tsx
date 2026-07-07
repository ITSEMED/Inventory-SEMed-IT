"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { PackageCheck, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { closeRepair, cancelRepair } from "@/lib/actions/repairs";

function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function RepairActions({ id, cost }: { id: number; cost: number | null }) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [resolution, setResolution] = useState("");
  const [finalCost, setFinalCost] = useState(cost != null ? String(cost) : "");
  const [returnedDate, setReturnedDate] = useState(todayISO());
  const [receivedBy, setReceivedBy] = useState("");

  return (
    <div className="flex items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
      <Button variant="primary" size="sm" className="gap-1 text-xs" onClick={() => setOpen(true)}>
        <PackageCheck className="h-3.5 w-3.5" /> รับคืน
      </Button>
      <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-destructive"
        disabled={pending}
        onClick={() => start(async () => {
          const r = await cancelRepair({ id });
          r.ok ? toast.success("ยกเลิกใบงานแล้ว") : toast.error(r.error ?? "ผิดพลาด");
        })}>
        <XCircle className="h-3.5 w-3.5" />
      </Button>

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
                <Input value={receivedBy} onChange={(e) => setReceivedBy(e.target.value)} placeholder="ชื่อผู้รับอุปกรณ์คืน" />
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
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)} disabled={pending}>ยกเลิก</Button>
            <Button variant="primary" disabled={pending}
              onClick={() => start(async () => {
                const r = await closeRepair({ id, resolution: resolution || null, cost: finalCost ? Number(finalCost) : null, returnedDate: returnedDate || null, receivedBy: receivedBy || null });
                if (r.ok) { toast.success("รับคืนเรียบร้อย"); setOpen(false); }
                else toast.error(r.error ?? "ผิดพลาด");
              })}>
              {pending ? "กำลังบันทึก..." : "ยืนยันรับคืน"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
