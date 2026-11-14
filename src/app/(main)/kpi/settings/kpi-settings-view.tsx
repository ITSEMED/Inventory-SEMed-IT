"use client";

import { Select } from "@/components/ui/select";
import { useState, useTransition } from "react";
import Link from "@/components/ui/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, ChevronRight, Pencil, Search, Undo2 } from "lucide-react";
import { DataPage, Tag } from "@/components/settings/nx-data-parts";
import { KpiFormLayoutEditor } from "@/components/settings/kpi-form-layout-editor";
import "@/components/settings/nx-settings-forms.css";
import "@/components/settings/nx-settings-kpi.css";
import { saveKpiProjectDepartments, updateKpiMetric } from "@/lib/actions/kpi";
import { KPI_ROLE_ORDER, kpiRoleLabel } from "@/lib/kpi/definitions";

export type MetricSettingRow = {
  id: number;
  key: string;
  name: string;
  role: string;
  cadenceLabel: string;
  autoSourceKey: string | null;
  objective: string | null;
  indicator: string | null;
  formula: string | null;
  targetText: string | null;
  targetValue: number | null;
  unit: string;
  verifierName: string | null;
  approverName: string | null;
  approverTitle: string | null;
  effectiveFromYear: number | null;
  effectiveFromMonth: number | null;
  effectiveToYear: number | null;
  effectiveToMonth: number | null;
  /** ช่วงบังคับใช้สิ้นสุดไปแล้ว — แยกไปอยู่ชิ้น "ชุดเก่า" ไม่ให้ปนกับข้อที่ใช้จริงตอนนี้ */
  isHistorical: boolean;
};
type Dept = { id: number; name: string };

const UNIT_LABEL: Record<string, string> = { percent: "%", count: "ครั้ง/เรื่อง", minutes: "นาที", hours: "ชั่วโมง" };
const TH_MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const OLD = "__old";

/** รหัสบนใบ: ส่วนหน้าของคีย์ (m2_ticket_sla → M2) · ชุดเก่า (legacy_*) ไม่มีรหัส */
const codeOf = (m: MetricSettingRow) => (m.key.startsWith("legacy_") ? "เก่า" : m.key.split("_")[0].toUpperCase());
function spanText(m: MetricSettingRow): string {
  const from = m.effectiveFromYear ? `${TH_MONTHS[(m.effectiveFromMonth ?? 1) - 1]} ${m.effectiveFromYear + 543}` : null;
  const to = m.effectiveToYear ? `${TH_MONTHS[(m.effectiveToMonth ?? 12) - 1]} ${m.effectiveToYear + 543}` : null;
  if (!from && !to) return "ใช้ทุกงวด";
  if (from && to) return `ใช้ ${from} ถึง ${to}`;
  return from ? `ใช้ตั้งแต่ ${from}` : `ใช้ถึง ${to}`;
}
/** เริ่มหลังสิ้นสุด = ไม่เคยมีงวดไหนบังคับใช้ (วิธีเลิกใช้ตัวชี้วัดที่ยังไม่ทันเริ่ม) */
const neverEffective = (m: MetricSettingRow) =>
  m.effectiveFromYear != null && m.effectiveToYear != null &&
  m.effectiveFromYear * 12 + (m.effectiveFromMonth ?? 1) > m.effectiveToYear * 12 + (m.effectiveToMonth ?? 12);

/**
 * ตั้งค่า KPI (แบบ A "ใบเป้า", ธีม nx): ใบละข้อ กรองตามฝ่ายจากชิ้นสรุป กางแก้ในที่ทีละข้อ (updateKpiMetric ต่อข้อ เหมือนเดิม)
 * ห้ามมีปุ่มลบ — เลิกใช้ตัวชี้วัดให้ตั้งเดือนสิ้นสุด (งวดเก่ายังอ้างถึงนิยาม) · ปีในหน้าจอเป็น พ.ศ. แปลงเป็น ค.ศ. ก่อนส่ง
 * ตัวแก้ไขแม่แบบ PDF (KpiFormLayoutEditor) แบบ B อยู่หัวข้อสุดท้าย กว้างเต็มหน้า (components/settings/nx-pdf-layout-b.css)
 */
