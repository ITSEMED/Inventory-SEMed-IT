"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { saveLeaveQuotaConfig } from "@/lib/actions/performance";
import { ConfigPage, NumStepper, OwnTag, ResetButton, SaveBar, clampInt } from "@/components/settings/nx-config-parts";
import type { LeaveType } from "@prisma/client";

/** current = ค่าที่มีผลตอนนี้ · def = ค่าเริ่มต้นของประเภท */
export type LeaveQuotaRow = { type: LeaveType; label: string; current: number; def: number };

const MIN = 1, MAX = 365;
const toValues = (rows: LeaveQuotaRow[]) => Object.fromEntries(rows.map((r) => [r.type, String(r.current)]));

export function LeaveQuotaConfigForm({ rows }: { rows: LeaveQuotaRow[] }) {
  const router = useRouter();
  const [base, setBase] = useState<Record<string, string>>(() => toValues(rows));
  const [values, setValues] = useState<Record<string, string>>(() => toValues(rows));
  const [saving, setSaving] = useState(false);

  const daysOf = (type: string) => clampInt(values[type] ?? "", MIN, MAX);
  const dirtyCount = rows.filter((r) => daysOf(r.type) !== clampInt(base[r.type] ?? "", MIN, MAX)).length;

  async function onSave() {
    setSaving(true);
    // ประเภทที่เท่าค่าเริ่มต้นส่งเป็นว่าง = ไม่เก็บค่าตั้งทับ (action ตัดค่าว่างออกเอง)
    const payload = Object.fromEntries(rows.map((r) => [r.type, daysOf(r.type) === r.def ? "" : String(daysOf(r.type))]));
    const res = await saveLeaveQuotaConfig(payload);
    setSaving(false);
    if (!res.ok) { toast.error(res.error ?? "บันทึกไม่สำเร็จ"); return; }
    const clean = Object.fromEntries(rows.map((r) => [r.type, String(daysOf(r.type))]));
    setValues(clean); setBase(clean);
    toast.success("บันทึกโควตาวันลาแล้ว");
    router.refresh();
  }

  return (
    <ConfigPage title="โควตาวันลา" sub="จำนวนวันลามาตรฐานต่อปี ต่อประเภท · ใช้แสดงในหน้า IT Performance Board">
      <div className="nxcfg-tiles">
        {rows.map((r) => {
          const days = daysOf(r.type);
          const own = days !== r.def;
          return (
            <section key={r.type} className="nx-card nx-still nxcfg-tile">
              <h3>{r.label} <OwnTag show={own} /></h3>
              <strong>{days}<span>วัน/ปี</span></strong>
              <div className="nxcfg-ctl">
                <NumStepper value={values[r.type] ?? ""} min={MIN} max={MAX} label={`โควตา${r.label} (วัน/ปี)`} disabled={saving}
                  onChange={(v) => setValues((prev) => ({ ...prev, [r.type]: v }))} />
                <ResetButton show={own} label={r.label} onClick={() => setValues((prev) => ({ ...prev, [r.type]: String(r.def) }))} />
              </div>
              <small>ค่าเริ่มต้น {r.def} วัน/ปี</small>
            </section>
          );
        })}
      </div>
      <SaveBar dirtyCount={dirtyCount} saving={saving} onSave={onSave} onUndo={() => setValues(base)} />
    </ConfigPage>
  );
}
