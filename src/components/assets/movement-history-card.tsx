"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { Card } from "@/components/ui/card";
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
}) {
  const [open, setOpen] = useState(true);
  const count = props.movements.length;

  return (
    <Card className="overflow-hidden p-0">
      <button
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center gap-3 p-5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
      >
        <h2 className="min-w-0 flex-1 font-manrope text-sm font-semibold">
          ประวัติเบิก-จ่าย / เคลื่อนไหว
          <span className="ml-1.5 font-normal tabular-nums text-muted-foreground">({count})</span>
        </h2>
        <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} aria-hidden="true" />
      </button>

      {open && (
        <div className="space-y-4 border-t border-border p-5 pt-4">
          <MovementTimeline
            movements={props.movements}
            canCorrect={props.canCorrect}
            canDelete={props.canDelete}
            departments={props.departments}
            locations={props.locations}
            assetId={props.assetId}
          />
        </div>
      )}
    </Card>
  );
}
