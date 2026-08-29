"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { savePmAutoCheckConfig } from "@/lib/actions/pm-auto-check";
import { PM_RULE_DEFS, resolveThreshold, type PmAutoCheckConfig, type PmRuleKey } from "@/lib/pm-auto-check";
import type { PmDeviceType } from "@prisma/client";

const DEVICE_TYPE_LABEL: Record<string, string> = { computer: "เครื่องคอมพิวเตอร์", server: "เซิร์ฟเวอร์" };

type CellValue = number | boolean;
type ConfigState = Partial<Record<PmDeviceType, Partial<Record<PmRuleKey, CellValue>>>>;

export function PmAutoCheckForm({ deviceTypes, config }: { deviceTypes: PmDeviceType[]; config: PmAutoCheckConfig }) {
  const [values, setValues] = useState<ConfigState>(() => {
    const init: ConfigState = {};
    for (const dt of deviceTypes) {
      init[dt] = {};
      for (const key of Object.keys(PM_RULE_DEFS) as PmRuleKey[]) {
        const resolved = resolveThreshold(config, dt, key);
        // resolveThreshold คืน null เมื่อผู้ใช้ปิด rule นี้ไว้ตรงๆ — ค่าเริ่มต้นในฟอร์มต้องแยกให้ออกจาก
        // "ยังไม่เคยตั้งค่า" (undefined) เพื่อให้ checkbox โชว์ว่าปิดอยู่จริง ไม่ใช่แค่ยังไม่ได้กด
        init[dt][key] = resolved === null ? false : resolved;
      }
    }
    return init;
  });
  const [saving, setSaving] = useState(false);

  function setCell(dt: PmDeviceType, key: PmRuleKey, value: CellValue) {
    setValues((v) => ({ ...v, [dt]: { ...v[dt], [key]: value } }));
  }

  async function onSave() {
    setSaving(true);
    const res = await savePmAutoCheckConfig(values);
    setSaving(false);
    if (res.success) toast.success("บันทึกเกณฑ์ auto-check แล้ว");
    else toast.error(res.error ?? "บันทึกไม่สำเร็จ");
  }

  return (
    <Card className="overflow-x-auto p-5">
      <table className="w-full min-w-[560px] text-sm">
        <thead className="text-xs text-muted-foreground">
          <tr className="text-left">
            <th className="py-1.5 pr-2">เกณฑ์ (rule)</th>
            {deviceTypes.map((dt) => (
              <th key={dt} className="py-1.5 pr-2">{DEVICE_TYPE_LABEL[dt] ?? dt}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {(Object.entries(PM_RULE_DEFS) as [PmRuleKey, (typeof PM_RULE_DEFS)[PmRuleKey]][]).map(([key, def]) => (
            <tr key={key} className="border-t border-border/50">
              <td className="py-2 pr-2 text-foreground">{def.label}</td>
              {deviceTypes.map((dt) => {
                const val = values[dt]?.[key];
                if (def.kind === "boolean") {
                  return (
                    <td key={dt} className="py-2 pr-2">
                      <label className="flex items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={val === true}
                          onChange={(e) => setCell(dt, key, e.target.checked)}
                          className="h-4 w-4 rounded border-border accent-primary"
                          aria-label={`เปิด ${def.label} สำหรับ ${DEVICE_TYPE_LABEL[dt] ?? dt}`}
                        />
                        <span className="text-xs text-muted-foreground">เปิดใช้</span>
                      </label>
                    </td>
                  );
                }
                return (
                  <td key={dt} className="py-2 pr-2">
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number" inputMode="numeric" min={0}
                        value={typeof val === "number" ? val : ""}
                        onChange={(e) => setCell(dt, key, e.target.value === "" ? 0 : Number(e.target.value))}
                        className="w-20 rounded-lg border border-border bg-background px-2 py-1 text-right text-sm tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                        aria-label={`${def.label} สำหรับ ${DEVICE_TYPE_LABEL[dt] ?? dt}`}
                      />
                      <span className="text-xs text-muted-foreground">{def.kind === "min_percent" ? "%" : "วัน"}</span>
                    </div>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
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
