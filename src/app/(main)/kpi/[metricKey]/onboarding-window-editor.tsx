"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { updateKpiMetric } from "@/lib/actions/kpi";

/**
 * แก้เกณฑ์ "ทันเวลา" ของ M1 (onboarding_ontime) เอง — เดิม hardcode 1 วันทำการในโค้ด
 * ผู้ใช้ขอ 2569-09-02 เพราะผู้บริหารบางรายอาจไม่ว่างอนุมัติทันภายใน 1 วันทำการเสมอไป
 * เฉพาะ kpi:admin เท่านั้นที่แก้ได้ (กระทบตัวตัดสินผ่าน/ไม่ผ่านของทุกงวดที่ยังไม่ล็อก)
 */
export function OnboardingWindowEditor({ metricId, currentDays }: { metricId: number; currentDays: number | null }) {
  const router = useRouter();
  const [editing, setEditing] = React.useState(false);
  const [value, setValue] = React.useState(String(currentDays ?? 1));
  const [saving, setSaving] = React.useState(false);
  const [msg, setMsg] = React.useState("");

  if (!editing) {
    return (
      <p className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        เกณฑ์ทันเวลาปัจจุบัน: <span className="font-semibold text-foreground">{currentDays ?? 1} วันทำการ</span>
        <Button type="button" variant="outline" size="sm" className="h-6 px-2 text-2xs" onClick={() => setEditing(true)}>
          แก้เกณฑ์
        </Button>
      </p>
    );
  }

  return (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      <Input
        type="number"
        min={1}
        step={1}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        className="h-8 w-20 text-xs"
        aria-label="เกณฑ์ทันเวลาของ M1 เป็นวันทำการ"
      />
      <span className="text-xs text-muted-foreground">วันทำการ</span>
      <Button
        type="button" size="sm" className="h-8" loading={saving}
        onClick={async () => {
          const n = Number(value);
          setSaving(true);
          setMsg("");
          const res = await updateKpiMetric({ id: metricId, onboardingWindowDays: n });
          setSaving(false);
          if (res.success) { setEditing(false); router.refresh(); }
          else setMsg(res.error ?? "บันทึกไม่สำเร็จ");
        }}
      >
        บันทึก
      </Button>
      <Button type="button" variant="ghost" size="sm" className="h-8" disabled={saving} onClick={() => { setEditing(false); setValue(String(currentDays ?? 1)); setMsg(""); }}>
        ยกเลิก
      </Button>
      {msg && <span className="w-full text-2xs text-destructive">{msg}</span>}
    </div>
  );
}
