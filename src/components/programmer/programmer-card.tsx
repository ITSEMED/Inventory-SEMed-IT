"use client";

import { Badge } from "@/components/ui/badge";
import { cn, formatDate } from "@/lib/utils";
import { Clock, Paperclip, MapPin, UserCircle2, ChevronRight } from "lucide-react";
import { KanbanCard } from "@/components/kanban/kanban-board";
import { PRIORITY_META, fmtDue, type Row, type Staff } from "@/app/(main)/repairs/requests/shared";
import { AssigneePill } from "@/app/(main)/repairs/requests/row-selects";
import { isProgrammerOpenish, type ProgrammerStatus } from "@/lib/programmer-workflow";
import { ProgrammerStatusPill } from "./programmer-status-pill";

interface Props {
  row: Row;
  staff: Staff[];
  nameOf: (email: string | null) => string | null;
  busy: boolean;
  onOpen: () => void;
  onStatus: (status: ProgrammerStatus) => void;
  onAssign: (email: string | null) => void;
}

/**
 * การ์ดคัมบังของบอร์ดโปรแกรมเมอร์ — มิเรอร์โครง RequestCard (repairs/requests/request-card.tsx)
 * แต่ตัดส่วนที่ไม่มีความหมายกับงานซอฟต์แวร์ทิ้ง: ไม่มี topBanner (StreamStrip — หน้านี้มีแค่ stream
 * เดียวอยู่แล้ว ไม่ต้องบอกซ้ำ), ไม่มี convertedTicket (HIS/CRM แปลงเป็นใบซ่อมไม่ได้อยู่แล้ว — guard ที่
 * actions/repair-requests.ts), ไม่ล็อกสถานะกรณีพิเศษแบบ "converted" เพราะไม่มีขั้นแบบนั้นในบอร์ดนี้
 */
export function ProgrammerCard({ row: r, staff, nameOf, busy, onOpen, onStatus, onAssign }: Props) {
  const pm = PRIORITY_META[r.priority] ?? PRIORITY_META.medium;
  const attachments = r.attachments.filter(Boolean) as string[];
  const assignee = nameOf(r.assignedToEmail);
  const open = isProgrammerOpenish(r.status);

  return (
    <KanbanCard
      dragId={r.id}
      accentBar={r.priority === "high" ? "bg-destructive" : r.priority === "medium" ? "bg-violet" : "bg-muted-foreground/60"}
      busy={busy}
      overdue={r.overdue}
      dimmed={!open}
      onOpen={onOpen}
      ariaLabel={`เปิดรายละเอียดคำร้อง ${r.requestNo}`}
      footer={<>
        <ProgrammerStatusPill row={r} disabled={busy} onStatus={onStatus} />
        <AssigneePill row={r} staff={staff} nameOf={nameOf} disabled={busy} onAssign={onAssign} />
      </>}
    >
      <div className="flex items-start gap-2">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
          <span className="font-mono text-2xs text-foreground">{r.requestNo}</span>
          <Badge className={cn("shrink-0", pm.className)}>{pm.short}</Badge>
        </div>
        <ChevronRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
      </div>

      <p className="line-clamp-3 text-xs text-foreground">{r.description || "—"}</p>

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
      </div>

      <div className="flex flex-wrap items-center gap-2 pt-0.5">
        {r.overdue ? (
          <span className="inline-flex items-center gap-1 rounded-md border border-destructive/30 bg-destructive/10 px-1.5 py-0.5 text-2xs font-medium text-destructive">
            <Clock className="h-3 w-3" />เกินกำหนด
          </span>
        ) : open ? (
          <span className="inline-flex items-center gap-1 text-2xs text-muted-foreground"><Clock className="h-3 w-3" />ครบกำหนด {fmtDue(r.dueDate)}</span>
        ) : null}
        <span className={cn("inline-flex min-w-0 max-w-full items-center gap-1 text-2xs", assignee ? "text-foreground" : "text-muted-foreground")}>
          <UserCircle2 className="h-3 w-3 shrink-0" /><span className="min-w-0 truncate">{assignee ?? "ยังไม่มอบหมาย"}</span>
        </span>
      </div>
    </KanbanCard>
  );
}
