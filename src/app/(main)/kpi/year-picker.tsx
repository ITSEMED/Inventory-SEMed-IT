"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/select";

/**
 * เลือกปีของใบ KPI — เก็บไว้ใน URL เพื่อให้แชร์ลิงก์/กดย้อนกลับได้ (DESIGN.md §urlState)
 * ปีเป็น **ปีปฏิทิน** ไม่ใช่ปีงบประมาณ ต.ค.-ก.ย. ที่โมดูลงบประมาณ/PM ใช้ —
 * ฟอร์ม FM-MR-16-1 นับ ม.ค.-ธ.ค. จึงต้องยึดปีปฏิทินเสมอ
 */
export function KpiYearPicker({ years, current }: { years: number[]; current: number }) {
  const router = useRouter();
  const params = useSearchParams();
  const [pending, startTransition] = useTransition();

  return (
    <Field label="ปีของใบ KPI" className="max-w-[12rem]">
      <Select
        value={String(current)}
        disabled={pending}
        onChange={(e) => {
          const next = new URLSearchParams(params.toString());
          next.set("year", e.target.value);
          startTransition(() => router.push(`?${next.toString()}`));
        }}
      >
        {years.map((y) => (
          <option key={y} value={y}>
            พ.ศ. {y + 543}
          </option>
        ))}
      </Select>
    </Field>
  );
}
