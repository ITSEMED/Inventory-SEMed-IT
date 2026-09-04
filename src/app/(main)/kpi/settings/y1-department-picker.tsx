"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { saveKpiProjectDepartments } from "@/lib/actions/kpi";

type Dept = { id: number; name: string };

export function Y1DepartmentPicker({ departments, selectedIds }: { departments: Dept[]; selectedIds: number[] }) {
  const [selected, setSelected] = React.useState<number[]>(selectedIds);
  const [saving, setSaving] = React.useState(false);
  const [msg, setMsg] = React.useState("");

  const dirty = JSON.stringify([...selected].sort()) !== JSON.stringify([...selectedIds].sort());

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {departments.map((d) => {
          const on = selected.includes(d.id);
          return (
            <label
              key={d.id}
              className={
                "cursor-pointer select-none rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-all " +
                (on ? "neb-pill-active" : "neb-pill")
              }
            >
              <input
                type="checkbox"
                className="sr-only"
                checked={on}
                onChange={() => setSelected((ids) => (ids.includes(d.id) ? ids.filter((x) => x !== d.id) : [...ids, d.id]))}
              />
              {d.name}
              <span className="sr-only">{on ? " (นับเข้า KPI Y1)" : " (ไม่นับเข้า KPI Y1)"}</span>
            </label>
          );
        })}
      </div>
      <div className="flex items-center gap-2">
        <Button
          type="button"
          size="sm"
          disabled={!dirty || saving}
          onClick={async () => {
            setSaving(true);
            setMsg("");
            const res = await saveKpiProjectDepartments(selected);
            setSaving(false);
            setMsg(res.success ? "บันทึกแล้ว" : res.error ?? "บันทึกไม่สำเร็จ");
          }}
        >
          {saving ? "กำลังบันทึก…" : "บันทึก"}
        </Button>
        {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
      </div>
      {selected.length === 0 && (
        <p className="text-xs text-destructive">ยังไม่ได้เลือกแผนก — KPI Y1 จะแสดง &ldquo;คำนวณไม่ได้&rdquo; จนกว่าจะเลือกอย่างน้อย 1 แผนก</p>
      )}
    </div>
  );
}
