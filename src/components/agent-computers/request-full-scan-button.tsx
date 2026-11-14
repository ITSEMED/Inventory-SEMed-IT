"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { requestFullScan } from "@/lib/actions/agent-computers";
import { AGENT_HEARTBEAT_MINUTES } from "@/lib/agent-computers/thresholds.pure";

/**
 * ขอสแกนข้อมูลล่าสุดของเครื่องนี้เดี่ยวๆ — ไม่ใช่คำสั่ง remote ทันที แค่ตั้ง flag ให้เครื่องเห็นเองตอน
 * heartbeat รอบถัดไป (ทุก AGENT_HEARTBEAT_MINUTES นาที) แล้วสั่ง full-scan ทันทีในรอบนั้น (เว็บนี้ hosting บน Vercel
 * ไม่มีทางเชื่อมต่อเข้าไปสั่งเครื่องในเครือข่าย LAN ของโรงพยาบาลได้โดยตรง) — ดู requestFullScan
 */
export function RequestFullScanButton({ deviceId }: { deviceId: number }) {
  const [pending, start] = useTransition();

  function onClick() {
    start(async () => {
      const r = await requestFullScan(deviceId);
      if (!r.ok) { toast.error(r.error ?? "ขอสแกนไม่สำเร็จ"); return; }
      toast.success(`ตั้งค่าให้เครื่องนี้แล้ว — จะได้ข้อมูลใหม่ภายใน ~${AGENT_HEARTBEAT_MINUTES} นาที (รอบ heartbeat ถัดไป)`);
    });
  }

  return (
    <button type="button" className="nxag-btn" onClick={onClick} disabled={pending}>{pending ? "กำลังส่งคำขอ…" : "ขอสแกนข้อมูลล่าสุด"}</button>
  );
}
