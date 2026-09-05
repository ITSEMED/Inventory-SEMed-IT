"use client";

import { UserCheck } from "lucide-react";
import { cn } from "@/lib/utils";
import { ACCENT } from "./shared";

const CHIP = "flex min-h-11 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 sm:min-h-9";

export type StreamOption = { code: string; name: string; count: number; accent: string };

/**
 * แถบ "ขอบเขตงานที่ดู" — ใครและหมวดไหน (คนละมิติกับ "ขั้นของงาน" ที่อยู่ใน BoardFilters/แท็บของโหมดรายการ)
 *
 * ทำไมต้องแยกเป็นคอมโพเนนต์เดียวใช้ทั้งสองโหมด:
 *  1. เดิมตัวกรองประเภทคำร้องมีสองสำนวนในหน้าเดียว — โหมดบอร์ดเป็นชิปเปล่าไม่มีป้ายกำกับ นั่งปนแถวเดียว
 *     กับชิปสถานะที่หน้าตาเหมือนกันเป๊ะ ส่วนโหมดรายการมีป้าย "ประเภทคำร้อง:" นำ คนละที่คนละหน้าตา
 *  2. ชิป "หมวดงาน" กับชิป "ขั้นของงาน" เป็นคนละมิติ ถ้าวางเรียงกันในระนาบเดียวโดยไม่มีหัวข้อคั่น
 *     ผู้ใช้ใหม่ (เช่นโปรแกรมเมอร์ที่เพิ่งได้สิทธิ์) จะไม่รู้ว่าทางเข้าคิวของตัวเองอยู่ชิปไหนใน 11 ชิป
 *
 * "งานของฉัน" คือตัวกรองที่คนทำงานใช้จริงที่สุดแต่ไม่เคยมี — ของเดิมมีแต่มุมของหัวหน้าทีม
 * (เกินกำหนด / ยังไม่มอบหมาย / เกิน SLA เดือนนี้) จึงวางไว้เป็นชิปแรกสุดของแถว
 */
export function ScopeFilters({
  mineOnly, onMineOnly, mineCount, canFilterMine,
  streamOptions, streamFilter, onStreamFilter, allCount,
}: {
  mineOnly: boolean;
  onMineOnly: (v: boolean) => void;
  mineCount: number;
  canFilterMine: boolean;
  /** โผล่เฉพาะตอนบอร์ดมีมากกว่า 1 ประเภทปนกันจริง (เฟส 2: HIS/CRM) */
  streamOptions: StreamOption[];
  streamFilter: string | null;
  onStreamFilter: (code: string | null) => void;
  allCount: number;
}) {
  const showStreams = streamOptions.length > 1;
  if (!canFilterMine && !showStreams) return null;

  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="ขอบเขตงานที่ดู">
      <span className="text-2xs font-medium text-muted-foreground">งานที่ดู:</span>

      {canFilterMine && (
        <button type="button" onClick={() => onMineOnly(!mineOnly)} aria-pressed={mineOnly}
          className={cn(CHIP, mineOnly ? "neb-pill-active" : "neb-pill")}>
          <UserCheck className="h-3.5 w-3.5" /> งานของฉัน <span className="tabular-nums">({mineCount})</span>
        </button>
      )}

      {showStreams && (
        <>
          {canFilterMine && <span aria-hidden="true" className="h-5 w-px bg-border" />}
          {/* "ทั้งหมด" ต้องเป็นชิปจริง ไม่ใช่แค่ "กดชิปที่เลือกอยู่ซ้ำเพื่อยกเลิก" — ตั้งแต่ระบบจำตัวกรอง
              ให้แล้ว ผู้ใช้อาจเปิดหน้ามาเจอตัวกรองที่ติดค้างอยู่จากครั้งก่อน ต้องมีทางออกที่มองเห็นได้ทันที */}
          <button type="button" onClick={() => onStreamFilter(null)} aria-pressed={streamFilter === null}
            className={cn(CHIP, streamFilter === null ? "neb-pill-active" : "neb-pill")}>
            ทั้งหมด <span className="tabular-nums">({allCount})</span>
          </button>
          {streamOptions.map((s) => (
            <button key={s.code} type="button" onClick={() => onStreamFilter(streamFilter === s.code ? null : s.code)}
              aria-pressed={streamFilter === s.code}
              className={cn(CHIP, streamFilter === s.code ? "neb-pill-active" : "neb-pill")}>
              {/* จุดสีเดียวกับป้ายบนการ์ด/แถว เพื่อให้ชิปกับใบงานจับคู่กันได้ด้วยตา (ดู stream-badge.tsx) */}
              <span aria-hidden="true" className={cn("h-1.5 w-1.5 shrink-0 rounded-full", (ACCENT[s.accent] ?? ACCENT.neutral).dot)} />
              {s.name} <span className="tabular-nums">({s.count})</span>
            </button>
          ))}
        </>
      )}
    </div>
  );
}
