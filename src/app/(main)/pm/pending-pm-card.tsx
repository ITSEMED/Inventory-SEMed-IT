import Link from "next/link";
import { ClipboardCheck, ChevronRight } from "lucide-react";
import { Card } from "@/components/ui/card";
import { formatDate } from "@/lib/utils";
import { summarizeProgress } from "@/lib/pm-item-result";
import type { PmScheduleRow } from "./pm-dashboard";

const SHOWN = 5;

/**
 * งาน PM ที่รอบันทึกผล — ทางลัดเข้าหน้าบันทึกผลเต็มหน้า (/pm/task/[pmNo])
 * แทนการ์ดพับ + dropdown เลือกงานแบบเดิมที่รับ checklist ที่มีตัวเลข/หมายเหตุไม่ไหว (ADR 0024)
 * เรียงตามกำหนดใกล้สุดก่อน — งานเลยกำหนดขึ้นก่อนเสมอ
 */
export function PendingPmCard({ tasks }: { tasks: PmScheduleRow[] }) {
  if (tasks.length === 0) return null;
  const sorted = [...tasks].sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const shown = sorted.slice(0, SHOWN);
  return (
    <Card className="space-y-2 p-4">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
        <ClipboardCheck className="h-4 w-4 text-primary" aria-hidden />
        <h2 className="text-sm font-semibold text-foreground">งานรอบันทึกผล</h2>
        <span className="text-xs text-muted-foreground">{tasks.length} งาน — กดเพื่อเปิดหน้าบันทึกผล</span>
      </div>
      <ul className="divide-y divide-border/60">
        {shown.map((t) => {
          const p = summarizeProgress(t.checklistItems);
          return (
            <li key={t.id}>
              <Link href={`/pm/task/${encodeURIComponent(t.pmNo)}`} className="flex min-h-11 items-center gap-3 py-2 text-sm hover:bg-foreground/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50">
                <span className="font-mono text-xs text-primary">{t.pmNo}</span>
                <span className="min-w-0 flex-1 truncate text-foreground">{t.deviceName}</span>
                <span className="hidden shrink-0 text-xs text-muted-foreground sm:inline">กำหนด {formatDate(t.dueDate)}</span>
                <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{p.answered}/{p.total}</span>
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
              </Link>
            </li>
          );
        })}
      </ul>
      {tasks.length > SHOWN && <p className="text-xs text-muted-foreground">และอีก {tasks.length - SHOWN} งาน — ดูทั้งหมดในรายการด้านล่าง</p>}
    </Card>
  );
}
