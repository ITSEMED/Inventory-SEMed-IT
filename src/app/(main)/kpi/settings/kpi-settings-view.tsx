"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ChevronDown, ChevronUp, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { updateKpiMetric } from "@/lib/actions/kpi";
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
  /** ช่วงบังคับใช้สิ้นสุดไปแล้ว — โชว์แบบพับเก็บไว้ก่อน ไม่ให้ปนกับ 6 ข้อที่ใช้จริงตอนนี้ */
  isHistorical: boolean;
};

const UNIT_LABEL: Record<string, string> = { percent: "%", count: "ครั้ง/เรื่อง", minutes: "นาที", hours: "ชั่วโมง" };

/** จัดกลุ่มตาม role ตามลำดับ KPI_ROLE_ORDER — เดิมทุกข้อเป็น role="support" ก้อนเดียว ตอนนี้มี
 *  "programmer" (P1) เพิ่มมาจากเฟส 2b (จะมี "graphic" ต่อในเฟส 3) role ที่ไม่มีตัวชี้วัดเลยไม่ต้องแสดง */
function groupByRole(rows: MetricSettingRow[]): [string, MetricSettingRow[]][] {
  const byRole = new Map<string, MetricSettingRow[]>();
  for (const m of rows) {
    const list = byRole.get(m.role) ?? [];
    list.push(m);
    byRole.set(m.role, list);
  }
  const known = KPI_ROLE_ORDER.filter((r) => byRole.has(r)).map((r): [string, MetricSettingRow[]] => [r, byRole.get(r)!]);
  const unknown = [...byRole.keys()].filter((r) => !KPI_ROLE_ORDER.includes(r)).map((r): [string, MetricSettingRow[]] => [r, byRole.get(r)!]);
  return [...known, ...unknown];
}

