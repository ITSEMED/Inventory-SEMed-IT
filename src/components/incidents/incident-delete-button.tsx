"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { usePrompt } from "@/components/ui/use-confirm";
import { deleteIncident } from "@/lib/actions/incidents";

/**
 * ปุ่มลบเหตุขัดข้อง (สำหรับรายการที่บันทึกผิด) — ต้องมีสิทธิ์ kpi:admin และกรอกเหตุผลเสมอ (action ตรวจซ้ำ)
 * ลบแบบซ่อน: รายการหายจากทะเบียน สถิติ รายงาน และ KPI M3 แต่ข้อมูลยังอยู่ในฐานข้อมูล · ข้อความในกล่องยืนยันเขียนจากสิ่งที่ deleteIncident() ทำจริง
 */
export function IncidentDeleteButton({ id, title, onDeleted }: { id: number; title: string; onDeleted: () => void }) {
  const [pending, start] = useTransition();
  const { prompt, dialog } = usePrompt();

  async function run() {
    // ถามเหตุผลให้จบก่อน แล้วค่อยเริ่ม transition (เปิดกล่องใน startTransition ปุ่มจะค้างเงียบ ๆ)
    const reason = await prompt({
      title: "ลบเหตุขัดข้องนี้?",
      description: (
        <>
          <b>{title}</b> จะหายจากทะเบียน สถิติ รายงาน และ KPI M3 ทันที ใช้เมื่อบันทึกผิดหรือบันทึกซ้ำ
          ตอนนี้ยังไม่มีหน้ากู้คืน ถ้าลบผิดต้องบันทึกใหม่
        </>
      ),
      label: "เหตุผลที่ลบ",
      placeholder: "เช่น บันทึกซ้ำกับเหตุ #7",
      confirmLabel: "ลบเหตุขัดข้อง",
    });
    if (reason == null) return;
    start(async () => {
      const r = await deleteIncident(id, reason);
      if (!r.success) { toast.error(r.error ?? "ลบไม่สำเร็จ"); return; }
      toast.success("ลบเหตุขัดข้องแล้ว");
      onDeleted();
    });
  }

  return (
    <>
      {dialog}
      <button type="button" className="nxr-btn del" disabled={pending} onClick={run}><Trash2 aria-hidden="true" />ลบ</button>
    </>
  );
}
