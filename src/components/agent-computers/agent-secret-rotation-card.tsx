"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { KeyRound, RefreshCw } from "lucide-react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { formatDateTime } from "@/lib/utils";
import { rotateAgentSecretNow } from "@/lib/actions/agent-computers";

/**
 * สถานะ + ปุ่มหมุน secret กลางทันที — หมุนอัตโนมัติทุก 7 วันอยู่แล้ว (piggyback ใน cron/backup รายวัน)
 * ปุ่มนี้ไว้ใช้ตอนรู้ว่า secret หลุดจริง ไม่อยากรอรอบอัตโนมัติ
 */
export function AgentSecretRotationCard({ createdAt, nextRotationDue }: { createdAt: Date; nextRotationDue: Date }) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();

  function onConfirm() {
    start(async () => {
      const r = await rotateAgentSecretNow();
      if (!r.ok) { toast.error(r.error ?? "หมุน secret ไม่สำเร็จ"); return; }
      toast.success("หมุน secret กลางแล้ว — ดาวน์โหลด installer ใหม่ถ้าจะแจกไฟล์ให้เครื่องอื่นต่อ");
      setOpen(false);
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <KeyRound className="h-4 w-4" /> Secret กลาง (Agent Report Secret)
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <p className="text-muted-foreground">
          ใช้ยืนยันตัวตนเฉพาะตอนเครื่องยังไม่เคยติดต่อครั้งแรก/ถูกรีเซ็ต token — เครื่องที่ผูกสำเร็จแล้วใช้ token เฉพาะเครื่องของตัวเองแทน ไม่กระทบตอนหมุน
        </p>
        <div className="flex flex-wrap gap-4">
          <div>
            <p className="text-xs text-muted-foreground">สร้างเมื่อ</p>
            <p className="font-medium">{formatDateTime(createdAt)}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">หมุนอัตโนมัติรอบถัดไป</p>
            <p className="font-medium">{formatDateTime(nextRotationDue)} (ทุก 7 วัน)</p>
          </div>
        </div>
        <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setOpen(true)}>
          <RefreshCw className="h-3.5 w-3.5" /> หมุนตอนนี้เลย
        </Button>
      </CardContent>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title="หมุน secret กลางทันที?"
        description={
          <>
            <p>ใช้เมื่อสงสัยว่า secret หลุด (เช่น เผลอแชร์ไฟล์ installer ออกไปนอกองค์กร) ต้องการหมุนทันทีไม่รอรอบอัตโนมัติ 7 วัน</p>
            <p className="mt-2 text-xs">เครื่องที่ผูกสำเร็จแล้วไม่กระทบเลย — กระทบเฉพาะไฟล์ installer เก่าที่ยังไม่ได้ติดตั้ง (ต้องดาวน์โหลดใหม่) และ secret เก่าจะยังใช้ได้อีก 14 วัน (grace period) ก่อนหมดอายุจริง</p>
          </>
        }
        confirmLabel="หมุนเลย"
        pending={pending}
        onConfirm={onConfirm}
      />
    </Card>
  );
}
