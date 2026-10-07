"use client";

import { useId, useState } from "react";
import { ChevronDown, Plus } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { PM_CYCLE_LABEL } from "@/lib/pm-types";
import type { PmItemKindValue } from "@/lib/pm-item-result";
import "./nx-pm-dialogs.css";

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
  passfail: "ผ่าน / ไม่ผ่าน / N/A",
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
 * รายการตรวจตอนสร้าง PM (ใช้ร่วม add-pm-modal / bulk-pm-modal) — ADR 0024
 * พับเป็นแถวเดียว (ชื่อแม่แบบ + แถบ 1 ช่อง = 1 ข้อ) เพราะแผนส่วนใหญ่ใช้ตามแม่แบบโดยไม่แก้ กดเปิดเมื่อจะติ๊กออกหรือเพิ่มข้อ
 * เปิดเองเมื่อมีข้อผิดพลาด หรือเมื่อยังไม่มีข้อตรวจให้เลือกเลย (หมวดที่ไม่มีทั้งแม่แบบและรายการตั้งต้น)
 *
 * มีแม่แบบ (`templates` ไม่ว่าง): ข้อของแม่แบบติ๊กออกได้ด้วย `excluded` · หัวข้อกลุ่มเป็นหัวคั่น ไม่มี checkbox
 *   (ถ้าข้อใต้หัวข้อถูกติ๊กออกหมด server ตัดหัวข้อนั้นทิ้งให้เอง)
 * ไม่มีแม่แบบ: ใช้รายการข้อความตั้งต้น `plainItems` ติ๊กด้วย `extrasChecked` ชุดเดียวกับข้อที่เพิ่มเอง
 */
export function TemplateChecklistBox({
  templates,
  activeId,
  onActiveChange,
  excluded,
  onToggle,
  plainItems = [],
  extras,
  extrasChecked,
  onToggleExtra,
  onAddExtra,
  error,
}: {
  templates: PmTemplateOption[];
  activeId: number | null;
  onActiveChange: (id: number) => void;
  excluded: Set<number>;
  onToggle: (itemId: number) => void;
  plainItems?: string[];
  extras: string[];
  extrasChecked: Set<string>;
  onToggleExtra: (label: string) => void;
  onAddExtra: (label: string) => void;
  error?: string;
}) {
  const [custom, setCustom] = useState("");
  const [opened, setOpened] = useState(false);
  const bodyId = useId();
  const active = templates.find((t) => t.id === activeId) ?? templates[0] ?? null;

  // แถบ 1 ช่อง = 1 ข้อ เรียงตามลำดับที่เห็นในรายการ
  const tplChecks = active ? active.items.filter((i) => i.kind !== "section") : [];
  const plain = active ? [] : plainItems;
  const cells = [
    ...tplChecks.map((i) => !excluded.has(i.id)),
    ...plain.map((l) => extrasChecked.has(l)),
    ...extras.map((l) => extrasChecked.has(l)),
  ];
  const picked = cells.filter(Boolean).length;
  const open = opened || !!error || cells.length === 0;

  function add() {
    const v = custom.trim();
    if (!v) return;
    onAddExtra(v);
    setCustom("");
  }

  return (
    <section className="nxpw-sec" id="f-checklist" tabIndex={-1}>
      <button type="button" className="nxpw-dis" aria-expanded={open} aria-controls={bodyId} onClick={() => setOpened((v) => !v)}>
        <span className="a">
          <b>รายการตรวจ</b>
          <small>{active ? `${active.code} · ${active.name}` : "ไม่มีแม่แบบของหมวดนี้"}</small>
        </span>
        <span className="n">
          <b>{picked}</b> จาก {cells.length} ข้อ
        </span>
        <ChevronDown className="nxpw-ico" aria-hidden />
        {cells.length > 0 && (
          <span className="nxpw-fp" aria-hidden>
            {cells.map((on, i) => (
              <i key={i} className={on ? undefined : "off"} />
            ))}
          </span>
        )}
      </button>

      {open && (
        <div id={bodyId} className="nxpw-sec">
          {templates.length > 1 && active && (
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

          <div className="nxpw-list">
            {active?.items.map((it) =>
              it.kind === "section" ? (
                <p key={it.id} className="nxpw-grp">
                  {it.label}
                </p>
              ) : (
                <label key={it.id} className="nxpw-row">
                  <input type="checkbox" checked={!excluded.has(it.id)} onChange={() => onToggle(it.id)} />
                  <span className="t">
                    {it.label}
                    {it.required && <i> *</i>}
                  </span>
                  <span className="k">{it.kind === "number" ? `ตัวเลข ${rangeHint(it)}`.trim() : KIND_HINT[it.kind]}</span>
                </label>
              )
            )}
            {plain.map((label) => (
              <label key={`p-${label}`} className="nxpw-row">
                <input type="checkbox" checked={extrasChecked.has(label)} onChange={() => onToggleExtra(label)} />
                <span className="t">{label}</span>
                <span className="k">{KIND_HINT.passfail}</span>
              </label>
            ))}
            {extras.map((label) => (
              <label key={`x-${label}`} className="nxpw-row">
                <input type="checkbox" checked={extrasChecked.has(label)} onChange={() => onToggleExtra(label)} />
                <span className="t">{label}</span>
                <span className="k">เพิ่มเอง</span>
              </label>
            ))}
            {cells.length === 0 && <p className="nxpw-empty">พิมพ์ข้อตรวจเองในช่องด้านล่าง</p>}
            <div className="nxpw-add">
              <Input
                value={custom}
                onChange={(e) => setCustom(e.target.value)}
                placeholder="เพิ่มข้อตรวจเอง"
                aria-label="เพิ่มข้อตรวจเอง"
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    add();
                  }
                }}
              />
              <Button type="button" variant="outline" onClick={add}>
                <Plus aria-hidden /> เพิ่ม
              </Button>
            </div>
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className="nxpw-err">
          {error}
        </p>
      )}
    </section>
  );
}
