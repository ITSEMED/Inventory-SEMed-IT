"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Eye, Loader2, Plus, Trash2 } from "lucide-react";
import { SectionCard } from "@/components/ui/section-card";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { usePageExitGuard } from "@/hooks/use-page-exit-guard";
import { focusFirstError } from "@/lib/focus-first-error";
import { cn } from "@/lib/utils";
import { createPmTemplate, updatePmTemplate } from "@/lib/actions/pm-templates";
import { PM_CYCLE_LABEL, PM_DEVICE_TYPE_LABEL } from "@/lib/pm-types";
import { parseNumberInput, validateTemplateInput, type PmItemKindValue } from "@/lib/pm-item-result";

export type EditorItemInit = {
  kind: PmItemKindValue;
  label: string;
  unit: string | null;
  minValue: number | null;
  maxValue: number | null;
  required: boolean;
  ruleKey: string | null;
};

export type EditorInit = {
  code: string;
  name: string;
  description: string;
  deviceType: string;
  cycle: string;
  items: EditorItemInit[];
};

type Row = { key: number; kind: PmItemKindValue; label: string; unit: string; min: string; max: string; required: boolean; ruleKey: string | null };

const KIND_LABEL: Record<PmItemKindValue, string> = {
  section: "หัวข้อกลุ่ม",
  passfail: "ผ่าน / ไม่ผ่าน / N/A",
  number: "ตัวเลข + เกณฑ์",
  text: "บันทึกข้อความ",
};
const DEVICE_TYPES = Object.keys(PM_DEVICE_TYPE_LABEL);
const CYCLES = Object.keys(PM_CYCLE_LABEL);

let keySeq = 1;
const newKey = () => keySeq++;

function toRows(items: EditorItemInit[]): Row[] {
  return items.map((i) => ({
    key: newKey(),
    kind: i.kind,
    label: i.label,
    unit: i.unit ?? "",
    min: i.minValue != null ? String(i.minValue) : "",
    max: i.maxValue != null ? String(i.maxValue) : "",
    required: i.required,
    ruleKey: i.ruleKey,
  }));
}

