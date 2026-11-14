"use client";

import Link from "@/components/ui/link";
import { ExternalLink } from "lucide-react";
import { cn } from "@/lib/utils";
import { KpiRecordOutcomeBadge } from "@/components/kpi/kpi-status";
import type { KpiRecord } from "@/lib/kpi/compute";

const OUTCOME_ORDER: Record<KpiRecord["outcome"], number> = { missed: 0, excluded: 1, counted: 2 };

/**
 * ตัวเรนเดอร์เดียวของตาราง "ดูรายการ" — ใช้ทั้ง dialog รายงวดและหน้ารายงานทั้งปีที่พิมพ์ได้
 *
 * printMode ต้องแยกจริง — DESIGN.md §5 บังคับ overflow-x-auto บนตารางกว้างเพื่อดูบนมือถือ แต่
 * DESIGN.md §8 ห้ามเพิ่ม scroll container ใหม่เข้าไปใน .print-root (กฎ CSS กลางบังคับ
 * overflow:visible ให้แล้วเพื่อแก้ของเดิม ไม่ใช่ที่ให้เพิ่มของใหม่)
 */
export function KpiRecordsTable({
  columns,
  records,
  printMode = false,
}: {
  columns: string[];
  records: KpiRecord[];
  printMode?: boolean;
}) {
  const sorted = [...records].sort((a, b) => OUTCOME_ORDER[a.outcome] - OUTCOME_ORDER[b.outcome]);

  if (sorted.length === 0) {
    return <p className="py-4 text-center text-xs text-muted-foreground">ไม่มีรายการในงวดนี้</p>;
  }

  const table = (
    <table className="w-full min-w-[640px] border-collapse text-xs">
      <thead>
        <tr className="border-b border-border-strong text-left text-2xs text-muted-foreground">
          <th className="px-2 py-1.5 font-medium">รายการ</th>
          <th className="px-2 py-1.5 font-medium">ผล</th>
          {columns.map((c) => (
            <th key={c} className="px-2 py-1.5 font-medium">
              {c}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {sorted.map((r) => (
          <tr key={r.id} className="border-b border-border/60">
            <td className="px-2 py-1.5 font-medium">
              {r.href ? (
                <Link href={r.href} className="inline-flex items-center gap-1 text-primary underline-offset-4 hover:underline">
                  {r.label}
                  <ExternalLink className="h-3 w-3 shrink-0" aria-hidden />
                </Link>
              ) : (
                r.label
              )}
            </td>
            <td className="px-2 py-1.5">
              <KpiRecordOutcomeBadge outcome={r.outcome} label={r.outcomeLabel} />
            </td>
            {r.cells.map((cell, i) => (
              <td key={i} className={cn("px-2 py-1.5 whitespace-nowrap tabular-nums", cell == null && "text-muted-foreground")}>
                {cell ?? "—"}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );

  if (printMode) return table;
  // scroll-fade-x-right: บอกใบ้ว่าเลื่อนขวาดูคอลัมน์ที่เหลือได้ (ตารางนี้มักกว้างกว่ากล่อง dialog เสมอ
  // เพราะจำนวนคอลัมน์ผันตาม KPI แต่ละตัว — ไม่มีทางกำหนดความกว้างตายตัวที่พอดีทุกกรณี)
  return <div className="scroll-fade-x-right overflow-x-auto rounded-lg border border-border">{table}</div>;
}
