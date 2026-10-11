"use client";

import { useState, type CSSProperties } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { saveLifecycleConfig } from "@/lib/actions/lifecycle";
import { ConfigPage, NumStepper, OwnTag, ResetButton, SaveBar, clampInt } from "@/components/settings/nx-config-parts";

/** current = ค่าที่มีผลตอนนี้ · def = ค่าเริ่มต้นของหมวด · count = จำนวนอุปกรณ์ในหมวด (บอกว่าแก้แล้วกระทบกี่ชิ้น) */
export type CategoryLife = { code: string; nameTh: string; current: number; def: number; count: number };

const MIN = 1, MAX = 20;
const toValues = (rows: CategoryLife[]) => Object.fromEntries(rows.map((c) => [c.code, String(c.current)]));

export function LifecycleConfigForm({ categories }: { categories: CategoryLife[] }) {
  const router = useRouter();
  const [base, setBase] = useState<Record<string, string>>(() => toValues(categories));
  const [values, setValues] = useState<Record<string, string>>(() => toValues(categories));
  const [saving, setSaving] = useState(false);

  const yearsOf = (code: string) => clampInt(values[code] ?? "", MIN, MAX);
  const dirtyCount = categories.filter((c) => yearsOf(c.code) !== clampInt(base[c.code] ?? "", MIN, MAX)).length;
  const longest = Math.max(10, ...categories.map((c) => yearsOf(c.code)));

  async function onSave() {
    setSaving(true);
    // หมวดที่เท่าค่าเริ่มต้นส่งเป็นว่าง = ไม่เก็บค่าตั้งทับ (action ตัดค่าว่างออกเอง) — ป้าย "ตั้งเอง" จึงหมายถึงต่างจากค่าเริ่มต้นจริง
    const payload = Object.fromEntries(categories.map((c) => [c.code, yearsOf(c.code) === c.def ? "" : String(yearsOf(c.code))]));
    const res = await saveLifecycleConfig(payload);
    setSaving(false);
    if (!res.ok) { toast.error(res.error ?? "บันทึกไม่สำเร็จ"); return; }
    const clean = Object.fromEntries(categories.map((c) => [c.code, String(yearsOf(c.code))]));
    setValues(clean); setBase(clean);
    toast.success("บันทึกอายุใช้งานแล้ว");
    router.refresh();
  }

  return (
    <ConfigPage title="อายุใช้งานอุปกรณ์" sub={`ใช้คำนวณค่าเสื่อมและแผนเปลี่ยนเครื่อง · ตั้งได้ ${MIN}–${MAX} ปีต่อหมวด`}>
      <section className="nx-card nx-still nxcfg-card">
        <div className="nxcfg-life">
          {categories.map((c) => {
            const years = yearsOf(c.code);
            const own = years !== c.def;
            return (
              <div key={c.code} className="nxcfg-row">
                <div className="nxcfg-lab">
                  <b><code>{c.code}</code>{c.nameTh}<OwnTag show={own} /></b>
                  <small>ค่าเริ่มต้น {c.def} ปี · {c.count > 0 ? `มี ${c.count} ชิ้นในหมวดนี้` : "ยังไม่มีอุปกรณ์ในหมวดนี้"}</small>
                  <div className="nxcfg-bar"><i style={{ "--p": `${Math.round((years / longest) * 100)}%` } as CSSProperties} /></div>
                </div>
                <div className="nxcfg-ctl">
                  <NumStepper value={values[c.code] ?? ""} min={MIN} max={MAX} label={`อายุใช้งาน (ปี) ของ ${c.nameTh}`} disabled={saving}
                    onChange={(v) => setValues((prev) => ({ ...prev, [c.code]: v }))} />
                  <span className="nxcfg-unit">ปี</span>
                  <ResetButton show={own} label={c.nameTh} onClick={() => setValues((prev) => ({ ...prev, [c.code]: String(c.def) }))} />
                </div>
              </div>
            );
          })}
        </div>
      </section>
      <SaveBar dirtyCount={dirtyCount} saving={saving} onSave={onSave} onUndo={() => setValues(base)} />
    </ConfigPage>
  );
}
