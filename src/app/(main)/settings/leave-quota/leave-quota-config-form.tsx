"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { saveLeaveQuotaConfig } from "@/lib/actions/performance";
import type { LeaveType } from "@prisma/client";

export type LeaveQuotaRow = { type: LeaveType; label: string; current: number };

export function LeaveQuotaConfigForm({ rows }: { rows: LeaveQuotaRow[] }) {
  const [values, setValues] = useState<Record<string, string>>(
    Object.fromEntries(rows.map((r) => [r.type, String(r.current)]))
  );
  const [saving, setSaving] = useState(false);

  async function onSave() {
    setSaving(true);
    const res = await saveLeaveQuotaConfig(values);
    setSaving(false);
    if (res.ok) toast.success("บันทึกโควตาวันลาแล้ว");
    else toast.error(res.error ?? "บันทึกไม่สำเร็จ");
  }

  return (
    <Card className="rounded-[22px] p-5">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {rows.map((r) => (
          <label key={r.type} className="flex items-center justify-between gap-3 rounded-xl border border-border p-3">
            <span className="min-w-0 flex-1 truncate text-sm text-foreground">{r.label}</span>
            <span className="flex items-center gap-1.5">
              <input
                type="number" inputMode="numeric" min={1} max={365}
                value={values[r.type] ?? ""}
                onChange={(e) => setValues((v) => ({ ...v, [r.type]: e.target.value }))}
                className="w-16 rounded-lg border border-border bg-background px-2 py-1 text-right text-sm tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                aria-label={`โควตา${r.label} (วัน/ปี)`}
              />
              <span className="text-xs text-muted-foreground">วัน/ปี</span>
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
