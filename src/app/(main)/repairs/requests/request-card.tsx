"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Select } from "@/components/ui/select";
import { cn, formatDate } from "@/lib/utils";
import { Clock, Paperclip, MapPin, UserCircle2, ChevronRight, Wrench } from "lucide-react";
import { PRIORITY_META, REPAIR_STATUS, STATUS_META, fmtDue, isOpenish, type Row, type Staff } from "./shared";
import { useTicketLabels } from "./ticket-labels";

interface Props {
  row: Row;
  staff: Staff[];
  nameOf: (email: string | null) => string | null;
  busy: boolean;
  onOpen: () => void;
  onStatus: (status: "new" | "reviewing" | "on_hold" | "closed") => void;
  onAssign: (email: string | null) => void;
  /** โหมดรายการ: แสดงรายละเอียดมากขึ้น เพราะมีพื้นที่กว้าง */
  wide?: boolean;
}

export function RequestCard({ row: r, staff, nameOf, busy, onOpen, onStatus, onAssign, wide }: Props) {
  const { priority: prioLabels, status: statusLabels } = useTicketLabels();
  const pm = PRIORITY_META[r.priority] ?? PRIORITY_META.medium;
  const sm = STATUS_META[r.status] ?? STATUS_META.new;
  const prioLabel = prioLabels[r.priority] ?? pm.short;
  const statusLabel = (k: string) => statusLabels[k] ?? STATUS_META[k]?.label ?? k;
  const attachments = r.attachments.filter(Boolean) as string[];
  const assignee = nameOf(r.assignedToEmail);
  const open = isOpenish(r.status);
  // ลากได้ทุกการ์ดยกเว้นที่แปลงเป็นใบซ่อมแล้ว (สอดคล้องกับ Select สถานะที่ถูก disable)
  const canDrag = r.status !== "converted";
  const [dragging, setDragging] = useState(false);

  return (
    <div
      draggable={canDrag}
      onDragStart={canDrag ? (e) => { e.dataTransfer.setData("text/plain", String(r.id)); e.dataTransfer.effectAllowed = "move"; setDragging(true); } : undefined}
      onDragEnd={() => setDragging(false)}
      className={cn(
        "group relative overflow-hidden rounded-xl border bg-card/70 text-left shadow-sm backdrop-blur-sm transition-all",
        "hover:border-primary/40 hover:shadow-[0_0_24px_-10px_hsl(var(--primary)/0.7)]",
        r.overdue ? "border-red-500/35" : "border-border",
        !open && "opacity-[0.82] hover:opacity-100",
        canDrag && "lg:cursor-grab lg:active:cursor-grabbing",
        dragging && "opacity-40"
      )}
    >
      {/* แถบซ้ายบอกความเร่งด่วน — ไม่พึ่งสีอย่างเดียว มี badge กำกับด้วย */}
      <span className={cn("absolute inset-y-0 left-0 w-0.5", r.priority === "high" ? "bg-red-500" : r.priority === "medium" ? "bg-sky-500" : "bg-slate-400/60")} />

      {/* ตัวการ์ด — คลิก/Enter เพื่อเปิดรายละเอียด */}
      <div
        role="button"
        tabIndex={0}
        data-request-card={r.id}
        onClick={onOpen}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpen(); } }}
        aria-label={`เปิดรายละเอียดคำร้อง ${r.requestNo}`}
        className="cursor-pointer space-y-1.5 p-3 pl-3.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/45"
      >
        <div className="flex items-start gap-2">
          <span className="font-mono text-2xs text-primary">{r.requestNo}</span>
          <Badge className={cn("shrink-0", pm.className)}>{prioLabel}</Badge>
          {wide && <Badge variant={sm.variant}>{statusLabel(r.status)}</Badge>}
          <ChevronRight className="ml-auto h-3.5 w-3.5 shrink-0 text-muted-foreground/50 transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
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
          <span className="flex items-center gap-0.5"><MapPin className="h-3 w-3" />{r.location}</span>
          <span>แจ้ง {formatDate(r.createdAt)}</span>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          {r.overdue ? (
            <span className="inline-flex items-center gap-1 rounded-md border border-red-500/30 bg-red-500/10 px-1.5 py-0.5 text-2xs font-medium text-red-600 dark:text-red-400">
              <Clock className="h-3 w-3" />เกินกำหนด
            </span>
          ) : open ? (
            <span className="inline-flex items-center gap-1 text-2xs text-muted-foreground"><Clock className="h-3 w-3" />ครบกำหนด {fmtDue(r.dueDate)}</span>
          ) : null}
          {r.convertedTicket && (
            <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/25 bg-emerald-500/10 px-1.5 py-0.5 text-2xs text-emerald-600 dark:text-emerald-400">
              <Wrench className="h-3 w-3" />{r.convertedTicket.ticketNo} · {REPAIR_STATUS[r.convertedTicket.status] ?? r.convertedTicket.status}
            </span>
          )}
          {r.status === "closed" && !r.convertedTicket && <Badge variant="retired">{statusLabel("closed")}</Badge>}
          <span className={cn("inline-flex min-w-0 max-w-full items-center gap-1 text-2xs", assignee ? "text-foreground" : "text-muted-foreground/70")}>
            <UserCircle2 className="h-3 w-3 shrink-0" /><span className="min-w-0 truncate">{assignee ?? "ยังไม่มอบหมาย"}</span>
          </span>
        </div>
      </div>

      {/* quick actions — เปลี่ยนสถานะ/มอบหมายได้จากข้างนอกโดยไม่ต้องเปิดรายละเอียด */}
      <div className="flex items-center gap-1.5 border-t border-border/70 bg-background/30 p-2 pl-3.5">
        <Select
          value={r.status === "converted" ? "converted" : r.status}
          disabled={busy || r.status === "converted"}
          onChange={(e) => onStatus(e.target.value as "new" | "reviewing" | "on_hold" | "closed")}
          aria-label={`สถานะคำร้อง ${r.requestNo}`}
          className="h-8 min-w-0 flex-1 text-xs"
        >
          <option value="new">{statusLabel("new")}</option>
          <option value="reviewing">{statusLabel("reviewing")}</option>
          <option value="on_hold">{statusLabel("on_hold")}</option>
          <option value="closed">{statusLabel("closed")}</option>
          {r.status === "converted" && <option value="converted">{statusLabel("converted")}</option>}
        </Select>
        <Select
          value={r.assignedToEmail ?? ""}
          disabled={busy || r.status === "closed"}
          onChange={(e) => onAssign(e.target.value || null)}
          aria-label={`มอบหมายผู้รับผิดชอบ ${r.requestNo}`}
          className="h-8 min-w-0 flex-1 text-xs"
        >
          <option value="">— มอบหมาย —</option>
          {staff.map((s) => s.email && <option key={s.email} value={s.email}>{s.fullName ?? s.email}</option>)}
        </Select>
      </div>
    </div>
  );
}
