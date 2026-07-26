"use client";

import { useState } from "react";

export type InfoFieldItem = { key: string; label: string; value: React.ReactNode; empty: boolean };

/**
 * แสดงฟิลด์ข้อมูลอุปกรณ์เป็น 2 ชั้น (ดู [[repair-system-overhaul-plan]] คำถามที่ 17):
 * - primary: แสดงเสมอ ถึงว่างก็โชว์ "+ ยังไม่ระบุ" (ไม่ใช่ "-" เฉยๆ) — เป็นคำเชิญให้กด "แก้ไข" ด้านบนกรอก
 * - secondary: ซ่อนเมื่อว่าง มีปุ่ม "แสดงฟิลด์ที่ยังไม่ได้กรอก (N)" บอกจำนวนชัดเจน ไม่ใช่ต้องกวาดตาหาเอง
 * กฎ: ซ่อนได้เฉพาะ "ช่องข้อมูลที่ว่าง" เท่านั้น — ห้ามซ่อนปุ่ม/ฟีเจอร์ที่ทำงานได้
 */
export function AssetInfoFields({ primary, secondary }: { primary: InfoFieldItem[]; secondary: InfoFieldItem[] }) {
  const [showAll, setShowAll] = useState(false);
  const hiddenCount = secondary.filter((f) => f.empty).length;
  const visibleSecondary = showAll ? secondary : secondary.filter((f) => !f.empty);

  return (
    <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
      {primary.map((f) => <FieldCell key={f.key} label={f.label} value={f.value} empty={f.empty} />)}
      {visibleSecondary.map((f) => <FieldCell key={f.key} label={f.label} value={f.value} empty={f.empty} />)}
      {!showAll && hiddenCount > 0 && (
        <button
          type="button"
          onClick={() => setShowAll(true)}
          className="col-span-2 flex min-h-[24px] w-fit touch-manipulation items-center text-left text-xs text-primary hover:underline md:col-span-3"
        >
          แสดงฟิลด์ที่ยังไม่ได้กรอก ({hiddenCount})
        </button>
      )}
    </div>
  );
}

function FieldCell({ label, value, empty }: InfoFieldItem) {
  return (
    <div>
      <p className="text-xs uppercase tracking-wider text-muted-foreground">{label}</p>
      {empty ? <p className="text-sm italic text-muted-foreground/50">+ ยังไม่ระบุ</p> : <p className="text-sm text-foreground">{value}</p>}
    </div>
  );
}
