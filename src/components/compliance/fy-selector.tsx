"use client";

import { Select } from "@/components/ui/select";
import { useRouter } from "next/navigation";

/** ตัวเลือกปีงบของรายงาน ISO Compliance (ธีม nx) — เปลี่ยนแล้วโหลดหน้าใหม่ผ่าน ?fy= */
export function FySelector({ value, years }: { value: number; years: number[] }) {
  const router = useRouter();
  return (
    <Select
      className="nxdm-in" style={{ width: "auto", cursor: "pointer" }}
      aria-label="ปีงบของรายงาน"
      value={value}
      onChange={(e) => router.push(`/reports/compliance?fy=${e.target.value}`)}
    >
      {years.map((y) => <option key={y} value={y}>ปีงบ {y}</option>)}
    </Select>
  );
}
