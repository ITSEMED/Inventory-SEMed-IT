"use client";

import { useState } from "react";
import { formatDate, formatDateTime } from "@/lib/utils";
import { HelpCircle, ChevronDown, ChevronUp } from "lucide-react";
import { MovementAttachments, type Attachment } from "./movement-attachments";
import { MOVEMENT_TYPE_LABEL, MOVEMENT_TYPE_ICON, MOVEMENT_TYPE_COLOR } from "@/lib/movement-type";
import type { MovementType } from "@prisma/client";

/** จำนวนรายการที่โชว์ก่อนพับ — เครื่องที่มีประวัติเคลื่อนไหวเยอะ (เบิก/คืน/ซ่อมถี่ๆ) จะได้ไม่ทำหน้ายาวจนต้องเลื่อนไม่รู้จบ */
const COLLAPSED_COUNT = 6;

export type MovementItem = {
  id: number;
  movementType: string;
  movementDate: string | Date;
  createdAt?: string | Date;
  toEmployee?: { fullName: string } | null;
  fromEmployee?: { fullName: string } | null;
  toDepartment?: { name: string } | null;
  toLocation?: string | null;
  documentNo?: string | null;
  notes?: string | null;
  performedByEmail?: string | null;
  attachments?: Attachment[];
};

export function MovementTimeline({ movements }: { movements: MovementItem[] }) {
  const [showAll, setShowAll] = useState(false);
  if (movements.length === 0) {
    return <p className="text-xs text-muted-foreground">ยังไม่มีประวัติการเคลื่อนไหว</p>;
  }
  const hiddenCount = movements.length - COLLAPSED_COUNT;
  const visible = showAll || hiddenCount <= 0 ? movements : movements.slice(0, COLLAPSED_COUNT);
  return (
    <>
    <ol className="relative space-y-4 border-l border-border pl-5">
      {visible.map((m) => {
        const key = m.movementType as MovementType;
        const meta = MOVEMENT_TYPE_LABEL[key]
          ? { label: MOVEMENT_TYPE_LABEL[key], icon: MOVEMENT_TYPE_ICON[key], color: MOVEMENT_TYPE_COLOR[key] }
          : { label: m.movementType, icon: HelpCircle, color: "text-muted-foreground" };
        const Icon = meta.icon;
        return (
          <li key={m.id} className="relative">
            <span className="absolute -left-[27px] flex h-5 w-5 items-center justify-center rounded-full border border-border bg-card">
              <Icon className={`h-3 w-3 ${meta.color}`} />
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-foreground">{meta.label}</span>
              <span className="text-xs text-muted-foreground">{m.createdAt ? formatDateTime(m.createdAt) : formatDate(m.movementDate)}</span>
              {m.documentNo && (
                <span className="rounded-md bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">{m.documentNo}</span>
              )}
            </div>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {m.movementType === "assign" && m.toEmployee && <>→ {m.toEmployee.fullName}</>}
              {m.movementType === "assign" && m.toDepartment && <> · {m.toDepartment.name}</>}
              {m.movementType === "return" && m.fromEmployee && <>คืนจาก {m.fromEmployee.fullName}</>}
              {m.toLocation && <> · {m.toLocation}</>}
            </p>
            {m.notes && <p className="mt-0.5 text-xs text-muted-foreground/80">{m.notes}</p>}
            {m.performedByEmail && (
              <p className="mt-0.5 text-xs text-muted-foreground/60">โดย {m.performedByEmail}</p>
            )}
            <MovementAttachments movementId={m.id} attachments={m.attachments ?? []} />
          </li>
        );
      })}
    </ol>
    {hiddenCount > 0 && (
      <button
        type="button"
        onClick={() => setShowAll((v) => !v)}
        className="mt-3 flex items-center gap-1 text-xs font-medium text-primary hover:underline"
      >
        {showAll ? <>แสดงน้อยลง <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" /></> : <>แสดงทั้งหมด ({movements.length}) <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" /></>}
      </button>
    )}
    </>
  );
}
