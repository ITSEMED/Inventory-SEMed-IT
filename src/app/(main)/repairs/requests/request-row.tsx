"use client";

import { memo } from "react";
import { Badge } from "@/components/ui/badge";
import { cn, formatDate } from "@/lib/utils";
import { Clock, Paperclip, MapPin, Wrench } from "lucide-react";
import { PRIORITY_META, REPAIR_STATUS, isOpenish, type EditableStatus, type Row, type Staff } from "./shared";
import { useTicketLabels } from "./ticket-labels";
import { fmtRelDue } from "./list-logic";
import { StatusPill, AssigneePill } from "./row-selects";

/**
 * หัวตารางกับแถวต้องใช้ template เดียวกันเสมอ — export ไว้ใช้ร่วม
 * สัดส่วนเดิม (2.7/0.95/1.35/1.1/1.5/1.5/1.1) ออกแบบไว้ตอนตารางกว้างเต็มหน้า พอย้ายมาอยู่ในมุมมอง
 * master-detail เหลือแค่ ~1.15fr ของพื้นที่ (request-list.tsx) คอลัมน์ "สถานะ"/"ผู้รับผิดชอบ" ที่เป็นปุ่ม
 * dropdown (มีชื่อ+ไอคอน) เสี่ยงตัดคำ — ลดคอลัมน์ข้อความล้วนที่ตัดคำได้เนียนอยู่แล้ว (ประเภท/สถานที่/กำหนด)
 * ให้พื้นที่คอลัมน์ปุ่มสองอันนั้นแทน
 */
export const ROW_GRID = "grid grid-cols-[34px_2.4fr_0.7fr_1.2fr_0.9fr_1.6fr_1.7fr_1.0fr] items-center gap-3";

/** แถบความเร่งด่วนซ้ายมือ — สีชุดเดียวกับการ์ดบนบอร์ด (text-* ทำให้ currentColor เรืองแสงตรงสี) */
const PRIO_BAR: Record<string, string> = {
  high: "bg-red-500 text-red-500",
  medium: "bg-sky-500 text-sky-500",
  low: "bg-slate-400 text-slate-400",
};

interface Props {
  row: Row;
  staff: Staff[];
  nameOf: (email: string | null) => string | null;
  nowMs: number;
  busy: boolean;
  selected: boolean;
  onToggle: () => void;
  onOpen: () => void;
  onStatus: (s: EditableStatus) => void;
  onAssign: (email: string | null) => void;
}

