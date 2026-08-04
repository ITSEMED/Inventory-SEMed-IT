"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { saveLifecycleConfig } from "@/lib/actions/lifecycle";

export type CategoryLife = { code: string; nameTh: string; current: number; isDefault: boolean };

export function LifecycleConfigForm({ categories }: { categories: CategoryLife[] }) {
  const [values, setValues] = useState<Record<string, string>>(
    Object.fromEntries(categories.map((c) => [c.code, String(c.current)]))
  );
  const [saving, setSaving] = useState(false);

  async function onSave() {
    setSaving(true);
    const res = await saveLifecycleConfig(values);
    setSaving(false);
    if (res.ok) toast.success("บันทึกอายุใช้งานแล้ว");
    else toast.error(res.error ?? "บันทึกไม่สำเร็จ");
  }

  return (
    <Card className="rounded-[22px] p-5">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {categories.map((c) => (
          <label key={c.code} className="flex items-center justify-between gap-3 rounded-xl border border-border p-3">
            <span className="min-w-0 flex-1 truncate text-sm text-foreground">
              <span className="text-muted-foreground">{c.code}</span> {c.nameTh}
            </span>
            <span className="flex items-center gap-1.5">
              <input
                type="number" inputMode="numeric" min={1} max={20}
                value={values[c.code] ?? ""}
                onChange={(e) => setValues((v) => ({ ...v, [c.code]: e.target.value }))}
                className="w-16 rounded-lg border border-border bg-background px-2 py-1 text-right text-sm tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                aria-label={`อายุใช้งาน (ปี) ของ ${c.nameTh}`}
              />
              <span className="text-xs text-muted-foreground">ปี</span>
            </span>
          </label>
        ))}
      </div>
      <div className="mt-4 flex justify-end">
        <button
          onClick={onSave} disabled={saving}
          className="surface surface-interactive rounded-xl px-4 py-2 text-sm font-medium disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
        >
          {saving ? "กำลังบันทึก…" : "บันทึก"}
        </button>
      </div>
    </Card>
  );
}
