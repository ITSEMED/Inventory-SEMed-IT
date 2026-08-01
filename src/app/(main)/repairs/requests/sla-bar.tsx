"use client";

import { cn } from "@/lib/utils";
import { fmtRelDue, slaProgress } from "./list-logic";

/**
 * แถบ SLA คงเหลือ — ใช้ทั้งในแถวตาราง (request-row) และการ์ด SLA ในพาเนลขวา (request-detail-panel)
 *
 * ข้อมูลมาจาก row ที่มีอยู่แล้ว ไม่ต้องยิง query เพิ่ม: createdAt = จุดเริ่ม, dueDate = เส้นตาย
 * (row-mapper คิด dueDate = createdAt + slaHours[priority] มาให้ตั้งแต่ฝั่ง server)
 *
 * nowMs ต้องรับเข้ามา ห้ามเรียก Date.now() ในนี้ — ค่านั้นต่างกันระหว่าง server กับ client
 * แล้วจะ hydration mismatch ทันที (requests-inbox เดินนาฬิกาให้ทุก 60 วิอยู่แล้ว)
 */
export function SlaBar({ startIso, dueIso, nowMs, closed, label, className }: {
  startIso: string;
  dueIso: string;
  nowMs: number;
  /** งานที่จบแล้ว — ไม่นับ SLA ต่อ แสดงเป็นแถบจาง */
  closed: boolean;
  /** ป้ายกำกับสำหรับ screen reader เช่น "SLA แก้ไขเสร็จของคำร้อง RQ-xxx" */
  label: string;
  className?: string;
}) {
  const due = fmtRelDue(dueIso, nowMs, closed);
  const pct = closed ? 1 : slaProgress(startIso, dueIso, nowMs);

  // สีสื่อความเร่งด่วนซ้ำกับข้อความเสมอ ไม่ใช่สื่อด้วยสีอย่างเดียว (ข้อความ due.text อยู่ใต้แถบ)
  const tone = closed
    ? { bar: "bg-muted-foreground/30", text: "text-muted-foreground/60" }
    : due.overdue
      ? { bar: "bg-red-500", text: "text-red-600 dark:text-red-400" }
      : pct >= 0.75
        ? { bar: "bg-amber-500", text: "text-amber-600 dark:text-amber-400" }
        : { bar: "bg-emerald-500", text: "text-emerald-600 dark:text-emerald-400" };

  return (
    <div className={cn("min-w-0", className)}>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(pct * 100)}
        aria-valuetext={due.text}
        className="h-1.5 w-full overflow-hidden rounded-full bg-foreground/10"
      >
        <div className={cn("h-full rounded-full transition-[width] duration-500", tone.bar)} style={{ width: `${pct * 100}%` }} />
      </div>
      <p className={cn("mt-1 truncate whitespace-nowrap text-2xs font-semibold tabular-nums", tone.text)}>{due.text}</p>
    </div>
  );
}
