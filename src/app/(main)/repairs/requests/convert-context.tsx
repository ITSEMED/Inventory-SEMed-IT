"use client";

import { createContext, useContext } from "react";
import { Wrench } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Row } from "./shared";
import { useRequestWorkflow } from "./workflow";

/**
 * ทางเข้า "เปิดใบซ่อม" จากแถว/การ์ดบนกระดาน — RequestsInbox เป็นเจ้าของป็อปอัพ (ConvertToTicketDialog) ตัวเดียว
 * แถว/การ์ดแค่เรียก openConvert(row) ผ่าน context นี้ (ไม่ส่ง prop ลงผ่าน 3 ชั้นของ list/section)
 * ไม่มี provider (เช่น หน้าอื่นที่ใช้การ์ดชุดเดียวกัน) = ปุ่มไม่แสดง
 */
const ConvertCtx = createContext<((row: Row) => void) | null>(null);
export const ConvertProvider = ConvertCtx.Provider;
export function useConvertToTicket() { return useContext(ConvertCtx); }

/** ปุ่มเปิดใบซ่อม — เฉพาะกระดาน IT (ขั้น "ส่งซ่อมอยู่" ตั้งเองไม่ได้ = workflow.lockedStatus) และใบที่ยังไม่แปลง/ไม่ปิด */
export function ConvertButton({ row, className, label = "เปิดใบซ่อม" }: { row: Row; className?: string; label?: string }) {
  const open = useConvertToTicket();
  const wf = useRequestWorkflow();
  if (!open || wf.lockedStatus !== "converted" || row.convertedTicket || !wf.isOpenish(row.status)) return null;
  return (
    <button
      type="button"
      onClick={(e) => { e.stopPropagation(); open(row); }}
      aria-label={`เปิดใบซ่อมจากคำร้อง ${row.requestNo}`}
      className={cn(
        "inline-flex min-h-11 items-center justify-center gap-1 whitespace-nowrap rounded-lg border border-primary/35 bg-primary/10 px-2.5 text-xs font-medium text-primary transition-colors hover:bg-primary/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/45 sm:min-h-8",
        className,
      )}
    >
      <Wrench className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> {label}
    </button>
  );
}
