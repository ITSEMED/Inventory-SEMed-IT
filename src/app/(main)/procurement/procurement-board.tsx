"use client";

import { useRouter } from "next/navigation";
import { cn, formatDate } from "@/lib/utils";
import { KanbanBoard, KanbanCard } from "@/components/kanban/kanban-board";
import { PRIORITY_CLASS } from "@/lib/kanban-accent";
import { PROC_COLUMNS, PROC_CLOSED, procColumnOf, type ProcColumnKey } from "@/lib/procurement";
import type { ProcRow } from "./procurement-inbox";

const PRIORITY_TH: Record<string, string> = { low: "ไม่เร่ง", medium: "ปกติ", high: "เร่งด่วน" };

interface Props {
  rows: ProcRow[];
  busyIds: ReadonlySet<number>;
  onDropCard: (id: number, col: ProcColumnKey) => void;
  /** คอลัมน์ที่โชว์บนมือถือ */
  mobileColumn: ProcColumnKey;
}

export function ProcurementBoard({ rows, busyIds, onDropCard, mobileColumn }: Props) {
  return (
    <KanbanBoard
      columns={PROC_COLUMNS}
      rows={rows}
      columnOf={(r) => procColumnOf(r.status, r.items)}
      rowKey={(r) => r.id}
      mobileColumn={mobileColumn}
      onDropCard={onDropCard}
      renderCard={(r) => <ProcCard row={r} busy={busyIds.has(r.id)} />}
    />
  );
}

/** คลิกการ์ด → หน้าเต็มของใบ (ของเดิมเปิดป็อปอัป) · ใช้ router.push ไม่ใช่ <a> เพราะการ์ดต้องลากได้ */
function ProcCard({ row: r, busy }: { row: ProcRow; busy: boolean }) {
  const router = useRouter();
  // การ์ดที่ปิดงานแล้ว (จ่ายแล้ว/ตีกลับ/ยกเลิก) ลากไม่ได้ — ไม่มีคอลัมน์ให้ย้ายต่อ
  const canDrag = !PROC_CLOSED.includes(r.status);

  return (
    <KanbanCard
      dragId={canDrag ? r.id : undefined}
      busy={busy}
      onOpen={() => router.push(`/procurement/${r.requestNo}`)}
      ariaLabel={`เปิดรายละเอียดคำขอ ${r.requestNo}`}
    >
      <div className="flex items-start gap-2">
        <span className="font-mono text-2xs text-primary">{r.requestNo}</span>
        <span className={cn("ml-auto shrink-0 rounded-md border px-1.5 py-0.5 text-2xs font-medium", PRIORITY_CLASS[r.priority])}>
          {PRIORITY_TH[r.priority] ?? r.priority}
        </span>
      </div>

      {/* แยกบรรทัดต่ออุปกรณ์ (สูงสุด 3 บรรทัด) ให้อ่านรายละเอียดได้ชัด */}
      <div className="space-y-0.5 text-xs text-foreground">
        {r.items.slice(0, 3).map((it, i) => (
          <p key={i} className="truncate">• {it.itemDescription} <span className="text-muted-foreground">×{it.quantity}</span></p>
        ))}
        {r.items.length > 3 && <p className="text-2xs text-muted-foreground">+{r.items.length - 3} รายการ</p>}
      </div>

      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-2xs text-muted-foreground">
        <span className="font-medium text-foreground">{r.reporterName}</span>
        {r.departmentName && <span>{r.departmentName}</span>}
      </div>

      <div className="flex flex-wrap items-center gap-x-2 text-2xs text-muted-foreground">
        <span>ยื่น {formatDate(r.createdAt)}</span>
        {r.neededByDate && <span className="text-warm">ต้องการ {formatDate(r.neededByDate)}</span>}
      </div>
    </KanbanCard>
  );
}
