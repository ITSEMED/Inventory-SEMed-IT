"use client";

import { Badge } from "@/components/ui/badge";
import { formatDate } from "@/lib/utils";
import type { QuoteResult } from "@/lib/price-compare/price-compare.pure";
import type { PcQuote } from "@/lib/price-compare-query";

/** yyyy-mm-dd → วันที่ไทย (พ.ศ.) — ใช้ UTC เที่ยงคืนตาม DB @db.Date แล้ว formatDate แปลงเขตเวลาไทยให้ */
export const dateOfKey = (k: string | null): string => (k ? formatDate(new Date(`${k}T00:00:00.000Z`)) : "-");

/**
 * ป้ายสถานะของร้านหนึ่ง — ทุกป้ายเป็นข้อความ (ไม่สื่อด้วยสีอย่างเดียว) · สีมาจาก variant กลางของ Badge
 * rank: อันดับ 1 = active (เขียว) อันดับอื่น = secondary · ไม่มีอันดับ = บอกเหตุผลสั้น ๆ
 */
export function QuoteBadges({ q, r, selected }: { q: PcQuote; r: QuoteResult | undefined; selected: boolean }) {
  return (
    <>
      {selected && <Badge variant="default">เลือกแล้ว</Badge>}
      {r?.rank != null ? (
        <Badge variant={r.rank === 1 ? "active" : "secondary"}>อันดับ {r.rank}</Badge>
      ) : (
        <Badge variant="secondary" title={r?.invalidReason ?? undefined}>ไม่จัดอันดับ</Badge>
      )}
      {r?.invalidReason && <Badge variant="destructive" title={r.invalidReason}>ยอดไม่ถูกต้อง</Badge>}
      {r && r.missingCount > 0 && <Badge variant="nearExpiry">ยังกรอกไม่ครบ {r.missingCount} รายการ</Badge>}
      {r && r.missingCount === 0 && r.notOfferedCount > 0 && <Badge variant="nearExpiry">ไม่เสนอ {r.notOfferedCount} รายการ</Badge>}
      {r?.soleQuote && <Badge variant="outline">ผู้เสนอราคารายเดียว</Badge>}
      {q.blacklisted && <Badge variant="destructive">บัญชีดำ</Badge>}
      {q.expired && <Badge variant="expired">ยืนราคาหมดอายุ</Badge>}
    </>
  );
}