export function KpiSettingsView({ metrics, departments, y1DepartmentIds }: { metrics: MetricSettingRow[]; departments: Dept[]; y1DepartmentIds: number[] }) {
  const [filter, setFilter] = useState("");
  const [editId, setEditId] = useState<number | null>(null);
  const current = metrics.filter((m) => !m.isHistorical);
  const historical = metrics.filter((m) => m.isHistorical);
  const roles = [...KPI_ROLE_ORDER.filter((r) => current.some((m) => m.role === r)), ...[...new Set(current.map((m) => m.role))].filter((r) => !KPI_ROLE_ORDER.includes(r))];
  const chips: [string, string, number][] = [
    ["", "ที่ใช้อยู่", current.length],
    ...roles.map((r): [string, string, number] => [r, kpiRoleLabel(r), current.filter((m) => m.role === r).length]),
    ...(historical.length > 0 ? [[OLD, "ชุดเก่าที่หมดผลแล้ว", historical.length] as [string, string, number]] : []),
  ];
  const list = filter === OLD ? historical : current.filter((m) => !filter || m.role === filter);

  return (
    <DataPage className="nxcfg nxks" title="ตั้งค่า KPI แผนก IT" sub="แต่ละข้อวัดอะไร เป้าเท่าไร และใช้ตั้งแต่เมื่อไร · แก้แล้วมีผลกับงวดที่ยังไม่ล็อก">
      <div className="nxdm-sum" role="group" aria-label="กรองตัวชี้วัด">
        {chips.map(([k, label, n]) => (
          <button key={k} type="button" className="nxdm-chip" aria-pressed={filter === k} onClick={() => { setFilter(k); setEditId(null); }}><b>{n}</b>{label}</button>
        ))}
      </div>
      <div className="nxdm-sec">
        <h2><span>{filter === OLD ? "ชุดเก่าที่หมดผลบังคับใช้แล้ว" : "ตัวชี้วัดที่ใช้อยู่"} · {list.length} ข้อ</span></h2>
        {list.length === 0 && <section className="nx-card nx-still nxdm-card"><div className="nxdm-empty"><b>ไม่มีตัวชี้วัดในกลุ่มนี้</b>กด “ที่ใช้อยู่” เพื่อดูทุกข้อ</div></section>}
        {list.map((m) => <MetricCard key={m.id} metric={m} editing={editId === m.id} onToggle={() => setEditId(editId === m.id ? null : m.id)} onDone={() => setEditId(null)} />)}
      </div>
      <Y1Departments departments={departments} selectedIds={y1DepartmentIds} />
      <div className="nxdm-sec">
        <h2><span>แม่แบบพิมพ์ PDF (FM-MR-16-1)</span></h2>
        <p className="nxdm-note">อัปโหลดไฟล์ PDF ต้นฉบับว่างที่ QMR อนุมัติแล้ว แล้ววางตำแหน่งช่องที่จะพิมพ์ทับ ใบเดียวใช้ได้ทุก KPI · ยังไม่มีแม่แบบ = ส่งออกเป็นแบบที่ระบบวาดเอง</p>
        <KpiFormLayoutEditor />
      </div>
    </DataPage>
  );
}

function MetricCard({ metric: m, editing, onToggle, onDone }: { metric: MetricSettingRow; editing: boolean; onToggle: () => void; onDone: () => void }) {
  const unit = UNIT_LABEL[m.unit] ?? m.unit;
  const never = neverEffective(m);
  // เครื่องหมายหน้าเป้า: หน่วยเวลา = ยิ่งน้อยยิ่งดี · เป้า 0 เรื่อง ไม่ใส่เครื่องหมาย · นอกนั้น = อย่างน้อย
  const sign = m.unit === "minutes" || m.unit === "hours" ? "≤ " : m.unit === "count" && m.targetValue === 0 ? "" : "≥ ";
  return (
    <section className={`nx-card nx-still nxks-kpi${m.isHistorical ? " old" : ""}`}>
      <div className="nxks-kh">
        <span className="nxks-code" aria-hidden="true">{codeOf(m)}</span>
        <div>
          <h3>{m.name}</h3>
          <p>
            <span>{kpiRoleLabel(m.role)}</span>
            <span>รายงาน{m.cadenceLabel}</span>
            {m.autoSourceKey ? <Tag tone="info">คำนวณอัตโนมัติ</Tag> : <Tag>กรอกผลเอง</Tag>}
            {never ? <Tag tone="warn">ไม่เคยมีผลบังคับใช้ (เลิกใช้ก่อนเริ่ม)</Tag> : m.isHistorical ? <Tag>หมดผลบังคับใช้แล้ว</Tag> : null}
            <span>{spanText(m)}</span>
          </p>
        </div>
        <div className="nxks-goal">
          {m.targetValue != null
            ? <><strong>{sign}{m.targetValue.toLocaleString("th-TH")}<span>{unit}</span></strong><small>บนใบ: {m.targetText || "-"}</small></>
            : <><strong className="txt">{m.targetText || "ไม่ได้ตั้งเป้าเชิงตัวเลข"}</strong><small>ไม่ตัดสินผ่านหรือไม่ผ่านอัตโนมัติ</small></>}
        </div>
        <div className="nxdm-acts">
          {m.autoSourceKey === "onboarding_ontime" && <Link className="nxr-btn" href={`/kpi/${m.key}`}>เกณฑ์วันทำการ<ChevronRight aria-hidden="true" /></Link>}
          <button type="button" className="nxr-btn" aria-expanded={editing} onClick={onToggle} aria-label={`${editing ? "พับ" : "แก้ไข"} ${m.name}`}><Pencil aria-hidden="true" />{editing ? "พับ" : "แก้ไข"}</button>
        </div>
      </div>
      {editing && <MetricForm metric={m} unit={unit} onCancel={onDone} onSaved={onDone} />}
    </section>
  );
}

