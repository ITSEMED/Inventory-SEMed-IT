"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

export type RepairTab = { key: string; label: string; count?: number; content: React.ReactNode };

/** แท็บรายละเอียด/ไฟล์แนบ/ความคิดเห็น/ประวัติ ในหน้าเต็มของใบซ่อม — เก็บ state ฝั่ง client แต่เนื้อหามาจาก server component พ่อแม่
 *
 * ⚠️ เดิมทุกแท็บถูกเรนเดอร์พร้อมกันแล้วเปิดให้เห็นตอนพิมพ์ทั้งหมด (`hidden print:block`) เพราะหน้านี้เคยมี
 * ปุ่ม window.print() ของตัวเอง — ผลคือกดพิมพ์ทีเดียวได้ 3 หน้าที่มีทั้งช่องค้นหาอะไหล่ กล่องพิมพ์
 * ความคิดเห็น ปุ่ม "ส่ง" และตารางประวัติ 12 เดือนที่เป็น 0 ทุกช่องติดลงกระดาษไปด้วย ตอนนี้ใบซ่อมพิมพ์
 * ผ่านฟอร์มจริงที่ /repairs/[ticketNo]/print ทางเดียว (ตัดปุ่มนั้นทิ้งแล้ว 2569-09-18) การพิมพ์ด้วย
 * Ctrl+P จึงควรได้แค่แท็บที่เปิดดูอยู่ ไม่ใช่ทุกแท็บ — ดู DESIGN.md §8 */
export function RepairDetailTabs({ tabs }: { tabs: RepairTab[] }) {
  const [active, setActive] = useState(tabs[0]?.key ?? "");
  return (
    <div>
      <div role="tablist" className="mb-4 flex gap-1 overflow-x-auto border-b border-border">
        {tabs.map((t) => (
          <button
            key={t.key}
            role="tab"
            aria-selected={active === t.key}
            onClick={() => setActive(t.key)}
            className={cn(
              "relative shrink-0 px-3.5 py-2.5 text-xs font-medium transition-colors",
              active === t.key ? "text-primary" : "text-muted-foreground hover:text-foreground"
            )}
          >
            {t.label}
            {t.count != null && <span className="ml-1.5 rounded-full bg-muted px-1.5 py-0.5 text-2xs">{t.count}</span>}
            {active === t.key && <span className="absolute inset-x-0 -bottom-px h-0.5 rounded-full bg-primary" />}
          </button>
        ))}
      </div>
      {tabs.map((t) => (
        <div key={t.key} className={active === t.key ? "block" : "hidden"}>
          {t.content}
        </div>
      ))}
    </div>
  );
}
