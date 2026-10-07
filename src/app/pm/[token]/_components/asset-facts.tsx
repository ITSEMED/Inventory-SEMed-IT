import type { ReactNode } from "react";
import { cleanValue } from "@/lib/pm/pm-public-view.pure";

/**
 * แถวข้อมูล ชื่อซ้าย ค่าขวา ของหน้าสาธารณะ /pm/[token] (ธีม nx · คลาส nxq-kv)
 * เขียนแยกจาก AssetInfoFields ฝั่ง authenticated โดยตั้งใจ — ตัวนั้นรับ props ที่มีราคา/secrets
 * ซึ่งห้ามหลุดออกหน้านี้ (ดูคอมเมนต์ security ใน page.tsx)
 */
export function FactList({ children }: { children: ReactNode }) {
  return <dl className="nxq-kv">{children}</dl>;
}

/** แถวที่ไม่มีค่า (ว่าง หรือกรอกไว้แค่ขีด) ไม่ถูกวาด */
export function Fact({ label, value, note, mono }: { label: string; value: string | null | undefined; note?: string | null; mono?: boolean }) {
  const text = cleanValue(value);
  if (!text) return null;
  return (
    <div>
      <dt>{label}</dt>
      <dd className={mono ? "mono" : undefined} translate={mono ? "no" : undefined}>
        {text}
        {note && <small>{note}</small>}
      </dd>
    </div>
  );
}
