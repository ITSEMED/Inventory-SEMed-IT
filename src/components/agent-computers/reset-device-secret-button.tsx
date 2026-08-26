"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { KeyRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { resetAgentDeviceSecret } from "@/lib/actions/agent-computers";

/**
 * รีเซ็ต token เฉพาะเครื่อง — ใช้เมื่อเครื่องถูกลง Windows ใหม่/ล้างเครื่อง (ProgramData หายไปด้วย)
 * แล้วเชื่อมต่อไม่ได้อีก เพราะ AGENT_REPORT_SECRET กลางใช้แทน token เฉพาะเครื่องที่ graduate แล้วไม่ได้
 * (ดู verifyAgentAuth ใน src/lib/agent-computers/auth.ts) — กดแล้วรอบถัดไปที่เครื่องติดต่อมาด้วย
 * secret กลาง จะได้ token ใหม่ mint กลับไปให้อัตโนมัติ
 */
export function ResetDeviceSecretButton({ deviceId, hostname }: { deviceId: number; hostname: string }) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();

  function onConfirm() {
    start(async () => {
      const r = await resetAgentDeviceSecret(deviceId);
      if (!r.ok) { toast.error(r.error ?? "รีเซ็ตไม่สำเร็จ"); return; }
      toast.success(`รีเซ็ต token ของ "${hostname}" แล้ว — เครื่องจะได้ token ใหม่อัตโนมัติในรอบติดต่อถัดไป`);
      setOpen(false);
    });
  }

  return (
    <>
      <Button variant="outline" size="sm" className="gap-1.5 text-xs" onClick={() => setOpen(true)}>
        <KeyRound className="h-3.5 w-3.5" /> รีเซ็ต Token
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={`รีเซ็ต token ของ "${hostname}"?`}
        description={
          <>
            <p>ใช้เมื่อเครื่องนี้ถูกลง Windows ใหม่หรือล้างเครื่อง (ไฟล์ token เดิมหายไปด้วย) แล้วเครื่องไม่สามารถส่งข้อมูลเข้ามาได้อีก</p>
            <p className="mt-2 text-xs">หลังกดยืนยัน เครื่องจะเชื่อมต่อได้อีกครั้งด้วย secret กลางในรอบติดต่อถัดไป แล้วได้ token ใหม่ของตัวเองอัตโนมัติ</p>
          </>
        }
        confirmLabel="รีเซ็ต"
        pending={pending}
        onConfirm={onConfirm}
      />
    </>
  );
}
