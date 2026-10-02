"use client";

import { memo } from "react";
import { Badge } from "@/components/ui/badge";
import { cn, TH_TIME_ZONE } from "@/lib/utils";
import { Paperclip, MapPin, Wrench, Trash2, PauseCircle, ThumbsUp, MessageSquare } from "lucide-react";
import { PRIORITY_META, REPAIR_STATUS, priorityOriginTitle, type Row, type Staff } from "./shared";
import { useRequestWorkflow } from "./workflow";
import { useTicketLabels } from "./ticket-labels";
import { StatusPill, AssigneePill } from "./row-selects";
import { SlaBar } from "./sla-bar";
import { StreamBadge, streamNumberTone } from "./stream-badge";
import { ConvertButton } from "./convert-context";
import { DeclineButton } from "./decline-button";

/**
 * หัวตารางกับแถวต้องใช้ template เดียวกันเสมอ — export ไว้ใช้ร่วม
 *
 * ทุก track ที่ตัดคำได้ต้องเป็น minmax(0, …) ห้ามเขียน `1fr` เปล่า ๆ เด็ดขาด
 * เพราะ `1fr` = `minmax(auto, 1fr)` ซึ่งมีพื้นล่างเป็น min-content แปลว่าคอลัมน์
 * "หดได้แค่ถึงคำที่ยาวที่สุดในนั้น" แล้วหยุด ส่วนเกินไปวาดทับเซลล์ข้าง ๆ (grid ไม่ clip ให้)
 * นี่คือต้นเหตุจริงของอาการคอลัมน์ซ้อนทับเดิม ไม่ใช่แค่ badge ที่ shrink-0
 *
 * minmax(<px>, …) ใช้เฉพาะคอลัมน์ที่บีบต่ำกว่านั้นแล้วใช้งานไม่ได้จริง:
 * เลขคำร้อง (เป็นรหัสอ้างอิง ตัดแล้วหมดประโยชน์), dropdown pill สองอัน, badge "ปานกลาง", แถบ SLA
 * ที่เหลือ (อาการ / ผู้แจ้ง) ตัดด้วย … ได้โดยไม่เสียความหมาย จึงเป็น minmax(0, …)
 */
export const ROW_GRID =
  "grid grid-cols-[28px_minmax(124px,1.1fr)_minmax(0,2.1fr)_minmax(0,1.5fr)_minmax(80px,0.7fr)_minmax(100px,1.4fr)_minmax(108px,1.4fr)_minmax(96px,1.1fr)_136px_34px] items-center gap-2.5";

/** หัวคอลัมน์ของ ROW_GRID — ใช้ทั้งตารางหลักและตาราง "คำร้องใหม่" แยกบนสุด (new-requests-section.tsx)
 *  ต้องเป็น template เดียวกันเสมอ (ช่องสุดท้ายเว้นว่างไว้ให้ปุ่มลบ — มี aria-label เจาะจงอยู่แล้ว) */
export const HEAD = ["เลขที่คำร้อง", "อาการ / รายละเอียด", "ผู้แจ้ง / แผนก", "ความสำคัญ", "ผู้รับผิดชอบ", "สถานะ", "SLA คงเหลือ", "", ""];

interface Props {
  row: Row;
  staff: Staff[];
  nameOf: (email: string | null) => string | null;
  nowMs: number;
  busy: boolean;
  selected: boolean;
  onToggle: () => void;
  onOpen: () => void;
  onStatus: (s: string) => void;
  onAssign: (email: string | null) => void;
  onDelete: () => void;
}

/** เวลาที่แจ้ง — บรรทัดรองใต้เลขคำร้อง (วัน/เดือน + เวลา แบบสั้น) */
function fmtReported(iso: string) {
  return new Date(iso).toLocaleString("th-TH", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone: TH_TIME_ZONE });
}

