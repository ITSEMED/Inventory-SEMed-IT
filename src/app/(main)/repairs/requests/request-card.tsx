"use client";

import { ConvertButton } from "./convert-context";
import { DeclineButton } from "./decline-button";
import { Badge } from "@/components/ui/badge";
import { Select } from "@/components/ui/select";
import { cn, formatDate } from "@/lib/utils";
import { Paperclip, MapPin, UserCircle2, ChevronRight, Wrench, PauseCircle, ThumbsUp, MessageSquare, CalendarClock } from "lucide-react";
import { KanbanCard } from "@/components/kanban/kanban-board";
import { PRIORITY_META, REPAIR_STATUS, STATUS_META, priorityOriginTitle, type Row, type Staff } from "./shared";
import { useRequestWorkflow } from "./workflow";
import { useTicketLabels } from "./ticket-labels";
import { StreamStrip, streamNumberTone } from "./stream-badge";
import { SlaBar } from "./sla-bar";

interface Props {
  row: Row;
  staff: Staff[];
  nameOf: (email: string | null) => string | null;
  /** นาฬิกาเดินสำหรับหลอด SLA — มาจาก RequestsInbox (เดินทุก 60 วิ) ห้ามเรียก Date.now() เอง กัน
   *  hydration mismatch (ดูคอมเมนต์ใน sla-bar.tsx) */
  nowMs: number;
  busy: boolean;
  onOpen: () => void;
  onStatus: (status: string) => void;
  onAssign: (email: string | null) => void;
  /** โหมดรายการ: แสดงรายละเอียดมากขึ้น เพราะมีพื้นที่กว้าง */
  wide?: boolean;
}

