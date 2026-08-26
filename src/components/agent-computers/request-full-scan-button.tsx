"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { requestFullScan } from "@/lib/actions/agent-computers";

/**
 * ขอสแกนข้อมูลล่าสุดของเครื่องนี้เดี่ยวๆ — ไม่ใช่คำสั่ง remote ทันที แค่ตั้ง flag ให้เครื่องเห็นเองตอน
 * heartbeat รอบถัดไป (ทุก ~20 นาที) แล้วสั่ง full-scan ทันทีในรอบนั้น (เว็บนี้ hosting บน Vercel
 * ไม่มีทางเชื่อมต่อเข้าไปสั่งเครื่องในเครือข่าย LAN ของโรงพยาบาลได้โดยตรง) — ดู requestFullScan
 */
export function RequestFullScanButton({ deviceId }: { deviceId: number }) {
  const [pending, start] = useTransition();

  function onClick() {
    start(async () => {
      const r = await requestFullScan(deviceId);
      if (!r.ok) { toast.error(r.error ?? "ขอสแกนไม่สำเร็จ"); return; }
      toast.success("ตั้งค่าให้เครื่องนี้แล้ว — จะได้ข้อมูลใหม่ภายใน ~20 นาที (รอบ heartbeat ถัดไป)");
    });
  }

  return (
    <Button variant="outline" size="sm" className="gap-1.5 text-xs" onClick={onClick} disabled={pending}>
      <RefreshCw className={`h-3.5 w-3.5 ${pending ? "animate-spin" : ""}`} /> ขอสแกนข้อมูลล่าสุด
    </Button>
  );
}