function MetricForm({ metric, unit, onCancel, onSaved }: { metric: MetricSettingRow; unit: string; onCancel: () => void; onSaved: () => void }) {
  const router = useRouter();
  const [saving, start] = useTransition();
  const [error, setError] = useState("");
  const [f, setF] = useState({
    name: metric.name,
    objective: metric.objective ?? "", indicator: metric.indicator ?? "", formula: metric.formula ?? "",
    targetText: metric.targetText ?? "", targetValue: metric.targetValue != null ? String(metric.targetValue) : "",
    verifierName: metric.verifierName ?? "", approverName: metric.approverName ?? "", approverTitle: metric.approverTitle ?? "",
    // ช่องปีเป็น พ.ศ. (ทั้งแอปแสดงปีเป็น พ.ศ.) แปลงเป็น ค.ศ. ก่อนส่ง
    fromYear: metric.effectiveFromYear != null ? String(metric.effectiveFromYear + 543) : "", fromMonth: metric.effectiveFromMonth != null ? String(metric.effectiveFromMonth) : "",
    toYear: metric.effectiveToYear != null ? String(metric.effectiveToYear + 543) : "", toMonth: metric.effectiveToMonth != null ? String(metric.effectiveToMonth) : "",
  });
  const set = (patch: Partial<typeof f>) => { setError(""); setF((p) => ({ ...p, ...patch })); };

  function save() {
    if (!f.name.trim()) { setError("กรอกชื่อตัวชี้วัด"); return; }
    const tv = f.targetValue.trim() === "" ? null : Number(f.targetValue);
    if (tv != null && !Number.isFinite(tv)) { setError("ค่าเป้าหมายต้องเป็นตัวเลข"); return; }
    const beYear = (s: string, label: string): number | null | "bad" => {
      if (s.trim() === "") return null;
      const n = Number(s);
      if (!Number.isInteger(n) || n < 2563 || n > 2643) { setError(`${label} ต้องเป็นปี พ.ศ. เช่น 2569`); return "bad"; }
      return n - 543;
    };
    const fy = beYear(f.fromYear, "ปีที่เริ่มบังคับใช้"); if (fy === "bad") return;
    const ty = beYear(f.toYear, "ปีที่สิ้นสุด"); if (ty === "bad") return;
    const fm = f.fromMonth ? Number(f.fromMonth) : null, tm = f.toMonth ? Number(f.toMonth) : null;
    if ((fm != null && fy == null) || (tm != null && ty == null)) { setError("เลือกเดือนแล้วต้องกรอกปีด้วย"); return; }
    if (fy != null && ty != null && fy * 12 + (fm ?? 1) > ty * 12 + (tm ?? 12)) { setError("เดือนที่เริ่มบังคับใช้ต้องไม่หลังเดือนสิ้นสุด"); return; }
    start(async () => {
      const res = await updateKpiMetric({
        id: metric.id, name: f.name.trim(),
        objective: f.objective.trim() || null, indicator: f.indicator.trim() || null, formula: f.formula.trim() || null,
        targetText: f.targetText.trim() || null, targetValue: tv,
        verifierName: f.verifierName.trim() || null, approverName: f.approverName.trim() || null, approverTitle: f.approverTitle.trim() || null,
        effectiveFromYear: fy, effectiveFromMonth: fm, effectiveToYear: ty, effectiveToMonth: tm,
      });
      if (!res.success) { setError(res.error ?? "บันทึกไม่สำเร็จ"); return; }
      toast.success(`บันทึก “${f.name.trim()}” แล้ว`);
      onSaved();
      router.refresh();
    });
  }
  const month = (key: "fromMonth" | "toMonth", label: string) => (
    <label className="nxdm-fld">
      {label}
      <Select className="nxdm-in" value={f[key]} onChange={(e) => set({ [key]: e.target.value })}>
        <option value="">ไม่ระบุ</option>
        {TH_MONTHS.map((t, i) => <option key={t} value={i + 1}>{t}</option>)}
      </Select>
    </label>
  );
  const area = (key: "objective" | "indicator" | "formula", label: string) => (
    <label className="nxdm-fld w2">{label}<textarea className="nxdm-in" rows={2} value={f[key]} onChange={(e) => set({ [key]: e.target.value })} /></label>
  );

  return (
    <div className="nxks-kb">
      <div className="nxks-grp">
        <h4>เป้าหมาย</h4>
        <div className="nxks-grid">
          <label className="nxdm-fld nxks-fld w2">ชื่อตัวชี้วัด<input className="nxdm-in" value={f.name} maxLength={200} onChange={(e) => set({ name: e.target.value })} /></label>
          <label className="nxdm-fld nxks-fld">
            ค่าเป้าหมายที่ใช้ตัดสิน (หน่วย {unit})
            <input className="nxdm-in" type="number" step="0.01" inputMode="decimal" value={f.targetValue} onChange={(e) => set({ targetValue: e.target.value })} />
            <small>เว้นว่าง = ไม่ตัดสินผ่านหรือไม่ผ่านอัตโนมัติ</small>
          </label>
          <label className="nxdm-fld nxks-fld">
            ข้อความเป้าหมายบนใบ ISO
            <input className="nxdm-in" value={f.targetText} placeholder="เช่น ไม่น้อยกว่า 95%" onChange={(e) => set({ targetText: e.target.value })} />
            <small>พิมพ์ลงใบตามนี้ ระบบไม่ได้ใช้ตัดสิน</small>
          </label>
        </div>
      </div>
      <div className="nxks-grp">
        <h4>ข้อความบนใบ ISO</h4>
        <div className="nxks-grid">{area("objective", "วัตถุประสงค์")}{area("indicator", "ดัชนีชี้วัด (KPI)")}{area("formula", "วิธีคำนวณ")}</div>
      </div>
      <div className="nxks-grp">
        <h4>ผู้ลงนามบนใบ</h4>
        <div className="nxks-grid">
          <label className="nxdm-fld">ผู้ตรวจสอบ/รับรอง<input className="nxdm-in" value={f.verifierName} onChange={(e) => set({ verifierName: e.target.value })} /></label>
          <label className="nxdm-fld">ผู้อนุมัติ<input className="nxdm-in" value={f.approverName} onChange={(e) => set({ approverName: e.target.value })} /></label>
          <label className="nxdm-fld w2">ตำแหน่งผู้อนุมัติ<input className="nxdm-in" value={f.approverTitle} onChange={(e) => set({ approverTitle: e.target.value })} /></label>
        </div>
      </div>
      <div className="nxks-grp">
        <h4>ช่วงบังคับใช้ · เว้นว่างทั้งคู่ = ไม่จำกัด</h4>
        <div className="nxks-span">
          {month("fromMonth", "เริ่มเดือน")}
          <label className="nxdm-fld yr">ปี พ.ศ.<input className="nxdm-in" type="number" inputMode="numeric" value={f.fromYear} placeholder="2569" aria-label="ปี พ.ศ. ที่เริ่มบังคับใช้" onChange={(e) => set({ fromYear: e.target.value })} /></label>
          <span>ถึง</span>
          {month("toMonth", "สิ้นสุดเดือน")}
          <label className="nxdm-fld yr">ปี พ.ศ.<input className="nxdm-in" type="number" inputMode="numeric" value={f.toYear} placeholder="2569" aria-label="ปี พ.ศ. ที่สิ้นสุด" onChange={(e) => set({ toYear: e.target.value })} /></label>
        </div>
        <p className="nxdm-note">เลิกใช้ตัวชี้วัดให้ตั้งเดือนสิ้นสุด ไม่มีการลบ เพราะงวดเก่ายังต้องอ้างถึง</p>
      </div>
      {error && <p className="nxdm-err" role="alert">{error}</p>}
      <div className="nxdm-acts">
        <button type="button" className="nxr-btn" disabled={saving} onClick={onCancel}>ยกเลิก</button>
        <button type="button" className="nxr-btn pri" disabled={saving} onClick={save}><Check aria-hidden="true" />{saving ? "กำลังบันทึก…" : "บันทึกตัวชี้วัดนี้"}</button>
      </div>
    </div>
  );
}