function RequestRowInner({ row: r, staff, nameOf, nowMs, busy, selected, onToggle, onOpen, onStatus, onAssign }: Props) {
  const { priority: prioLabels } = useTicketLabels();
  const pm = PRIORITY_META[r.priority] ?? PRIORITY_META.medium;
  const attachments = r.attachments.filter(Boolean).length;
  const due = fmtRelDue(r.dueDate, nowMs, !isOpenish(r.status));
  const types = r.problemTypes;

  return (
    <div
      className={cn(ROW_GRID, "relative rounded-xl border-b border-border/50 px-3 py-3 transition-colors",
        selected ? "bg-primary/[0.06]" : "hover:bg-muted/40", busy && "pointer-events-none opacity-60")}
    >
      {/*
        ปุ่มโปร่งใสทับทั้งแถว = คลิกที่ไหนก็เปิดรายละเอียด และ Tab เข้าถึงได้
        โดยไม่ต้องซ้อน <button> ไว้ในของที่เป็นปุ่มอยู่แล้ว (ซึ่งผิดหลัก a11y)
        ตัวควบคุมจริงวางทับด้วย relative z-10
      */}
      <button type="button" data-request-card={r.id} onClick={onOpen}
        aria-label={`เปิดรายละเอียดคำร้อง ${r.requestNo}`}
        className="absolute inset-0 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/45" />

      {/* 1. เลือก */}
      <span className="relative z-10 flex items-center">
        <input type="checkbox" checked={selected} onChange={onToggle} aria-label={`เลือกคำร้อง ${r.requestNo}`}
          className="h-4 w-4 cursor-pointer rounded border-muted-foreground/40 accent-primary" />
      </span>

      {/* 2. คำร้อง / รายละเอียด */}
      <div className="pointer-events-none relative flex min-w-0 items-stretch gap-3">
        <span className={cn("w-[3px] shrink-0 rounded-full shadow-[0_0_8px_currentColor]", PRIO_BAR[r.priority] ?? PRIO_BAR.medium)} />
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="font-mono text-2xs text-primary">{r.requestNo}</span>
            <Badge className={cn("shrink-0", pm.className)}>{prioLabels[r.priority] ?? pm.short}</Badge>
            {r.overdue && (
              <span className="inline-flex shrink-0 items-center rounded-md border border-red-500/30 bg-red-500/10 px-1.5 text-2xs font-semibold text-red-600 dark:text-red-400">
                เกินกำหนด
              </span>
            )}
          </div>
          <div className="mt-0.5 truncate text-xs font-medium text-foreground">{r.description || "—"}</div>
          <div className="mt-0.5 flex items-center gap-2 truncate text-2xs text-muted-foreground/80">
            {attachments > 0 && <span className="inline-flex items-center gap-0.5"><Paperclip className="h-3 w-3" />{attachments}</span>}
            {r.convertedTicket && (
              <span className="inline-flex items-center gap-0.5 text-emerald-600 dark:text-emerald-400">
                <Wrench className="h-3 w-3" />{r.convertedTicket.ticketNo} · {REPAIR_STATUS[r.convertedTicket.status] ?? r.convertedTicket.status}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* 3. ประเภท */}
      <div className="pointer-events-none relative min-w-0">
        {types.length === 0 ? (
          <span className="text-2xs text-muted-foreground">—</span>
        ) : (
          <span className="inline-flex max-w-full items-center gap-1">
            {/* Badge เป็น flex item ของ span ข้างนอก — ไม่มี min-w-0 จะไม่ยอมหดตาม truncate เลย
                (ค่าเริ่มต้น min-width ของ flex item คือ auto ไม่ใช่ 0) ข้อความเลยโดนตัดดื้อๆ ไม่มี "…" */}
            <Badge variant="secondary" className="min-w-0 truncate">{types[0]}</Badge>
            {types.length > 1 && <span className="shrink-0 text-2xs text-muted-foreground">+{types.length - 1}</span>}
          </span>
        )}
      </div>

      {/* 4. ผู้แจ้ง */}
      <div className="pointer-events-none relative min-w-0">
        <div className="truncate text-xs text-foreground">{r.reporterName}</div>
        <div className="truncate text-2xs text-muted-foreground">
          {[r.departmentName, formatDate(r.createdAt)].filter(Boolean).join(" · ")}
        </div>
      </div>

      {/* 5. สถานที่ */}
      <div className="pointer-events-none relative min-w-0 truncate text-2xs text-muted-foreground">
        {r.location ? <span className="inline-flex items-center gap-0.5"><MapPin className="h-3 w-3 shrink-0" />{r.location}</span> : "—"}
      </div>

      {/* 6. สถานะ */}
      <div className="relative z-10 min-w-0">
        <StatusPill row={r} disabled={busy} onStatus={onStatus} />
      </div>

      {/* 7. ผู้รับผิดชอบ */}
      <div className="relative z-10 min-w-0">
        <AssigneePill row={r} staff={staff} nameOf={nameOf} disabled={busy} onAssign={onAssign} />
      </div>

      {/* 8. กำหนด */}
      <div className={cn("pointer-events-none relative inline-flex items-center gap-1.5 text-2xs font-semibold",
        due.overdue ? "text-red-600 dark:text-red-400" : isOpenish(r.status) ? "text-muted-foreground" : "text-muted-foreground/60")}>
        <Clock className="h-3 w-3 shrink-0" />{due.text}
      </div>
    </div>
  );
}

export const RequestRow = memo(RequestRowInner);
