"use client";

import { useState } from "react";
import { cn, formatDate } from "@/lib/utils";
import { PRIORITY_META, REPAIR_STATUS, priorityOriginTitle, type Row, type Staff } from "./shared";
import { useRequestWorkflow } from "./workflow";
import { useTicketLabels } from "./ticket-labels";
import { SlaBar } from "./sla-bar";
import { StatusPill, AssigneePill } from "./row-selects";
import { RequestQuickActions } from "./request-actions";

interface Props {
  row: Row;
  staff: Staff[];
  nameOf: (email: string | null) => string | null;
  /** นาฬิกาเดินสำหรับหลอด SLA — มาจาก RequestsInbox (เดินทุก 60 วิ) ห้ามเรียก Date.now() เอง กัน hydration mismatch */
  nowMs: number;
  busy: boolean;
  onOpen: () => void;
  onStatus: (status: string) => void;
  onAssign: (email: string | null) => void;
}

/** ป้ายความสำคัญ — สีเฉพาะระดับ "สูง" · จุดท้าย = ยังไม่มีใครใน IT ประเมินโอกาสลาม (docs/adr/0018) */
export function PriorityTag({ row }: { row: Row }) {
  const { priority: prioLabels } = useTicketLabels();
  const pm = PRIORITY_META[row.priority] ?? PRIORITY_META.medium;
  return (
    <span className={cn("nxr-pr", row.priority)} title={priorityOriginTitle(row)}>
      {prioLabels[row.priority] ?? pm.short}
      {!row.urgency && <span aria-hidden="true">•</span>}
    </span>
  );
}

/** ป้ายสัญญาณบนใบ: ใบซ่อมที่ผูกอยู่ / ผู้แจ้งยืนยัน / ผู้แจ้งตอบกลับ — ใช้ทั้งการ์ดและแถว */
export function RequestSignals({ row: r }: { row: Row }) {
  return (
    <>
      {r.convertedTicket && (
        // ใบซ่อมรออะไหล่ต้องเด่นแยกจาก "กำลังซ่อมอยู่จริง" — คนสแกนกระดานทีเดียวหลายสิบใบ
        <span className="nxr-tag sig" style={{ "--c": r.convertedTicket.status === "waiting_parts" ? "var(--nx-warn)" : "var(--nx-info)" } as React.CSSProperties}>
          {r.convertedTicket.ticketNo} · {REPAIR_STATUS[r.convertedTicket.status] ?? r.convertedTicket.status}
        </span>
      )}
      {/* เช็คด้วย status !== "closed" ไม่ใช่ isOpenish — "ผู้แจ้งยืนยันแล้ว" เกิดในขั้นรอทดสอบ ซึ่ง isOpenish คืน false (docs/adr/0011) */}
      {r.status !== "closed" && r.reporterConfirmedAt && (
        <span className="nxr-tag sig" style={{ "--c": "var(--nx-ok)" } as React.CSSProperties}>ผู้แจ้งยืนยันแล้ว</span>
      )}
      {r.status !== "closed" && r.reporterRepliedAt && (
        <span className="nxr-tag sig" style={{ "--c": "var(--nx-warn)" } as React.CSSProperties}>ผู้แจ้งตอบกลับ</span>
      )}
    </>
  );
}

export function RequestCard({ row: r, staff, nameOf, nowMs, busy, onOpen, onStatus, onAssign }: Props) {
  const wf = useRequestWorkflow();
  const [dragging, setDragging] = useState(false);
  const attachments = r.attachments.filter(Boolean).length;
  const open = wf.isOpenish(r.status);
  const label = `เปิดรายละเอียดคำร้อง ${r.requestNo}`;

  // งานที่จบแล้ว: การ์ดย่อ ไม่มีอะไรให้สั่ง เหลือไว้ให้ค้นและกดเปิดดู
  if (wf.collapseColumns.includes(wf.columnOf(r))) {
    return (
      <article className="nxr-card done">
        <button type="button" className="nxr-open" onClick={onOpen} aria-label={label} data-request-card={r.id}>
          <span className="nxr-top">
            <span className="nxr-no" translate="no">{r.requestNo}</span>
            <span className="nxr-no end">{formatDate(r.createdAt)}</span>
          </span>
          <span className="nxr-t">{r.description || "—"}</span>
          <span className="nxr-who">{r.reporterName}{r.departmentName ? ` · ${r.departmentName}` : ""}</span>
        </button>
      </article>
    );
  }

  // ลากได้ทุกการ์ดยกเว้นสถานะที่ตั้งเองไม่ได้ (IT: ส่งซ่อมอยู่ — ต้องจัดการจากใบซ่อม)
  const locked = wf.lockedStatus !== null && r.status === wf.lockedStatus;
  const dragProps = locked ? {} : {
    draggable: true,
    onDragStart: (e: React.DragEvent) => { e.dataTransfer.setData("text/plain", String(r.id)); e.dataTransfer.effectAllowed = "move"; setDragging(true); },
    onDragEnd: () => setDragging(false),
  };

  return (
    <article {...dragProps} className={cn("nxr-card", r.overdue && "late", dragging && "drag", busy && "busy")}>
      <button type="button" className="nxr-open" onClick={onOpen} aria-label={label} data-request-card={r.id}>
        <span className="nxr-top">
          <span className="nxr-no" translate="no">{r.requestNo}</span>
          <PriorityTag row={r} />
        </span>
        <span className="nxr-t">{r.description || "—"}</span>
        <span className="nxr-tags">
          {!wf.singleStream && r.streamCode !== "it_support" && <span className="nxr-tag strong">{r.streamName}</span>}
          {r.problemTypes.slice(0, 2).map((pt) => <span key={pt} className="nxr-tag">{pt}</span>)}
          {r.problemTypes.length > 2 && <span className="nxr-tag">+{r.problemTypes.length - 2}</span>}
          {attachments > 0 && <span className="nxr-tag">แนบรูป {attachments}</span>}
          <RequestSignals row={r} />
        </span>
        <span className="nxr-who">
          <b>{r.reporterName}</b>
          {r.departmentName ? ` · ${r.departmentName}` : ""}{r.location ? ` · ${r.location}` : ""} · แจ้ง {formatDate(r.createdAt)}
          {/* วันที่โปรแกรมเมอร์ประเมินเองว่าจะแก้เสร็จ (docs/adr/0012) — คนละตัวกับ SLA */}
          {r.committedDueDate && open ? ` · ประเมินส่ง ${formatDate(r.committedDueDate)}` : ""}
        </span>
        {/* หลอด SLA เฉพาะใบที่นาฬิกายังเดิน */}
        {open && <SlaBar streamCode={r.streamCode} startIso={r.createdAt} dueIso={r.dueDate} nowMs={nowMs} closed={false} label={`SLA แก้ไขเสร็จของคำร้อง ${r.requestNo}`} />}
      </button>
      <div className="nxr-act">
        <div className="nxr-pillw"><StatusPill row={r} disabled={busy} onStatus={onStatus} /></div>
        <div className="nxr-pillw"><AssigneePill row={r} staff={staff} nameOf={nameOf} disabled={busy} onAssign={onAssign} /></div>
        <RequestQuickActions row={r} busy={busy} />
      </div>
    </article>
  );
}
