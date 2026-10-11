"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { savePmAutoCheckConfig } from "@/lib/actions/pm-auto-check";
import { PM_RULE_DEFS, resolveThreshold, type PmAutoCheckConfig, type PmRuleKey } from "@/lib/pm-auto-check";
import { ConfigPage, NumStepper, SaveBar, Switch, clampInt } from "@/components/settings/nx-config-parts";
import type { PmDeviceType } from "@prisma/client";

const DEVICE_TYPE_LABEL: Record<string, string> = { computer: "เครื่องคอมพิวเตอร์", server: "เซิร์ฟเวอร์" };
const RULE_KEYS = Object.keys(PM_RULE_DEFS) as PmRuleKey[];

/** ชื่อสั้นและผลของแต่ละเกณฑ์เป็นภาษาคน — ต้องตรงกับ evaluateRule() ใน lib/pm-auto-check.ts (แก้ที่นั่นต้องแก้ที่นี่) */
const RULE_TEXT: Record<PmRuleKey, { title: string; effect: string }> = {
  disk_free_space: { title: "พื้นที่ Disk เหลือขั้นต่ำ", effect: "ติ๊กให้เมื่อดิสก์ลูกที่เหลือน้อยที่สุดยังเหลือไม่ต่ำกว่านี้" },
  os_patch_age: { title: "แพตช์ Windows ล่าสุด ต้องไม่เกิน", effect: "ติ๊กให้เมื่อลงแพตช์ครั้งล่าสุดไม่เก่ากว่านี้" },
  hardware_health: { title: "สุขภาพฮาร์ดแวร์", effect: "ติ๊กให้เมื่อดิสก์ไม่ขึ้นผิดปกติ สึกหรอต่ำกว่า 90% และ CPU ต่ำกว่า 90°C" },
  edr_installed: { title: "ติดตั้ง EDR", effect: "ติ๊กให้เมื่อพบ EDR บนเครื่อง" },
  no_blacklisted_software: { title: "ไม่มีซอฟต์แวร์ต้องห้าม", effect: "ติ๊กให้เมื่อไม่พบซอฟต์แวร์ในรายการต้องห้าม" },
};
const UNIT = { min_percent: "%", max_days: "วัน" } as const;
const MAX = { min_percent: 100, max_days: 365 } as const;

/** ค่าในฟอร์ม: ตัวเลขเก็บเป็นข้อความระหว่างพิมพ์ · boolean = เปิด/ปิดเกณฑ์ */
type Cell = string | boolean;
type State = Record<string, Cell>;
const cellKey = (dt: PmDeviceType, key: PmRuleKey) => `${dt}:${key}`;

function initState(deviceTypes: PmDeviceType[], config: PmAutoCheckConfig): State {
  const init: State = {};
  for (const dt of deviceTypes) {
    for (const key of RULE_KEYS) {
      const resolved = resolveThreshold(config, dt, key);
      // resolveThreshold คืน null เมื่อผู้ใช้ปิด rule นี้ไว้ตรงๆ — แยกจาก "ยังไม่เคยตั้งค่า" ให้สวิตช์โชว์ว่าปิดอยู่จริง
      init[cellKey(dt, key)] = PM_RULE_DEFS[key].kind === "boolean" ? resolved !== null && resolved !== false : String(resolved === null || typeof resolved === "boolean" ? (PM_RULE_DEFS[key].defaultThreshold ?? 0) : resolved);
    }
  }
  return init;
}

export function PmAutoCheckForm({ deviceTypes, config }: { deviceTypes: PmDeviceType[]; config: PmAutoCheckConfig }) {
  const router = useRouter();
  const [base, setBase] = useState<State>(() => initState(deviceTypes, config));
  const [values, setValues] = useState<State>(() => initState(deviceTypes, config));
  const [saving, setSaving] = useState(false);

  const norm = (state: State, dt: PmDeviceType, key: PmRuleKey): number | boolean => {
    const def = PM_RULE_DEFS[key], raw = state[cellKey(dt, key)];
    return def.kind === "boolean" ? raw === true : clampInt(String(raw), 0, MAX[def.kind]);
  };
  const cells = deviceTypes.flatMap((dt) => RULE_KEYS.map((key) => [dt, key] as const));
  const dirtyCount = cells.filter(([dt, key]) => norm(values, dt, key) !== norm(base, dt, key)).length;

  async function onSave() {
    setSaving(true);
    const payload: PmAutoCheckConfig = {};
    for (const dt of deviceTypes) payload[dt] = Object.fromEntries(RULE_KEYS.map((key) => [key, norm(values, dt, key)]));
    const res = await savePmAutoCheckConfig(payload);
    setSaving(false);
    if (!res.success) { toast.error(res.error ?? "บันทึกไม่สำเร็จ"); return; }
    const clean: State = Object.fromEntries(cells.map(([dt, key]) => { const n = norm(values, dt, key); return [cellKey(dt, key), typeof n === "number" ? String(n) : n]; }));
    setValues(clean); setBase(clean);
    toast.success("บันทึกเกณฑ์ auto-check แล้ว");
    router.refresh();
  }

  return (
    <ConfigPage title="เกณฑ์ auto-check งาน PM" sub="Agent ติ๊กเช็คลิสต์ PM ให้เองเมื่อข้อมูลเครื่องตรงเกณฑ์ · ช่างยกเลิกติ๊กได้เสมอ">
      <div className="nxcfg-sec">
        <h2>ใช้กับงาน PM ของเครื่องคอมพิวเตอร์และเซิร์ฟเวอร์ที่ผูก Agent และสแกนเต็มภายใน 3 วันล่าสุดเท่านั้น · เครื่องอื่นติ๊กมือตามปกติ</h2>
        <section className="nx-card nx-still nxcfg-card">
          <div className="nxcfg-mx hd">
            <span>เกณฑ์</span>
            {deviceTypes.map((dt) => <span key={dt}>{DEVICE_TYPE_LABEL[dt] ?? dt}</span>)}
          </div>
          {RULE_KEYS.map((key) => {
            const def = PM_RULE_DEFS[key], text = RULE_TEXT[key];
            return (
              <div key={key} className="nxcfg-mx">
                <div className="nxcfg-lab" style={{ display: "grid" }}>
                  <b>{text.title}</b>
                  <small>{text.effect} · ค่าเริ่มต้น {def.kind === "boolean" ? "เปิดใช้" : `${def.defaultThreshold} ${UNIT[def.kind]}`}</small>
                </div>
                {deviceTypes.map((dt) => {
                  const k = cellKey(dt, key), name = DEVICE_TYPE_LABEL[dt] ?? dt;
                  return (
                    <div key={dt}>
                      <span className="who">{name}</span>
                      {def.kind === "boolean" ? (
                        <Switch checked={values[k] === true} disabled={saving} label={`${text.title} สำหรับ ${name}`} onChange={(on) => setValues((v) => ({ ...v, [k]: on }))} />
                      ) : (
                        <>
                          <NumStepper value={String(values[k])} min={0} max={MAX[def.kind]} label={`${text.title} สำหรับ ${name}`} disabled={saving}
                            onChange={(val) => setValues((v) => ({ ...v, [k]: val }))} />
                          <span className="nxcfg-unit">{UNIT[def.kind]}</span>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </section>
      </div>
      <SaveBar dirtyCount={dirtyCount} saving={saving} onSave={onSave} onUndo={() => setValues(base)} />
    </ConfigPage>
  );
}