function RequestRowInner({ row: r, staff, nameOf, nowMs, busy, selected, onToggle, onOpen, onStatus, onAssign, onDelete }: Props) {
  const { priority: prioLabels } = useTicketLabels();
  const wf = useRequestWorkflow();
  const pm = PRIORITY_META[r.priority] ?? PRIORITY_META.medium;
  const attachments = r.attachments.filter(Boolean).length;
  const closed = !wf.isOpenish(r.status);
  const types = r.problemTypes;

  return (
    // overflow-hidden = กันซ้ำรอยเดิม: ถ้ามีอะไรล้น track มันต้องถูก clip ไม่ใช่ไปวาดทับเซลล์ข้าง ๆ
    <div
      className={cn(ROW_GRID, "group/row relative overflow-hidden rounded-xl border-b border-border/50 px-3 py-3.5 transition-colors",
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

      {/* 2. เลขที่คำร้อง */}
      <div className="pointer-events-none relative min-w-0">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className={cn("truncate font-mono text-2xs", streamNumberTone(r.streamCode))} translate="no">{r.requestNo}</span>
          {!wf.singleStream && <StreamBadge code={r.streamCode} name={r.streamName} accent={r.streamAccent} />}
        </div>
        <div className="mt-0.5 truncate text-2xs tabular-nums text-muted-foreground">{fmtReported(r.createdAt)}</div>
      </div>

      {/* 3. อาการ / รายละเอียด */}
      <div className="pointer-events-none relative min-w-0">
        <div className="truncate text-xs font-medium text-foreground">{r.description || "—"}</div>
        <div className="mt-0.5 flex min-w-0 items-center gap-2 text-2xs text-muted-foreground">
          {types.length > 0 && (
            <span className="truncate">{types[0]}{types.length > 1 ? ` +${types.length - 1}` : ""}</span>
          )}
          {attachments > 0 && (
            <span className="inline-flex shrink-0 items-center gap-0.5"><Paperclip className="h-3 w-3" />{attachments}</span>
          )}
          {/* สัญญาณจากผู้แจ้ง (ดู request-card.tsx ว่าทำไมเช็ค status ไม่ใช่ closed/openish) */}
          {r.status !== "closed" && r.reporterConfirmedAt && (
            <span title="ผู้แจ้งยืนยันว่าใช้งานได้แล้ว" className="inline-flex shrink-0 items-center gap-0.5 font-medium text-primary">
              <ThumbsUp className="h-3 w-3" />ยืนยันแล้ว
            </span>
          )}
          {r.status !== "closed" && r.reporterRepliedAt && (
            <span title="ผู้แจ้งพิมพ์ตอบกลับจากหน้าติดตาม" className="inline-flex shrink-0 items-center gap-0.5 font-medium text-warm">
              <MessageSquare className="h-3 w-3" />ตอบกลับ
            </span>
          )}
          {r.convertedTicket && (
            // สีเดียวกับ request-card.tsx — รออะไหล่ต้องเด่นแยกจาก "กำลังซ่อมอยู่จริง" ให้สแกนแถวยาวๆ เจอ
            <span className={cn("inline-flex min-w-0 items-center gap-0.5", r.convertedTicket.status === "waiting_parts" ? "font-medium text-warm" : "text-primary")}>
              {r.convertedTicket.status === "waiting_parts" ? <PauseCircle className="h-3 w-3 shrink-0" /> : <Wrench className="h-3 w-3 shrink-0" />}
              <span className="truncate">{r.convertedTicket.ticketNo} · {REPAIR_STATUS[r.convertedTicket.status] ?? r.convertedTicket.status}</span>
            </span>
          )}
        </div>
      </div>

      {/* 4. ผู้แจ้ง / แผนก */}
      <div className="pointer-events-none relative min-w-0">
        <div className="truncate text-xs text-foreground">{r.reporterName}</div>
        <div className="mt-0.5 flex min-w-0 items-center gap-1 text-2xs text-muted-foreground">
          <span className="truncate">{r.departmentName ?? "ไม่ระบุแผนก"}</span>
          {r.location && (
            <>
              <MapPin className="h-3 w-3 shrink-0" />
              <span className="truncate">{r.location}</span>
            </>
          )}
        </div>
      </div>

      {/* 5. ความสำคัญ — มีคอลัมน์ของตัวเองแล้ว จึงไม่ต้องมีแถบสีซ้ายมือ/ข้อความซ้ำในเซลล์อื่นอีก */}
      <div className="pointer-events-none relative min-w-0">
        {/* ความสำคัญเป็นค่าที่ระบบคำนวณจากสองแกน (docs/adr/0018) — ติดจุดไว้เมื่อ IT ยังไม่ประเมิน
            โอกาสลาม เพราะแปลว่าใบนี้ยังเดินตามเสียงผู้แจ้งล้วน ๆ ยังไม่มีใครในทีมดูจริง */}
        <Badge className={cn("max-w-full truncate", pm.className)} title={priorityOriginTitle(r)}>
          {prioLabels[r.priority] ?? pm.short}
          {!r.urgency && <span aria-hidden className="ml-1 opacity-70">•</span>}
        </Badge>
      </div>

      {/* 6. ผู้รับผิดชอบ */}
      <div className="relative z-10 min-w-0">
        <AssigneePill row={r} staff={staff} nameOf={nameOf} disabled={busy} onAssign={onAssign} />
      </div>

      {/* 7. สถานะ */}
      <div className="relative z-10 min-w-0">
        <StatusPill row={r} disabled={busy} onStatus={onStatus} />
      </div>

      {/* 8. SLA คงเหลือ */}
      <div className="pointer-events-none relative min-w-0">
        <SlaBar startIso={r.createdAt} dueIso={r.dueDate} nowMs={nowMs} closed={closed}
          label={`SLA แก้ไขเสร็จของคำร้อง ${r.requestNo}`} />
      </div>

      {/* 9. เปิดใบซ่อม — ปุ่มเด่นทุกแถวที่ยังเปิดอยู่ (กระดาน IT) แถวอื่นเว้นช่องว่างให้เส้น grid ตรงกัน */}
      <div className="relative z-10 flex justify-end gap-1"><DeclineButton row={r} iconOnly className="w-8 px-0" /><ConvertButton row={r} /></div>

      {/* 10. ลบ — จาง ๆ ไว้จนกว่าจะ hover/โฟกัสแถว เพื่อไม่ให้ปุ่มทำลายข้อมูลเด่นกว่าเนื้อหา
             แต่ยังคลิกได้ตลอดและ Tab ถึงเสมอ (opacity ไม่ใช่ hidden)
             เดิมซ้อน text-muted-foreground/45 กับ opacity-60 คูณกันเหลือทึบจริงแค่ ~27% ผู้ใช้สายตาเลือน
             ที่ไม่ได้ hover จะมองไม่เห็นว่ามีปุ่มนี้อยู่เลย (critique 2569-08-20) — เหลือตัวหน่วงชั้นเดียว */}
      <div className="relative z-10 flex justify-end">
        <button
          type="button"
          onClick={onDelete}
          disabled={busy}
          aria-label={`ลบคำร้อง ${r.requestNo}`}
          title={`ลบคำร้อง ${r.requestNo}`}
          className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground opacity-70 transition-all hover:bg-destructive/10 hover:text-destructive hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive/50 group-hover/row:opacity-100 disabled:pointer-events-none disabled:opacity-30"
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

export const RequestRow = memo(RequestRowInner);
