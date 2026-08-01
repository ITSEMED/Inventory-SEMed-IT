import type { ReactNode } from "react";

/**
 * แถวข้อมูล label/value ของหน้าสาธารณะ /pm/[token]
 * เขียนแยกจาก AssetInfoFields ฝั่ง authenticated โดยตั้งใจ — ตัวนั้นรับ props ที่มีราคา/secrets
 * ซึ่งห้ามหลุดออกหน้านี้ (ดูคอมเมนต์ security ใน page.tsx)
 */
export function FactGrid({ children }: { children: ReactNode }) {
  return <dl className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">{children}</dl>;
}

export function Fact({ label, value, mono }: { label: string; value: ReactNode; mono?: boolean }) {
  if (value == null || value === "") return null;
  return (
    <div className="min-w-0">
      <dt className="text-2xs text-muted-foreground">{label}</dt>
      <dd className={`mt-0.5 text-sm text-foreground ${mono ? "break-all font-mono text-xs" : "break-words"}`}>{value}</dd>
    </div>
  );
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-6 space-y-3">
      <h2 className="text-sm font-semibold text-foreground">{title}</h2>
      {children}
    </section>
  );
}