export function TemplateEditor({
  mode,
  templateId,
  init,
  usage,
  version,
}: {
  mode: "create" | "edit";
  templateId?: number;
  init: EditorInit;
  /** จำนวนงาน PM ที่สร้างจากแม่แบบนี้ (หน้าแก้ไขเท่านั้น) */
  usage?: number;
  version?: number;
}) {
  const router = useRouter();
  const [code, setCode] = useState(init.code);
  const [name, setName] = useState(init.name);
  const [description, setDescription] = useState(init.description);
  const [deviceType, setDeviceType] = useState(init.deviceType);
  const [cycle, setCycle] = useState(init.cycle);
  const [rows, setRows] = useState<Row[]>(() => (init.items.length ? toRows(init.items) : toRows([{ kind: "passfail", label: "", unit: null, minValue: null, maxValue: null, required: true, ruleKey: null }])));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, startSave] = useTransition();
  const summaryRef = useRef<HTMLDivElement | null>(null);

  const snapshot = useMemo(() => JSON.stringify({ code, name, description, deviceType, cycle, rows: rows.map(({ key: _k, ...r }) => r) }), [code, name, description, deviceType, cycle, rows]);
  const initialSnapshot = useRef(snapshot);
  const exitDialog = usePageExitGuard(snapshot !== initialSnapshot.current && !pending);

  function patch(key: number, p: Partial<Row>) {
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...p } : r)));
  }
  function move(i: number, dir: -1 | 1) {
    setRows((prev) => {
      const j = i + dir;
      if (j < 0 || j >= prev.length) return prev;
      const next = [...prev];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
  }
  function addRow(kind: PmItemKindValue) {
    setRows((prev) => [...prev, { key: newKey(), kind, label: "", unit: "", min: "", max: "", required: kind !== "text", ruleKey: null }]);
  }

  function submit(e: React.SyntheticEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    const parsed = rows.map((r, i) => {
      let minValue: number | null = null;
      let maxValue: number | null = null;
      if (r.kind === "number") {
        const a = parseNumberInput(r.min);
        const b = parseNumberInput(r.max);
        if (Number.isNaN(a) || Number.isNaN(b)) errs[`item-${i}-range`] = "ค่าต่ำสุด/สูงสุดต้องเป็นตัวเลข เช่น 18 หรือ 27.5";
        else {
          minValue = a;
          maxValue = b;
        }
      }
      return { kind: r.kind, label: r.label, unit: r.unit, minValue, maxValue, required: r.required, ruleKey: r.ruleKey };
    });
    const v = validateTemplateInput({ code, name, description, deviceType, cycle, items: parsed }, DEVICE_TYPES, CYCLES);
    // เรียงตามลำดับช่องบนจอ (focusFirstError ใช้ลำดับคีย์): ข้อมูลแม่แบบก่อน แล้วรายการตรวจตามลำดับแถว
    const ordered: Record<string, string> = {};
    for (const k of ["code", "name", "deviceType", "cycle", "items"]) if (v[k]) ordered[k] = v[k];
    rows.forEach((_, i) => {
      if (v[`item-${i}-label`]) ordered[`item-${i}-label`] = v[`item-${i}-label`];
      const rng = errs[`item-${i}-range`] ?? v[`item-${i}-range`];
      if (rng) ordered[`item-${i}-range`] = rng;
    });
    setErrors(ordered);
    if (Object.keys(ordered).length) {
      focusFirstError(ordered, { summaryRef });
      return;
    }
    startSave(async () => {
      const payload = { code, name, description, deviceType, cycle, items: parsed.map((p) => ({ ...p, unit: p.unit || null })) };
      const r = mode === "create" ? await createPmTemplate(payload) : await updatePmTemplate(templateId!, payload);
      if (r.success) {
        toast.success(mode === "create" ? "สร้างแม่แบบแล้ว" : "บันทึกแม่แบบแล้ว");
        router.push("/pm/checklists");
        router.refresh();
        return;
      }
      if (r.errors && Object.keys(r.errors).length) {
        setErrors(r.errors);
        focusFirstError(r.errors, { summaryRef });
      } else {
        toast.error(r.error ?? "บันทึกไม่สำเร็จ");
      }
    });
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      {exitDialog}
      <FormErrorSummary ref={summaryRef} errors={errors} />

      <SectionCard title="ข้อมูลแม่แบบ">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="รหัสแม่แบบ" required error={errors.code} id="f-code" hint={mode === "edit" ? "แก้รหัสไม่ได้หลังสร้าง" : "ใช้ A–Z 0–9 เช่น CL-SRV-M"}>
            <Input value={code} onChange={(e) => setCode(e.target.value)} disabled={mode === "edit"} spellCheck={false} autoCapitalize="off" placeholder="CL-SRV-M…" />
          </Field>
          <Field label="ชื่อแม่แบบ" required error={errors.name} id="f-name">
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="เช่น ตรวจเช็คเซิร์ฟเวอร์ประจำเดือน…" />
          </Field>
          <Field label="ชนิดอุปกรณ์" required error={errors.deviceType} id="f-deviceType" hint="แม่แบบนี้จะให้เลือกตอนสร้าง PM ของอุปกรณ์ชนิดนี้">
            <Select value={deviceType} onChange={(e) => setDeviceType(e.target.value)}>
              {DEVICE_TYPES.map((d) => (
                <option key={d} value={d}>
                  {PM_DEVICE_TYPE_LABEL[d as keyof typeof PM_DEVICE_TYPE_LABEL]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="รอบ" required error={errors.cycle} id="f-cycle">
            <Select value={cycle} onChange={(e) => setCycle(e.target.value)}>
              {CYCLES.map((c) => (
                <option key={c} value={c}>
                  {PM_CYCLE_LABEL[c]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="คำอธิบาย" hint="ไม่บังคับ" className="sm:col-span-2">
            <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} placeholder="แม่แบบนี้ใช้ตอนไหน…" />
          </Field>
        </div>
      </SectionCard>

      <SectionCard title={`รายการตรวจ (${rows.filter((r) => r.kind !== "section").length})`}>
        <Field group id="f-items" error={errors.items}>
          <div className="space-y-3">
            {rows.map((r, i) => (
              <div key={r.key} className="grid min-w-0 gap-3 rounded-xl border border-border p-3">
                <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-[minmax(0,11rem)_minmax(0,1fr)_auto] sm:items-end">
                  <Field label="ชนิดข้อ">
                    <Select
                      value={r.kind}
                      onChange={(e) => {
                        const kind = e.target.value as PmItemKindValue;
                        patch(r.key, { kind, required: kind === "section" ? false : kind === "text" ? false : true });
                      }}
                    >
                      {(Object.keys(KIND_LABEL) as PmItemKindValue[]).map((k) => (
                        <option key={k} value={k}>
                          {KIND_LABEL[k]}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label={r.kind === "section" ? "ชื่อหัวข้อกลุ่ม" : "รายการตรวจ"} required error={errors[`item-${i}-label`]} id={`f-item-${i}-label`}>
                    <Input value={r.label} onChange={(e) => patch(r.key, { label: e.target.value })} placeholder={r.kind === "section" ? "เช่น ฮาร์ดแวร์…" : "เช่น ไฟสถานะ iLO/iDRAC ปกติ…"} />
                  </Field>
                  <div className="flex items-center gap-1">
                    <button type="button" aria-label={`เลื่อนขึ้น: ${r.label || `ข้อที่ ${i + 1}`}`} disabled={i === 0} onClick={() => move(i, -1)} className="tap-target inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border text-muted-foreground hover:text-foreground disabled:opacity-40">
                      <ArrowUp className="h-4 w-4" aria-hidden />
                    </button>
                    <button type="button" aria-label={`เลื่อนลง: ${r.label || `ข้อที่ ${i + 1}`}`} disabled={i === rows.length - 1} onClick={() => move(i, 1)} className="tap-target inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border text-muted-foreground hover:text-foreground disabled:opacity-40">
                      <ArrowDown className="h-4 w-4" aria-hidden />
                    </button>
                    <button type="button" aria-label={`ลบ: ${r.label || `ข้อที่ ${i + 1}`}`} onClick={() => setRows((prev) => prev.filter((x) => x.key !== r.key))} className="tap-target inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border text-muted-foreground hover:border-destructive/40 hover:text-destructive">
                      <Trash2 className="h-4 w-4" aria-hidden />
                    </button>
                  </div>
                </div>

                {r.kind === "number" && (
                  <Field group id={`f-item-${i}-range`} label="เกณฑ์ของค่าที่วัด" error={errors[`item-${i}-range`]} hint="ตั้งอย่างน้อยด้านเดียว — ค่านอกช่วงนี้จะนับเป็น ไม่ผ่าน อัตโนมัติ">
                    <div className="grid grid-cols-3 gap-2">
                      <Input aria-label={`หน่วยของ ${r.label || `ข้อที่ ${i + 1}`}`} value={r.unit} onChange={(e) => patch(r.key, { unit: e.target.value })} placeholder="หน่วย เช่น °C…" maxLength={20} />
                      <Input aria-label={`ค่าต่ำสุดของ ${r.label || `ข้อที่ ${i + 1}`}`} inputMode="decimal" value={r.min} onChange={(e) => patch(r.key, { min: e.target.value })} placeholder="ต่ำสุด…" />
                      <Input aria-label={`ค่าสูงสุดของ ${r.label || `ข้อที่ ${i + 1}`}`} inputMode="decimal" value={r.max} onChange={(e) => patch(r.key, { max: e.target.value })} placeholder="สูงสุด…" />
                    </div>
                  </Field>
                )}

                {r.kind !== "section" && (
                  <label className="flex min-h-9 items-start gap-2 text-sm sm:items-center">
                    <input type="checkbox" checked={r.required} onChange={(e) => patch(r.key, { required: e.target.checked })} className="h-4 w-4 shrink-0 rounded border-border accent-primary" />
                    <span className="whitespace-nowrap text-foreground">ข้อบังคับ</span>
                    <span className="text-xs text-muted-foreground">— ปิดงานเป็น ผ่าน ไม่ได้ถ้ายังไม่ตอบ</span>
                  </label>
                )}
              </div>
            ))}
          </div>
        </Field>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => addRow("passfail")}>
            <Plus className="h-4 w-4" aria-hidden /> เพิ่มข้อตรวจ
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={() => addRow("number")}>
            <Plus className="h-4 w-4" aria-hidden /> เพิ่มข้อตัวเลข
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={() => addRow("section")}>
            <Plus className="h-4 w-4" aria-hidden /> เพิ่มหัวข้อกลุ่ม
          </Button>
        </div>
      </SectionCard>

      <SectionCard title="ตัวอย่างที่ช่างจะเห็น" icon={<Eye className="h-4 w-4 text-primary" aria-hidden />}>
        <div className="space-y-2">
          {rows.filter((r) => r.label.trim()).length === 0 && <p className="text-sm text-muted-foreground">ยังไม่มีรายการ — เพิ่มข้อตรวจด้านบน</p>}
          {rows.filter((r) => r.label.trim()).map((r) =>
            r.kind === "section" ? (
              <p key={r.key} className="border-b border-border pt-2 text-sm font-semibold text-foreground">
                {r.label}
              </p>
            ) : (
              <div key={r.key} className="text-sm">
                <span className="text-foreground">
                  {r.label}
                  {r.required && <span className="text-destructive"> *</span>}
                </span>
                {r.kind === "passfail" && (
                  <span className="ml-2 inline-flex gap-1 align-middle">
                    {["ผ่าน", "ไม่ผ่าน", "N/A"].map((x) => (
                      <span key={x} className="rounded-lg border border-border px-2 py-0.5 text-2xs text-muted-foreground">{x}</span>
                    ))}
                  </span>
                )}
                {r.kind === "number" && (
                  <span className="ml-2 text-xs text-muted-foreground">
                    ตัวเลข{r.unit ? ` (${r.unit})` : ""} · เกณฑ์ {r.min || "—"}–{r.max || "—"}
                  </span>
                )}
                {r.kind === "text" && <span className="ml-2 text-xs text-muted-foreground">พิมพ์ข้อความ</span>}
              </div>
            )
          )}
        </div>
      </SectionCard>

      {mode === "edit" && (
        <p className={cn("text-xs text-muted-foreground")}>
          แก้แล้วมีผลกับ PM ที่สร้างใหม่เท่านั้น{usage != null ? ` · ใช้อยู่ใน ${usage} งาน (งานเดิมไม่เปลี่ยน)` : ""}{version != null ? ` · เวอร์ชันปัจจุบัน v${version} → จะเป็น v${version + 1}` : ""}
        </p>
      )}

      <div className="flex flex-wrap justify-end gap-2">
        <Button asChild variant="ghost">
          <Link href="/pm/checklists">ยกเลิก</Link>
        </Button>
        <Button type="submit" variant="primary" disabled={pending}>
          {pending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} {mode === "create" ? "สร้างแม่แบบ" : "บันทึกแม่แบบ"}
        </Button>
      </div>
    </form>
  );
}
