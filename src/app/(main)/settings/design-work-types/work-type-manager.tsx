"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, ChevronUp, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { SectionCard } from "@/components/ui/section-card";
import { useConfirm } from "@/components/ui/use-confirm";
import { saveDesignWorkTypes } from "@/lib/actions/design-work-types";

/**
 * ตัวแก้รายการ "ลักษณะงาน" ของฟอร์ม /design-request — แก้ทั้งชุดแล้วกดบันทึกครั้งเดียว
 * (ทั้งรายการเก็บเป็นค่าเดียวใน AppSetting จึงไม่มี action แยกรายบรรทัดให้เรียก)
 */
export function DesignWorkTypeManager({ initial }: { initial: string[] }) {
  const router = useRouter();
  const { confirm, dialog } = useConfirm();
  const [items, setItems] = React.useState<string[]>(initial);
  const [draft, setDraft] = React.useState("");
  const [draftError, setDraftError] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [msg, setMsg] = React.useState("");
  const [err, setErr] = React.useState("");

  const dirty = items.length !== initial.length || items.some((v, i) => v !== initial[i]);

  function update(next: string[]) {
    setItems(next);
    setMsg("");
    setErr("");
  }

  function add() {
    const t = draft.trim();
    if (!t) { setDraftError("กรุณาพิมพ์ชื่อตัวเลือกก่อนเพิ่ม"); return; }
    if (items.some((x) => x === t)) {
      setDraftError(`มี "${t}" อยู่แล้ว`);
      return;
    }
    setDraftError("");
    update([...items, t]);
    setDraft("");
  }

  function move(index: number, dir: -1 | 1) {
    const to = index + dir;
    if (to < 0 || to >= items.length) return;
    const next = [...items];
    [next[index], next[to]] = [next[to], next[index]];
    update(next);
  }

  async function remove(index: number) {
    const ok = await confirm({
      title: `ลบ "${items[index]}" ออกจากตัวเลือก?`,
      description: "คำร้องเก่าที่เคยเลือกค่านี้ไว้ยังเก็บข้อความเดิมไว้ครบ — จะหายไปเฉพาะจากตัวเลือกของใบใหม่เท่านั้น",
      confirmLabel: "ลบตัวเลือก",
      tone: "destructive",
    });
    if (!ok) return;
    update(items.filter((_, i) => i !== index));
  }

  async function save() {
    setBusy(true);
    setMsg("");
    setErr("");
    const res = await saveDesignWorkTypes(items);
    setBusy(false);
    if (res.ok) {
      setMsg("บันทึกแล้ว — ฟอร์มขอผลิตงานกราฟิกใช้ตัวเลือกชุดใหม่ทันที");
      router.refresh();
    } else setErr(res.error ?? "บันทึกไม่สำเร็จ");
  }

  return (
    <SectionCard title="ตัวเลือกลักษณะงาน">
      <p className="mb-3 text-sm text-muted-foreground">
        เรียงตามลำดับที่จะแสดงใน dropdown ของฟอร์ม — ผู้ขอเลือกได้ 1 ค่าต่อคำร้อง
      </p>
      <ul className="space-y-2">
        {items.map((item, i) => (
          <li key={`${item}-${i}`} className="flex items-center gap-2 rounded-xl border border-border-strong bg-muted/10 px-3 py-2">
            <span className="w-6 shrink-0 text-center text-xs tabular-nums text-muted-foreground">{i + 1}</span>
            <Input
              value={item}
              aria-label={`ชื่อตัวเลือกลำดับที่ ${i + 1}`}
              onChange={(e) => update(items.map((x, j) => (j === i ? e.target.value : x)))}
              className="min-w-0 flex-1"
            />
            <div className="flex shrink-0 items-center gap-1">
              <Button type="button" variant="ghost" size="icon" aria-label={`เลื่อน "${item}" ขึ้น`} disabled={i === 0} onClick={() => move(i, -1)}>
                <ChevronUp className="h-4 w-4" />
              </Button>
              <Button type="button" variant="ghost" size="icon" aria-label={`เลื่อน "${item}" ลง`} disabled={i === items.length - 1} onClick={() => move(i, 1)}>
                <ChevronDown className="h-4 w-4" />
              </Button>
              <Button type="button" variant="ghost" size="icon" aria-label={`ลบตัวเลือก "${item}"`} onClick={() => remove(i)}>
                <Trash2 className="h-4 w-4 text-destructive" />
              </Button>
            </div>
          </li>
        ))}
      </ul>

      <div className="mt-4 flex flex-wrap items-end gap-2">
        <Field label="เพิ่มตัวเลือกใหม่" error={draftError} className="min-w-[200px] flex-1">
          <Input
            value={draft}
            placeholder="เช่น สติกเกอร์"
            onChange={(e) => { setDraft(e.target.value); if (draftError) setDraftError(""); }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                add();
              }
            }}
          />
        </Field>
        <Button type="button" variant="outline" onClick={add}>
          <Plus className="mr-1.5 h-4 w-4" />
          เพิ่ม
        </Button>
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-border pt-4">
        <Button type="button" onClick={save} disabled={busy || !dirty}>
          {busy ? "กำลังบันทึก…" : "บันทึกตัวเลือก"}
        </Button>
        {dirty && !busy && <span className="text-sm text-warm">ยังไม่ได้บันทึกการเปลี่ยนแปลง</span>}
        {msg && <span className="text-sm text-primary">{msg}</span>}
        {err && (
          <span role="alert" className="text-sm text-destructive">
            {err}
          </span>
        )}
      </div>
      {dialog}
    </SectionCard>
  );
}
