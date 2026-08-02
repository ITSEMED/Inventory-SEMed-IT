"use client";

import { useState } from "react";
import { formatDate, formatDateTime } from "@/lib/utils";
import { HelpCircle, ChevronDown, ChevronUp, Ban, PencilLine } from "lucide-react";
import { MovementAttachments, type Attachment } from "./movement-attachments";
import { CorrectMovementDialog } from "./correct-movement-dialog";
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
  /** รายการที่ถูกยกเลิก — ยังอยู่ในประวัติเสมอ (หลักฐาน ISO) แค่ไม่นับและไม่แสดงจนกว่าจะกดดู */
  voidedAt?: string | Date | null;
  voidedByEmail?: string | null;
  voidReason?: string | null;
  correctsMovementId?: number | null;
};

export function MovementTimeline({
  movements, canCorrect = false, departments = [],
}: {
  movements: MovementItem[];
  /** มีสิทธิ์ asset:write — ปุ่มแก้ไขโผล่เฉพาะคนที่ทำได้จริง */
  canCorrect?: boolean;
  departments?: { id: number; name: string }[];
}) {
  const [showAll, setShowAll] = useState(false);
  const [showVoided, setShowVoided] = useState(false);
  const [correcting, setCorrecting] = useState<MovementItem | null>(null);

  const voidedCount = movements.filter((m) => m.voidedAt).length;
  const live = movements.filter((m) => !m.voidedAt);
  const source = showVoided ? movements : live;

  if (movements.length === 0) {
    return <p className="text-xs text-muted-foreground">ยังไม่มีประวัติการเคลื่อนไหว</p>;
  }
  const hiddenCount = source.length - COLLAPSED_COUNT;
  const visible = showAll || hiddenCount <= 0 ? source : source.slice(0, COLLAPSED_COUNT);
  return (
    <>
    <ol className="relative space-y-4 border-l border-border pl-5">
      {visible.map((m) => {
        const voided = Boolean(m.voidedAt);
        const key = m.movementType as MovementType;
        const meta = MOVEMENT_TYPE_LABEL[key]
          ? { label: MOVEMENT_TYPE_LABEL[key], icon: MOVEMENT_TYPE_ICON[key], color: MOVEMENT_TYPE_COLOR[key] }
          : { label: m.movementType, icon: HelpCircle, color: "text-muted-foreground" };
        const Icon = meta.icon;
        return (
          <li key={m.id} className={`relative ${voided ? "opacity-60" : ""}`}>
            <span className="absolute -left-[27px] flex h-5 w-5 items-center justify-center rounded-full border border-border bg-card">
              {voided ? <Ban className="h-3 w-3 text-muted-foreground" aria-hidden="true" /> : <Icon className={`h-3 w-3 ${meta.color}`} />}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <span className={`text-xs font-semibold text-foreground ${voided ? "line-through" : ""}`}>{meta.label}</span>
              <span className="text-xs text-muted-foreground">{m.createdAt ? formatDateTime(m.createdAt) : formatDate(m.movementDate)}</span>
              {m.documentNo && (
                <span className="rounded-md bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">{m.documentNo}</span>
              )}
              {/* ป้ายกำกับด้วยคำ ไม่ใช่แค่จางลง — ต้องอ่านออกโดยไม่พึ่งสี (DESIGN.md §6) */}
              {voided && (
                <span className="rounded-md border border-border px-1.5 py-0.5 text-2xs font-medium text-muted-foreground">ยกเลิกแล้ว</span>
              )}
              {m.correctsMovementId != null && !voided && (
                <span className="rounded-md border border-primary/30 bg-primary/10 px-1.5 py-0.5 text-2xs font-medium text-primary">แก้ไขแล้ว</span>
              )}
              {canCorrect && !voided && (
                <button
                  type="button"
                  onClick={() => setCorrecting(m)}
                  aria-label={`แก้รายการ ${meta.label} วันที่ ${formatDate(m.movementDate)}`}
                  className="ml-auto inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-2xs font-medium text-muted-foreground transition-colors hover:bg-foreground/10 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                >
                  <PencilLine className="h-3 w-3" aria-hidden="true" /> แก้ไข
                </button>
              )}
            </div>
            {voided && (
              <p className="mt-0.5 text-xs text-muted-foreground">
                {m.voidReason ?? "ยกเลิกรายการ"}{m.voidedByEmail ? ` · โดย ${m.voidedByEmail}` : ""}
              </p>
            )}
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
    <div className="mt-3 flex flex-wrap items-center gap-4">
      {hiddenCount > 0 && (
        <button
          type="button"
          onClick={() => setShowAll((v) => !v)}
          className="flex items-center gap-1 text-xs font-medium text-primary hover:underline"
        >
          {showAll ? <>แสดงน้อยลง <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" /></> : <>แสดงทั้งหมด ({source.length}) <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" /></>}
        </button>
      )}
      {voidedCount > 0 && (
        <button
          type="button"
          onClick={() => setShowVoided((v) => !v)}
          aria-pressed={showVoided}
          className="flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground hover:underline"
        >
          <Ban className="h-3.5 w-3.5" aria-hidden="true" />
          {showVoided ? "ซ่อนรายการที่ยกเลิก" : `แสดงรายการที่ยกเลิก (${voidedCount})`}
        </button>
      )}
    </div>
    {canCorrect && (
      <CorrectMovementDialog movement={correcting} departments={departments} onOpenChange={(v) => { if (!v) setCorrecting(null); }} />
    )}
    </>
  );
}
