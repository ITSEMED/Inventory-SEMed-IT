"use client";

import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";
import { useBusinessHours } from "@/components/business-hours-provider";
import { fmtRelDue, slaProgress } from "./list-logic";

/**
 * แถบ SLA คงเหลือ (ธีม nx) — ใช้ในการ์ดกระดาน แถวตาราง และหน้ารายละเอียดคำร้อง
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
  const bh = useBusinessHours();
  const due = fmtRelDue(dueIso, nowMs, closed, bh);
  const pct = closed ? 1 : slaProgress(startIso, dueIso, nowMs, bh);
  // นอกเวลาทำการนาฬิกาไม่เดิน — ต้องบอก ไม่งั้นแถบดูเหมือนค้าง (ผู้ใช้แจ้ง 2569-09-02)
  const showPause = !closed && due.outsideHours;

  // สีสื่อความเร่งด่วนซ้ำกับข้อความเสมอ ไม่ใช่สื่อด้วยสีอย่างเดียว
  const tone = closed ? "var(--nx-muted)" : due.overdue ? "var(--nx-crit)" : pct >= 0.75 ? "var(--nx-warn)" : "var(--nx-ok)";

  return (
    <div className={cn("nxr-sla", className)} style={{ "--p": `${pct * 100}%`, "--c": tone } as CSSProperties}>
      <span role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100}
        aria-valuenow={Math.round(pct * 100)} aria-valuetext={due.text}><i /></span>
      <em>
        <b>{due.text}</b>
        {showPause && (
          <span title="นอกเวลาทำการ นาฬิกา SLA ไม่เดิน — นับต่อเมื่อถึงเวลาทำการรอบถัดไป">
            <span className="nx-sr"> — นอกเวลาทำการ นาฬิกา SLA ไม่เดินอยู่ตอนนี้</span>
            <span aria-hidden="true"> · นอกเวลาทำการ</span>
          </span>
        )}
      </em>
    </div>
  );
}
