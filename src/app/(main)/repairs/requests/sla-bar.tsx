"use client";

import { cn } from "@/lib/utils";
import { useBusinessHours } from "@/components/business-hours-provider";
import { fmtRelDue, slaProgress } from "./list-logic";
import { PauseCircle } from "lucide-react";

/**
 * แถบ SLA คงเหลือ — ใช้ทั้งในแถวตาราง (request-row) และการ์ด SLA ในพาเนลขวา (request-detail-panel)
 *
 * ข้อมูลมาจาก row ที่มีอยู่แล้ว ไม่ต้องยิง query เพิ่ม: createdAt = จุดเริ่ม, dueDate = เส้นตาย
 * (row-mapper คิด dueDate = createdAt + SLA(นาทีทำการ)[priority] มาให้ตั้งแต่ฝั่ง server)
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
  // เวลาทำการมาจาก provider ที่ครอบหน้าอยู่ — ต้องเป็นค่าชุดเดียวกับที่ server ใช้คิดเส้นตาย
  // ไม่งั้นแถบจะบอก "เหลือ 30 นาที" ตอน 18:00 ทั้งที่นาฬิกาจะเดินต่อ 08:00 วันรุ่งขึ้น
  const bh = useBusinessHours();
  const due = fmtRelDue(dueIso, nowMs, closed, bh);
  const pct = closed ? 1 : slaProgress(startIso, dueIso, nowMs, bh);
  // ผู้ใช้แจ้งว่าแถบดูเหมือน "ค้าง"/"ไม่ real time" ตอนแจ้งปัญหาใกล้เลิกงาน (2569-09-02) — เวลาที่
  // เหลือไม่ได้ผิด แค่ไม่มีอะไรบอกว่านาฬิกาหยุดเดินอยู่จริง ๆ เพราะนอกเวลาทำการ ป้ายนี้ปิดช่องว่างนั้น
  const showPause = !closed && due.outsideHours;

  // สีสื่อความเร่งด่วนซ้ำกับข้อความเสมอ ไม่ใช่สื่อด้วยสีอย่างเดียว (ข้อความ due.text อยู่ใต้แถบ)
  const tone = closed
    ? { bar: "bg-muted-foreground/30", text: "text-muted-foreground" }
    : due.overdue
      ? { bar: "bg-destructive", text: "text-destructive" }
      : pct >= 0.75
        ? { bar: "bg-warm", text: "text-warm" }
        : { bar: "bg-primary", text: "text-primary" };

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
      <p className={cn("mt-1 flex items-center gap-1 truncate whitespace-nowrap text-2xs font-semibold tabular-nums", tone.text)}>
        {due.text}
        {showPause && (
          <span className="inline-flex items-center gap-0.5 font-normal text-muted-foreground" title="นอกเวลาทำการ นาฬิกา SLA ไม่เดิน — นับต่อเมื่อถึงเวลาทำการรอบถัดไป">
            <PauseCircle className="h-3 w-3" aria-hidden="true" />
            <span className="sr-only"> — นอกเวลาทำการ นาฬิกา SLA ไม่เดินอยู่ตอนนี้</span>
            <span aria-hidden="true">นอกเวลาทำการ</span>
          </span>
        )}
      </p>
    </div>
  );
}
