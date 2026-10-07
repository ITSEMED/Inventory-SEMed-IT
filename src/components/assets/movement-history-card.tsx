"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { MovementTimeline, type MovementItem } from "./movement-timeline";

/**
 * ห่อ MovementTimeline ด้วยหัวข้อที่ยุบ/ขยายได้ทั้งการ์ด — ต่างจาก COLLAPSED_COUNT ภายใน
 * MovementTimeline เอง (ยุบแค่ "รายการ" หลัง 6 แถวแรก) จุดนี้ยุบ "ทั้ง section" กันเครื่องที่มี
 * ประวัติเบิก-จ่ายเยอะทำหน้ารายละเอียดยาวเกินไป — pattern เดียวกับ src/components/health/rule-group.tsx
 * default เปิดไว้ก่อน เพราะคนเข้าหน้านี้ส่วนใหญ่มาดูประวัติจริง ไม่ควรต้องกดเพิ่มทุกครั้ง
 */
export function MovementHistoryCard(props: {
  movements: MovementItem[];
  canCorrect?: boolean;
  canDelete?: boolean;
  departments?: { id: number; name: string }[];
  locations?: string[];
  assetId?: string;
  nowMs?: number;
}) {
  const [open, setOpen] = useState(true);
  const count = props.movements.length;

  // ธีม nx — หัวการ์ดเป็นปุ่มพับ (h2 > button ตาม DESIGN.md §15) · ไทม์ไลน์ข้างในยังเป็นคอมโพเนนต์ธีมเดิม
  return (
    <section className="nx-card nxai-sec" aria-label="สายการถือครอง">
      <h2 className="nxai-foldh">
        <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
          <span>สายการถือครอง</span>
          <small>{count === 0 ? "ยังไม่มีรายการ" : `${count} รายการ`}</small>
          <ChevronDown className={cn(open && "open")} aria-hidden="true" />
        </button>
      </h2>
      {open && (
        <MovementTimeline
          movements={props.movements}
          canCorrect={props.canCorrect}
          canDelete={props.canDelete}
          departments={props.departments}
          locations={props.locations}
          assetId={props.assetId}
          nowMs={props.nowMs}
        />
      )}
    </section>
  );
}
