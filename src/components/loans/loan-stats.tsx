"use client";

import { AlertTriangle, Inbox, PackageCheck, Laptop } from "lucide-react";
import { StatTile, STAT_TILE_ACCENTS } from "@/components/ui/stat-tile";
import type { LoanStatusTab } from "@/components/loans/loan-status-tabs";

export type LoanStats = {
  outstanding: number; // รับเครื่องไปแล้ว ยังไม่คืน และยังไม่เกินกำหนด
  overdue: number;     // รับเครื่องไปแล้ว เลยกำหนดคืน
  requested: number;   // คำขอจากฟอร์มสาธารณะ รออนุมัติ
  approved: number;    // อนุมัติแล้ว รอมารับเครื่อง
};

/**
 * การ์ดสรุป 4 ใบ — กดแล้วสลับแท็บในตารางด้านล่างไปที่สถานะนั้นเลย ไม่ต้องเปิด dialog แยก
 * (ต่างจาก /repairs/history ที่การ์ดเปิด StatDetailDialog เพราะหน้านั้นไม่มีแท็บอยู่แล้ว)
 * "เกินกำหนดคืน" ไม่มีแท็บของตัวเอง (เป็นเซตย่อยของ "กำลังยืม") กดแล้วพาไปแท็บ picked_up เหมือนกัน
 */
export function LoanStatsCards({ stats, onSelectTab }: { stats: LoanStats; onSelectTab: (tab: LoanStatusTab) => void }) {
  return (
    <div className="stat-compact grid grid-cols-2 gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <button type="button" onClick={() => onSelectTab("requested")} className="text-left">
        <StatTile label="รออนุมัติ" value={`${stats.requested}`} sub="จากฟอร์มสาธารณะ" icon={Inbox} accent={STAT_TILE_ACCENTS.primary} />
      </button>
      <button type="button" onClick={() => onSelectTab("approved")} className="text-left">
        <StatTile label="รอมารับ" value={`${stats.approved}`} sub="อนุมัติแล้ว รอรับเครื่อง" icon={PackageCheck} accent={STAT_TILE_ACCENTS.violet} />
      </button>
      <button type="button" onClick={() => onSelectTab("picked_up")} className="text-left">
        <StatTile label="กำลังยืม" value={`${stats.outstanding + stats.overdue}`} sub="ยังไม่คืน" icon={Laptop} accent={STAT_TILE_ACCENTS.amber} />
      </button>
      <button type="button" onClick={() => onSelectTab("picked_up")} className="text-left">
        <StatTile label="เกินกำหนดคืน" value={`${stats.overdue}`} sub={stats.overdue > 0 ? "ต้องตามคืนด่วน" : "ไม่มีของค้าง"} icon={AlertTriangle} accent={STAT_TILE_ACCENTS.red} />
      </button>
    </div>
  );
}