export function KpiSettingsView({ metrics }: { metrics: MetricSettingRow[] }) {
  const current = metrics.filter((m) => !m.isHistorical);
  const historical = metrics.filter((m) => m.isHistorical);
  const [showHistorical, setShowHistorical] = React.useState(false);
  const currentByRole = groupByRole(current);

  return (
    <div className="mt-4 space-y-6">
      {currentByRole.map(([role, rows]) => (
        <div key={role} className="space-y-3">
          {currentByRole.length > 1 && (
            <h2 className="font-manrope text-sm font-semibold tracking-tight text-foreground">{kpiRoleLabel(role)}</h2>
          )}
          {rows.map((m) => (
            <MetricCard key={m.id} metric={m} />
          ))}
        </div>
      ))}

      {historical.length > 0 && (
        <div className="pt-2">
          <button
            type="button"
            onClick={() => setShowHistorical((v) => !v)}
            className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            {showHistorical ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            KPI ชุดเก่าที่หมดผลบังคับใช้แล้ว ({historical.length} ข้อ)
          </button>
          {showHistorical && (
            <div className="mt-3 space-y-3">
              {historical.map((m) => (
                <MetricCard key={m.id} metric={m} />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function effectiveText(m: MetricSettingRow): string {
  const from = m.effectiveFromYear ? `${m.effectiveFromMonth ?? 1}/${m.effectiveFromYear + 543}` : null;
  const to = m.effectiveToYear ? `${m.effectiveToMonth ?? 12}/${m.effectiveToYear + 543}` : null;
  if (!from && !to) return "ทุกงวด";
  if (from && to) return `${from} – ${to}`;
  return from ? `ตั้งแต่ ${from}` : `ถึง ${to}`;
}

function MetricCard({ metric }: { metric: MetricSettingRow }) {
  const router = useRouter();
  const [editing, setEditing] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [err, setErr] = React.useState("");

  const [objective, setObjective] = React.useState(metric.objective ?? "");
  const [indicator, setIndicator] = React.useState(metric.indicator ?? "");
  const [formula, setFormula] = React.useState(metric.formula ?? "");
  const [targetText, setTargetText] = React.useState(metric.targetText ?? "");
  const [targetValue, setTargetValue] = React.useState(metric.targetValue != null ? String(metric.targetValue) : "");
  const [verifierName, setVerifierName] = React.useState(metric.verifierName ?? "");
  const [approverName, setApproverName] = React.useState(metric.approverName ?? "");
  const [approverTitle, setApproverTitle] = React.useState(metric.approverTitle ?? "");
  const [fromYear, setFromYear] = React.useState(metric.effectiveFromYear != null ? String(metric.effectiveFromYear + 543) : "");
  const [fromMonth, setFromMonth] = React.useState(metric.effectiveFromMonth != null ? String(metric.effectiveFromMonth) : "");
  const [toYear, setToYear] = React.useState(metric.effectiveToYear != null ? String(metric.effectiveToYear + 543) : "");
  const [toMonth, setToMonth] = React.useState(metric.effectiveToMonth != null ? String(metric.effectiveToMonth) : "");

  function resetToCurrent() {
    setObjective(metric.objective ?? "");
    setIndicator(metric.indicator ?? "");
    setFormula(metric.formula ?? "");
    setTargetText(metric.targetText ?? "");
    setTargetValue(metric.targetValue != null ? String(metric.targetValue) : "");
    setVerifierName(metric.verifierName ?? "");
    setApproverName(metric.approverName ?? "");
    setApproverTitle(metric.approverTitle ?? "");
    setFromYear(metric.effectiveFromYear != null ? String(metric.effectiveFromYear + 543) : "");
    setFromMonth(metric.effectiveFromMonth != null ? String(metric.effectiveFromMonth) : "");
    setToYear(metric.effectiveToYear != null ? String(metric.effectiveToYear + 543) : "");
    setToMonth(metric.effectiveToMonth != null ? String(metric.effectiveToMonth) : "");
    setErr("");
  }

  async function save() {
    const tv = targetValue.trim() === "" ? null : Number(targetValue);
    if (tv != null && !Number.isFinite(tv)) { setErr("ค่าเป้าหมายต้องเป็นตัวเลข"); return; }
    const parseIntOrNull = (s: string) => (s.trim() === "" ? null : Number(s));
    // ช่องปีรับ พ.ศ. (ทั้งแอปแสดงปีเป็น พ.ศ.) แล้วแปลงเป็น ค.ศ. ก่อนส่ง — เดิมให้กรอก ค.ศ. คนพิมพ์ 2569 แล้ว KPI หลุดช่วงบังคับใช้เงียบ ๆ
    const beYear = (s: string, label: string): number | null | "bad" => {
      const n = parseIntOrNull(s);
      if (n == null) return null;
      if (!Number.isInteger(n) || n < 2563 || n > 2643) { setErr(`${label} ต้องเป็นปี พ.ศ. เช่น 2569`); return "bad"; }
      return n - 543;
    };
    const month = (s: string, label: string): number | null | "bad" => {
      const n = parseIntOrNull(s);
      if (n == null) return null;
      if (!Number.isInteger(n) || n < 1 || n > 12) { setErr(`${label} ต้องเป็น 1–12`); return "bad"; }
      return n;
    };
    const fy = beYear(fromYear, "ปีที่เริ่มบังคับใช้"); if (fy === "bad") return;
    const ty = beYear(toYear, "ปีที่สิ้นสุด"); if (ty === "bad") return;
    const fm = month(fromMonth, "เดือนที่เริ่มบังคับใช้"); if (fm === "bad") return;
    const tm = month(toMonth, "เดือนที่สิ้นสุด"); if (tm === "bad") return;
    if ((fm != null && fy == null) || (tm != null && ty == null)) { setErr("ระบุเดือนแล้วต้องระบุปีด้วย"); return; }
    if (fy != null && ty != null && fy * 12 + (fm ?? 1) > ty * 12 + (tm ?? 12)) { setErr("วันเริ่มบังคับใช้ต้องไม่หลังวันสิ้นสุด"); return; }
    setSaving(true);
    setErr("");
    const res = await updateKpiMetric({
      id: metric.id,
      objective: objective.trim() || null,
      indicator: indicator.trim() || null,
      formula: formula.trim() || null,
      targetText: targetText.trim() || null,
      targetValue: tv,
      verifierName: verifierName.trim() || null,
      approverName: approverName.trim() || null,
      approverTitle: approverTitle.trim() || null,
      effectiveFromYear: fy,
      effectiveFromMonth: fm,
      effectiveToYear: ty,
      effectiveToMonth: tm,
    });
    setSaving(false);
    if (res.success) {
      toast.success(`บันทึก "${metric.name}" แล้ว`);
      setEditing(false);
      router.refresh();
    } else {
      setErr(res.error ?? "บันทึกไม่สำเร็จ");
    }
  }

  return (
    <div className={cn("surface p-4", metric.isHistorical && "opacity-70")}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-foreground">
            {metric.name}
            <span className="rounded-full border border-border bg-muted/40 px-2 py-0.5 text-2xs font-normal text-muted-foreground">
              {metric.cadenceLabel}
            </span>
            {metric.autoSourceKey && (
              <span className="rounded-full border border-primary/25 bg-primary/10 px-2 py-0.5 text-2xs font-normal text-primary">
                🤖 คำนวณอัตโนมัติ
              </span>
            )}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            เป้าหมาย: {metric.targetValue != null ? `${metric.targetValue} ${UNIT_LABEL[metric.unit] ?? metric.unit}` : (metric.targetText || "ไม่ได้ตั้งเป้าเชิงตัวเลข")}
            {" · "}ช่วงบังคับใช้: {effectiveText(metric)}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {metric.autoSourceKey === "onboarding_ontime" && (
            <Link href={`/kpi/${metric.key}`} className="text-2xs text-primary underline-offset-4 hover:underline">
              แก้เกณฑ์วันทำการ →
            </Link>
          )}
          <Button
            type="button" variant="outline" size="sm"
            onClick={() => { if (editing) resetToCurrent(); setEditing((v) => !v); }}
          >
            <Pencil className="h-3.5 w-3.5" /> {editing ? "ยกเลิก" : "แก้ไข"}
          </Button>
        </div>
      </div>

      {editing && (
        <div className="mt-4 grid grid-cols-1 gap-3 border-t border-border pt-4 md:grid-cols-2">
          <Field label="วัตถุประสงค์" className="md:col-span-2">
            <Textarea value={objective} onChange={(e) => setObjective(e.target.value)} rows={2} />
          </Field>
          <Field label="ดัชนีชี้วัด (KPI)" className="md:col-span-2">
            <Textarea value={indicator} onChange={(e) => setIndicator(e.target.value)} rows={2} />
          </Field>
          <Field label="วิธีคำนวณ" className="md:col-span-2">
            <Textarea value={formula} onChange={(e) => setFormula(e.target.value)} rows={2} />
          </Field>
          <Field label="ค่าเป้าหมาย (ข้อความบนใบ)">
            <Input value={targetText} onChange={(e) => setTargetText(e.target.value)} placeholder="เช่น ไม่น้อยกว่า 95%" />
          </Field>
          <Field label={`ค่าเป้าหมาย (ตัวเลข — หน่วย ${UNIT_LABEL[metric.unit] ?? metric.unit})`} hint="ว่าง = ไม่ตัดสินผ่าน/ไม่ผ่านอัตโนมัติ">
            <Input type="number" step="0.01" value={targetValue} onChange={(e) => setTargetValue(e.target.value)} />
          </Field>
          <Field label="ผู้ตรวจสอบ/รับรอง">
            <Input value={verifierName} onChange={(e) => setVerifierName(e.target.value)} />
          </Field>
          <Field label="ผู้อนุมัติ">
            <Input value={approverName} onChange={(e) => setApproverName(e.target.value)} />
          </Field>
          {/* md:col-span-2 — เป็นช่องที่ 5 (คี่) ของแถวครึ่งคอลัมน์ตั้งแต่ "ค่าเป้าหมาย (ข้อความ)" ลงมา
              ไม่งั้นจะเหลือช่องว่างข้าง ๆ ก่อนถึงแถวช่วงบังคับใช้ ไม่สมมาตร (ผู้ใช้แจ้ง 2569-09-18) */}
          <Field label="ตำแหน่งผู้อนุมัติ" className="md:col-span-2">
            <Input value={approverTitle} onChange={(e) => setApproverTitle(e.target.value)} />
          </Field>
          <div className="grid grid-cols-2 gap-2 md:col-span-2">
            <Field label="เริ่มบังคับใช้ (ปี พ.ศ.)" hint="ว่าง = ไม่จำกัด">
              <Input type="number" inputMode="numeric" value={fromYear} onChange={(e) => setFromYear(e.target.value)} placeholder="เช่น 2569" />
            </Field>
            <Field label="เริ่มบังคับใช้ (เดือน 1-12)">
              <Input type="number" min={1} max={12} value={fromMonth} onChange={(e) => setFromMonth(e.target.value)} />
            </Field>
            <Field label="สิ้นสุด (ปี พ.ศ.)" hint="ว่าง = ไม่จำกัด">
              <Input type="number" inputMode="numeric" value={toYear} onChange={(e) => setToYear(e.target.value)} placeholder="เช่น 2569" />
            </Field>
            <Field label="สิ้นสุด (เดือน 1-12)">
              <Input type="number" min={1} max={12} value={toMonth} onChange={(e) => setToMonth(e.target.value)} />
            </Field>
          </div>
          {err && <p className="text-xs text-destructive md:col-span-2">{err}</p>}
          <div className="md:col-span-2">
            <Button type="button" size="sm" loading={saving} onClick={save}>บันทึก</Button>
          </div>
        </div>
      )}
    </div>
  );
}
