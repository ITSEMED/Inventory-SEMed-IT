"use client";

import { Inbox, Search, Truck, CalendarX } from "lucide-react";
import { StatTile, STAT_TILE_ACCENTS } from "@/components/ui/stat-tile";
import { cn } from "@/lib/utils";
import type { ProcViewFilter } from "@/lib/procurement";

/**
 * การ์ดสรุป 4 ใบบนหัวหน้าคำขอเบิก — เห็นทั้งโหมดบอร์ดและรายการ กดแล้วกรองมุมมองด้านล่าง
 * (แพทเทิร์นเดียวกับ loan-stats.tsx) ตัวเลขมาจาก procFilterCounts ชุดเดียวกับแท็บ/บอร์ด — ห้ามนับเอง
 * กดการ์ดที่เลือกอยู่ซ้ำ = ล้างตัวกรอง
 */
export function ProcurementStatCards({ counts, active, onSelect }: {
  counts: Record<ProcViewFilter, number>;
  active: ProcViewFilter;
  onSelect: (f: ProcViewFilter) => void;
}) {
  const cards: { key: ProcViewFilter; label: string; sub: string; icon: typeof Inbox; accent: (typeof STAT_TILE_ACCENTS)[keyof typeof STAT_TILE_ACCENTS] }[] = [
    { key: "requested", label: "รอพิจารณา", sub: "ยังไม่ได้ตัดสิน จ่าย / ไม่อนุมัติ", icon: Inbox, accent: STAT_TILE_ACCENTS.primary },
    { key: "verified", label: "ตรวจของชำรุด", sub: "กำลังตรวจของเก่าก่อนจ่าย", icon: Search, accent: STAT_TILE_ACCENTS.amber },
    { key: "awaiting", label: "รอของเข้า", sub: "ของหมด รอรับเข้าคลัง", icon: Truck, accent: STAT_TILE_ACCENTS.violet },
    {
      key: "overdue", label: "เลยวันที่ต้องการ",
      sub: counts.overdue > 0 ? "ยังไม่ปิด ต้องรีบตาม" : "ไม่มีใบที่เลยกำหนด",
      icon: CalendarX, accent: counts.overdue > 0 ? STAT_TILE_ACCENTS.red : STAT_TILE_ACCENTS.emerald,
    },
  ];
  return (
    <div className="stat-compact grid grid-cols-2 gap-3 lg:grid-cols-4">
      {cards.map((c) => {
        const on = active === c.key;
        return (
          <button
            key={c.key}
            type="button"
            onClick={() => onSelect(on ? "all" : c.key)}
            aria-pressed={on}
            aria-label={`${c.label} ${counts[c.key]} ใบ — ${on ? "กดเพื่อล้างตัวกรอง" : "กดเพื่อกรอง"}`}
            className={cn(
              "min-w-0 rounded-2xl text-left transition-shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50",
              on && "ring-2 ring-primary/60",
            )}
          >
            <StatTile label={c.label} value={`${counts[c.key]}`} sub={c.sub} icon={c.icon} accent={c.accent} />
          </button>
        );
      })}
    </div>
  );
}
