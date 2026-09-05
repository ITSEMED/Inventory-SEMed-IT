import { cn } from "@/lib/utils";
import { CheckCircle2 } from "lucide-react";
import { PUBLIC_SERVICES, type ServiceKey } from "@/lib/public-services";

/**
 * ชิปไอคอน "ส่งสำเร็จ" (CheckCircle2 ในวงกลมสีบริการ) — ส่วนเดียวของหน้าจอสำเร็จที่เหมือนกันเป๊ะ
 * ทั้ง 5 ฟอร์ม ส่วนที่เหลือของแต่ละหน้า (กล่องรหัสติดตาม/คำเตือนแนบรูป/ฯลฯ) ต่างกันไปตามฟอร์ม และมี
 * กล่องที่ความหมายผูกกับสีตายตัว (คำเตือน warm ที่ loan-request-form.tsx, error destructive ที่
 * loan/procurement) ปนอยู่ในไฟล์เดียวกัน — ตั้งใจไม่ยุบรวมทั้งบล็อกความสำเร็จเป็นคอมโพเนนต์เดียว
 * เพื่อไม่เผลอไปแตะกล่องเหล่านั้นด้วย find/replace (ดู RISK-5 ในแผน 2569-09-05)
 */
export function ServiceSuccessIcon({ service }: { service: ServiceKey }) {
  const { skin } = PUBLIC_SERVICES[service];
  return (
    <div className={cn("flex h-16 w-16 items-center justify-center rounded-2xl border", skin.chip)}>
      <CheckCircle2 className={cn("h-8 w-8", skin.text)} aria-hidden="true" />
    </div>
  );
}
