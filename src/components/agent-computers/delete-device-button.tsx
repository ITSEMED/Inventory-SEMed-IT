"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { deleteAgentDevice } from "@/lib/actions/agent-computers";

/**
 * ลบเครื่องออกจากทะเบียนถาวร — ต่างจาก "ถอนการติดตั้ง agent บนเครื่อง" ที่ไม่ยิงอะไรมาบอกเว็บเลย
 * (ดูคอมเมนต์ที่ deleteAgentDevice) ใช้เมื่อเครื่องเลิกใช้งานจริงแล้วอยากเคลียร์ออกจากทะเบียน
 * ไม่ใช่แค่ปล่อยให้ค้างสถานะ "ออฟไลน์" ตลอดไป
 */
export function DeleteDeviceButton({ deviceId, hostname }: { deviceId: number; hostname: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();

  function onConfirm() {
    start(async () => {
      const r = await deleteAgentDevice(deviceId);
      if (!r.ok) { toast.error(r.error ?? "ลบไม่สำเร็จ"); return; }
      toast.success(`ลบเครื่อง "${hostname}" ออกจากทะเบียนแล้ว`);
      router.push("/agent-computers/devices");
    });
  }

  return (
    <>
      <Button variant="outline" size="sm" className="gap-1.5 text-xs text-destructive hover:bg-destructive/10" onClick={() => setOpen(true)}>
        <Trash2 className="h-3.5 w-3.5" /> ลบเครื่องนี้
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={`ลบเครื่อง "${hostname}" ออกจากทะเบียน?`}
        description={
          <>
            <p>ลบข้อมูลฮาร์ดแวร์/ซอฟต์แวร์/ประวัติทั้งหมดที่ agent เคยส่งมาของเครื่องนี้ถาวร — กู้คืนไม่ได้</p>
            <p className="mt-2 text-xs">ไม่กระทบทรัพย์สิน (Asset) ที่เคยผูกไว้กับเครื่องนี้ — แค่เลิกผูกเฉยๆ</p>
            <p className="mt-2 text-xs">ถ้าเครื่องนี้ยังลง agent อยู่และยังส่ง heartbeat เข้ามา จะถูกสร้างเป็นรายการใหม่อีกครั้งโดยอัตโนมัติ ควรถอนการติดตั้ง agent บนเครื่องก่อนลบที่นี่</p>
          </>
        }
        confirmLabel="ลบถาวร"
        pending={pending}
        onConfirm={onConfirm}
      />
    </>
  );
}
