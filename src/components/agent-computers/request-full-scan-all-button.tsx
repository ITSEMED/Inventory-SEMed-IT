"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { requestFullScanAll } from "@/lib/actions/agent-computers";
import { AGENT_HEARTBEAT_MINUTES } from "@/lib/agent-computers/thresholds.pure";

/** ขอสแกนข้อมูลล่าสุดทุกเครื่องพร้อมกัน — เหตุผล/กลไกเดียวกับ RequestFullScanButton แค่ทำทีเดียวทั้งกอง */
export function RequestFullScanAllButton({ nx = false }: { /** หน้าในธีม nx: ปุ่มแคปซูลของธีม (ปุ่มกลางถูก reset ของ .nasx ล้างกรอบ) */ nx?: boolean }) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();

  function onConfirm() {
    start(async () => {
      const r = await requestFullScanAll();
      if (!r.ok) { toast.error(r.error ?? "ขอสแกนไม่สำเร็จ"); return; }
      toast.success(`ตั้งค่าให้ ${r.count} เครื่องแล้ว — จะได้ข้อมูลใหม่ภายใน ~${AGENT_HEARTBEAT_MINUTES} นาที (รอบ heartbeat ถัดไปของแต่ละเครื่อง)`);
      setOpen(false);
    });
  }

  return (
    <>
      {nx ? (
        <button type="button" className="nxag-btn" onClick={() => setOpen(true)}>ขอสแกนข้อมูลล่าสุดทุกเครื่อง</button>
      ) : (
        <Button variant="outline" size="sm" className="gap-1.5 text-xs" onClick={() => setOpen(true)}>
          <RefreshCw className="h-3.5 w-3.5" /> ขอสแกนข้อมูลล่าสุดทุกเครื่อง
        </Button>
      )}
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title="ขอสแกนข้อมูลล่าสุดทุกเครื่อง?"
        description={
          <>
            <p>ตั้งค่าให้ทุกเครื่องที่ลง agent อยู่สแกนข้อมูลเต็มรูปแบบในรอบ heartbeat ถัดไปของตัวเอง (แทนที่จะรอรอบ 3am)</p>
            <p className="mt-2 text-xs">แต่ละเครื่องได้ข้อมูลใหม่ภายใน ~{AGENT_HEARTBEAT_MINUTES} นาทีนับจาก heartbeat ถัดไปของเครื่องนั้นเอง — ไม่ใช่พร้อมกันทันที</p>
          </>
        }
        confirmLabel="ขอสแกนทุกเครื่อง"
        pending={pending}
        onConfirm={onConfirm}
      />
    </>
  );
}
