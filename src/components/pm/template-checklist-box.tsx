"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { PM_CYCLE_LABEL } from "@/lib/pm-types";
import type { PmItemKindValue } from "@/lib/pm-item-result";

export type PmTemplateOption = {
  id: number;
  code: string;
  name: string;
  deviceType: string;
  cycle: string;
  version: number;
  items: { id: number; kind: PmItemKindValue; label: string; unit: string | null; minValue: number | null; maxValue: number | null; required: boolean }[];
};

const KIND_HINT: Record<PmItemKindValue, string> = {
  section: "",
  passfail: "ผ่าน/ไม่ผ่าน/N/A",
  number: "ตัวเลข",
  text: "ข้อความ",
};

function rangeHint(it: PmTemplateOption["items"][number]): string {
  const u = it.unit ? ` ${it.unit}` : "";
  if (it.minValue != null && it.maxValue != null) return `${it.minValue}–${it.maxValue}${u}`;
  if (it.minValue != null) return `≥ ${it.minValue}${u}`;
  if (it.maxValue != null) return `≤ ${it.maxValue}${u}`;
  return "";
}

/**
 * กล่องเลือกข้อตรวจจากแม่แบบ Checklist ตอนสร้าง PM (ใช้ร่วม add-pm-modal / bulk-pm-modal) — ADR 0024
 * เลือกแม่แบบ (กรองตามชนิดอุปกรณ์แล้วโดยผู้เรียก) · ติ๊กข้อออกได้ · เพิ่มข้อเอง (ผ่าน/ไม่ผ่าน/N/A) ได้
 * หัวข้อกลุ่มแสดงเป็นหัวคั่น ไม่มี checkbox (ถ้าข้อใต้หัวข้อถูกติ๊กออกหมด server ตัดหัวข้อนั้นทิ้งให้เอง)
 */
export function TemplateChecklistBox({
  templates,
  activeId,
  onActiveChange,
  excluded,
  onToggle,
  extras,
  extrasChecked,
  onToggleExtra,
  onAddExtra,
  error,
  summary,
}: {
  templates: PmTemplateOption[];
  activeId: number;
  onActiveChange: (id: number) => void;
  excluded: Set<number>;
  onToggle: (itemId: number) => void;
  extras: string[];
  extrasChecked: Set<string>;
  onToggleExtra: (label: string) => void;
  onAddExtra: (label: string) => void;
  error?: string;
  summary: string;
}) {
  const [custom, setCustom] = useState("");
  const active = templates.find((t) => t.id === activeId) ?? templates[0];
  if (!active) return null;

  function add() {
    const v = custom.trim();
    if (!v) return;
    onAddExtra(v);
    setCustom("");
  }

  return (
    <div className="space-y-3">
      {templates.length > 1 && (
        <Field label="แม่แบบ Checklist" hint="เลือกรอบ/ชุดรายการตรวจที่จะใช้กับงานนี้">
          <Select value={active.id} onChange={(e) => onActiveChange(Number(e.target.value))}>
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.code} · {t.name} ({PM_CYCLE_LABEL[t.cycle] ?? t.cycle})
              </option>
            ))}
          </Select>
        </Field>
      )}

      <Field label="รายการตรวจสอบ (Checklist)" required error={error} id="f-checklist">
        <div className="space-y-1.5 rounded-xl border border-border p-3">
          {templates.length === 1 && (
            <p className="text-2xs text-muted-foreground">
              แม่แบบ {active.code} · {active.name} (v{active.version})
            </p>
          )}
          {active.items.map((it) =>
            it.kind === "section" ? (
              <p key={it.id} className="pt-1.5 text-xs font-semibold text-foreground">
                {it.label}
              </p>
            ) : (
              <label key={it.id} className="flex min-h-9 items-center gap-2 text-xs">
                <input type="checkbox" checked={!excluded.has(it.id)} onChange={() => onToggle(it.id)} className="h-4 w-4 shrink-0 rounded border-border accent-primary" />
                <span className="min-w-0 flex-1 text-foreground">
                  {it.label}
                  {it.required && <span className="text-destructive"> *</span>}
                </span>
                <span className="shrink-0 text-2xs text-muted-foreground">{it.kind === "number" ? `ตัวเลข ${rangeHint(it)}`.trim() : KIND_HINT[it.kind]}</span>
              </label>
            )
          )}
          {extras.map((label) => (
            <label key={label} className="flex min-h-9 items-center gap-2 text-xs">
              <input type="checkbox" checked={extrasChecked.has(label)} onChange={() => onToggleExtra(label)} className="h-4 w-4 shrink-0 rounded border-border accent-primary" />
              <span className="min-w-0 flex-1 text-foreground">{label}</span>
              <span className="shrink-0 text-2xs text-muted-foreground">เพิ่มเอง</span>
            </label>
          ))}
          <div className="flex gap-2 pt-1">
            <Input
              value={custom}
              onChange={(e) => setCustom(e.target.value)}
              placeholder="เพิ่มรายการเอง…"
              aria-label="เพิ่มรายการตรวจเอง"
              className="h-8 text-xs"
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  add();
                }
              }}
            />
            <Button type="button" size="sm" variant="outline" onClick={add}>
              <Plus className="h-3.5 w-3.5" aria-hidden /> เพิ่ม
            </Button>
          </div>
        </div>
        {!error && <p className="mt-1.5 text-xs text-muted-foreground">{summary}</p>}
      </Field>
    </div>
  );
}