export function RequestCard({ row: r, staff, nameOf, nowMs, busy, onOpen, onStatus, onAssign, wide }: Props) {
  const { priority: prioLabels, status: statusLabels } = useTicketLabels();
  const wf = useRequestWorkflow();
  const pm = PRIORITY_META[r.priority] ?? PRIORITY_META.medium;
  const sm = STATUS_META[r.status] ?? STATUS_META.new;
  const prioLabel = prioLabels[r.priority] ?? pm.short;
  const statusLabel = (k: string) => statusLabels[k] ?? STATUS_META[k]?.label ?? k;
  const attachments = r.attachments.filter(Boolean) as string[];
  const assignee = nameOf(r.assignedToEmail);
  const open = wf.isOpenish(r.status);
  // ลากได้ทุกการ์ดยกเว้นสถานะที่ตั้งเองไม่ได้ (IT: แปลงเป็นใบซ่อมแล้ว — สอดคล้องกับ Select ที่ถูก disable)
  const locked = wf.lockedStatus !== null && r.status === wf.lockedStatus;
  const canDrag = !locked;

  return (
    <KanbanCard
      dragId={canDrag ? r.id : undefined}
      accentBar={r.priority === "high" ? "bg-destructive" : r.priority === "medium" ? "bg-violet" : "bg-muted-foreground/60"}
      topBanner={wf.singleStream ? undefined : <StreamStrip code={r.streamCode} name={r.streamName} accent={r.streamAccent} />}
      busy={busy}
      overdue={r.overdue}
      dimmed={!open}
      onOpen={onOpen}
      ariaLabel={`เปิดรายละเอียดคำร้อง ${r.requestNo}`}
      footer={<div className="flex w-full flex-col gap-1.5">
        <div className="flex items-center gap-1.5">
        <Select
          value={r.status}
          // ปิด (closed) ด้วย เหมือน Select มอบหมายด้านล่าง — เคสที่ปิดแล้วต้องเปิดใหม่ผ่านหน้ารายละเอียด
          // (ปุ่ม "เปิดเคสใหม่" โดยเฉพาะ) ไม่ใช่เลือกสถานะจากการ์ดตรงๆ กันเลือกพลาดจากมุมมองรายการ/บอร์ด
          disabled={busy || locked || r.status === "closed"}
          onChange={(e) => onStatus(e.target.value)}
          aria-label={`สถานะคำร้อง ${r.requestNo}`}
          className="h-11 min-w-0 flex-1 text-xs sm:h-8"
        >
          {wf.editableStatuses.map((s) => <option key={s} value={s}>{statusLabel(s)}</option>)}
          {locked && <option value={r.status}>{statusLabel(r.status)}</option>}
        </Select>
        <Select
          value={r.assignedToEmail ?? ""}
          disabled={busy || r.status === "closed"}
          onChange={(e) => onAssign(e.target.value || null)}
          aria-label={`มอบหมายผู้รับผิดชอบ ${r.requestNo}`}
          className="h-11 min-w-0 flex-1 text-xs sm:h-8"
        >
          <option value="">— มอบหมาย —</option>
          {staff.map((s) => s.email && <option key={s.email} value={s.email}>{s.fullName ?? s.email}</option>)}
        </Select>
        </div>
        {/* ปุ่มแยกเป็นแถวของตัวเอง — ไม่แตะ Select สถานะ/ผู้รับผิดชอบด้านบน */}
        <div className="flex gap-2"><ConvertButton row={r} className="flex-1" /><DeclineButton row={r} className="flex-1" /></div>
      </div>}
    >
      {/* เลขที่ใบต้อง min-w-0+truncate และเป็นตัวกิน flex-1 — ถ้าปล่อยให้ยืดตามเนื้อหา (ของเดิม)
          มันจะถูกป้าย shrink-0 ที่ตามหลังบีบจนตัดคำแตก 3 บรรทัด แล้วป้ายตัวท้ายยังโดนตัดขาดที่ขอบการ์ด
          ประเภทคำร้องย้ายไปอยู่แถบหัวการ์ด (topBanner) แล้ว แถวนี้จึงเหลือของน้อยลงหนึ่งชิ้น */}
      <div className="flex items-start gap-2">
        {/* flex-wrap ไม่ใช่ truncate — เลขที่ใบต้องอ่านได้ครบเสมอ ตัวเลขลำดับท้ายคือส่วนที่ใช้ระบุใบจริง ๆ
            ถ้าตัดด้วย … จะเหลือแต่ส่วนวันที่ซึ่งซ้ำกันทั้งกอง แยกใบไม่ออก · ป้ายตกไปบรรทัดถัดไปแทนได้ */}
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
          <span className={cn("font-mono text-2xs", streamNumberTone(r.streamCode))}>{r.requestNo}</span>
          <Badge className={cn("shrink-0", pm.className)} title={priorityOriginTitle(r)}>
            {prioLabel}
            {/* จุดเล็ก = ยังไม่มีใครใน IT ประเมินโอกาสลาม (ดู docs/adr/0018) */}
            {!r.urgency && <span aria-hidden className="ml-1 opacity-70">•</span>}
          </Badge>
          {wide && <Badge variant={sm.variant} className="shrink-0">{statusLabel(r.status)}</Badge>}
        </div>
        <ChevronRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
      </div>

      <div className="flex flex-wrap items-center gap-1">
        {r.problemTypes.slice(0, wide ? 5 : 2).map((pt) => <Badge key={pt} variant="secondary">{pt}</Badge>)}
        {!wide && r.problemTypes.length > 2 && <span className="text-2xs text-muted-foreground">+{r.problemTypes.length - 2}</span>}
      </div>

      <p className={cn("text-xs text-foreground", wide ? "line-clamp-2" : "line-clamp-3")}>{r.description || "—"}</p>

      {attachments.length > 0 && (
        <div className="flex items-center gap-1.5 pt-0.5">
          {attachments.slice(0, 3).map((url, i) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={i} src={url} alt="" className="h-10 w-10 rounded-lg border border-border object-cover" />
          ))}
          <span className="flex items-center gap-0.5 text-2xs text-muted-foreground"><Paperclip className="h-3 w-3" />{attachments.length}</span>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-2xs text-muted-foreground">
        <span className="font-medium text-foreground">{r.reporterName}</span>
        {r.departmentName && <span>{r.departmentName}</span>}
        {r.location && <span className="flex items-center gap-0.5"><MapPin className="h-3 w-3" />{r.location}</span>}
        <span>แจ้ง {formatDate(r.createdAt)}</span>
        {/* กำหนดส่งคืนที่โปรแกรมเมอร์ประเมินเอง (docs/adr/0012) — คนละตัวกับ SLA แก้เสร็จของ IT
            ที่มีธง "เกินกำหนด" อยู่แล้วด้านล่าง */}
        {r.committedDueDate && open && (
          <span className="flex items-center gap-0.5"><CalendarClock className="h-3 w-3" />ประเมินส่ง {formatDate(r.committedDueDate)}</span>
        )}
      </div>

      {/* หลอด SLA — เฉพาะการ์ดที่นาฬิกายังเดิน (isOpenish) เหมือนคอลัมน์ "SLA คงเหลือ" ของตาราง
          การ์ดที่ปิดแล้ว/ส่งซ่อมอยู่/รอทดสอบ ไม่มีหลอด กัน fmtRelDue เขียน "ปิดแล้ว" บนการ์ดที่ยังไม่ปิดจริง */}
      {open && (
        <SlaBar startIso={r.createdAt} dueIso={r.dueDate} nowMs={nowMs} closed={false}
          label={`SLA แก้ไขเสร็จของคำร้อง ${r.requestNo}`} />
      )}

      <div className="flex flex-wrap items-center gap-2 pt-0.5">
        {r.convertedTicket && (
          // ใบซ่อมรออะไหล่ต้องเด่นแยกจาก "กำลังซ่อมอยู่จริง" — บอร์ดนี้ใช้คัดกรองงาน (triage) ที่คน
          // สแกนดูรวมทีเดียวหลายสิบใบ ถ้าใช้สีเดียวกันหมดจะแยกงานที่ค้างจริงกับงานที่กำลังไปได้ต้องเปิดทีละใบ
          r.convertedTicket.status === "waiting_parts" ? (
            <span className="inline-flex items-center gap-1 rounded-md border border-warm/30 bg-warm/15 px-1.5 py-0.5 text-2xs font-medium text-warm">
              <PauseCircle className="h-3 w-3" />{r.convertedTicket.ticketNo} · {REPAIR_STATUS[r.convertedTicket.status]}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-md border border-primary/25 bg-primary/10 px-1.5 py-0.5 text-2xs text-primary">
              <Wrench className="h-3 w-3" />{r.convertedTicket.ticketNo} · {REPAIR_STATUS[r.convertedTicket.status] ?? r.convertedTicket.status}
            </span>
          )
        )}
        {r.status === "closed" && !r.convertedTicket && <Badge variant="retired">{statusLabel("closed")}</Badge>}
        {/* สัญญาณจากผู้แจ้งบนหน้าติดตามสาธารณะ — ไม่เปลี่ยนสถานะเอง เจ้าหน้าที่ยังต้องเป็นคนกดปิด/ตอบ
            (ดู docs/adr/0011) ป้ายจึงต้องมองเห็นบนกระดาน ไม่งั้นไม่มีใครรู้ว่ามีคนรออยู่ */}
        {/* ⚠️ เช็คด้วย status !== "closed" ไม่ใช่ `open` — "ผู้แจ้งยืนยันแล้ว" เกิดได้เฉพาะตอนอยู่ขั้น
            "รอทดสอบ/ยืนยัน" ซึ่งเป็นขั้นที่ isOpenish คืน false อยู่แล้ว (นาฬิกา SLA หยุด) ถ้ากรองด้วย
            `open` ป้ายนี้จะไม่มีวันโผล่เลยสักครั้ง */}
        {r.status !== "closed" && r.reporterConfirmedAt && (
          <span className="inline-flex items-center gap-1 rounded-md border border-primary/30 bg-primary/10 px-1.5 py-0.5 text-2xs font-medium text-primary">
            <ThumbsUp className="h-3 w-3" />ผู้แจ้งยืนยันแล้ว
          </span>
        )}
        {r.status !== "closed" && r.reporterRepliedAt && (
          <span className="inline-flex items-center gap-1 rounded-md border border-warm/30 bg-warm/10 px-1.5 py-0.5 text-2xs font-medium text-warm">
            <MessageSquare className="h-3 w-3" />ผู้แจ้งตอบกลับ
          </span>
        )}
        <span className={cn("inline-flex min-w-0 max-w-full items-center gap-1 text-2xs", assignee ? "text-foreground" : "text-muted-foreground")}>
          <UserCircle2 className="h-3 w-3 shrink-0" /><span className="min-w-0 truncate">{assignee ?? "ยังไม่มอบหมาย"}</span>
        </span>
      </div>
    </KanbanCard>
  );
}