/** แผนกที่นับเข้า KPI Y1 (โครงการที่ปิดจบสำเร็จ) — ไม่ตั้งเลย = Y1 แสดง "คำนวณไม่ได้" เสมอ ไม่เดาให้ */
function Y1Departments({ departments, selectedIds }: { departments: Dept[]; selectedIds: number[] }) {
  const router = useRouter();
  const [saving, start] = useTransition();
  const [saved, setSaved] = useState(selectedIds);
  const [selected, setSelected] = useState(selectedIds);
  const [query, setQuery] = useState("");
  const dirty = JSON.stringify([...selected].sort()) !== JSON.stringify([...saved].sort());
  const q = query.trim().toLowerCase();
  // แผนกที่บันทึกไว้ขึ้นก่อน (ลำดับไม่กระโดดระหว่างติ๊ก — เรียงจากค่าที่บันทึก ไม่ใช่ค่าที่กำลังเลือก)
  const shown = departments.filter((d) => !q || d.name.toLowerCase().includes(q)).sort((a, b) => Number(saved.includes(b.id)) - Number(saved.includes(a.id)));

  const save = () => start(async () => {
    const res = await saveKpiProjectDepartments(selected);
    if (!res.success) { toast.error(res.error ?? "บันทึกไม่สำเร็จ"); return; }
    setSaved(selected);
    toast.success("บันทึกแผนกของ KPI Y1 แล้ว");
    router.refresh();
  });

  return (
    <div className="nxdm-sec">
      <h2><span>แผนกที่นับเข้า KPI Y1 · เลือกอยู่ {selected.length} แผนก</span></h2>
      {selected.length === 0 && <div className="nxdm-box bad"><b>ยังไม่ได้เลือกแผนก</b><span>KPI Y1 จะแสดง “คำนวณไม่ได้” จนกว่าจะเลือกอย่างน้อย 1 แผนก</span></div>}
      <section className="nx-card nx-still nxdm-card">
        <div className="nxdm-tools" style={{ paddingTop: 14 }}>
          <label className="nxr-search"><Search aria-hidden="true" /><input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="ค้นหาแผนก" aria-label="ค้นหาแผนก" /></label>
          <div className="nxdm-acts">
            <button type="button" className="nxr-btn" disabled={!dirty || saving} onClick={() => setSelected(saved)}><Undo2 aria-hidden="true" />เลิกทำ</button>
            <button type="button" className="nxr-btn" disabled={!dirty || saving} onClick={save}><Check aria-hidden="true" />{saving ? "กำลังบันทึก…" : "บันทึกแผนก"}</button>
          </div>
        </div>
        <div className="nxks-depts" role="group" aria-label="แผนกที่นับเข้า KPI Y1">
          {shown.length === 0 ? <span className="nxdm-note">ไม่พบแผนกที่ตรงกับ “{query}”</span> : shown.map((d) => {
            const on = selected.includes(d.id);
            return (
              <button key={d.id} type="button" className="nxdm-scope" aria-pressed={on} onClick={() => setSelected((ids) => (on ? ids.filter((x) => x !== d.id) : [...ids, d.id]))}>
                {on && <Check aria-hidden="true" />}{d.name}
              </button>
            );
          })}
        </div>
      </section>
      <p className="nxdm-note">Y1 นับโครงการในหน้าโครงการงบประมาณที่ปิดจบและอนุมัติเอกสารแล้ว เฉพาะของแผนกที่เลือกไว้ · เลือกได้มากกว่า 1 แผนก</p>
    </div>
  );
}
