"use client";

import { Select } from "@/components/ui/select";
import { useMemo, useRef, useState, useTransition } from "react";
import Link from "@/components/ui/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AlertCircle, ChevronDown, ChevronLeft, ChevronUp, Heading, Loader2, Plus, Trash2 } from "lucide-react";
import { usePageExitGuard } from "@/hooks/use-page-exit-guard";
import { focusFieldByKey, focusFirstError } from "@/lib/focus-first-error";
import { cn } from "@/lib/utils";
import { createPmTemplate, updatePmTemplate } from "@/lib/actions/pm-templates";
import { PM_CYCLE_LABEL, PM_DEVICE_TYPE_LABEL } from "@/lib/pm-types";
import { parseNumberInput, validateTemplateInput, type PmItemKindValue } from "@/lib/pm-item-result";
import { ITEM_KIND_LABEL, realItems, ruleShortLabel, type TemplateItemView } from "@/lib/pm/pm-checklists-view.pure";
import { dot, TemplateSheet } from "@/components/pm/pm-template-sheet";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "@/components/repairs/nx-repair-report.css";
import "@/components/pm/nx-pm.css";
import "@/components/pm/nx-pm-checklists.css";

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

const DEVICE_TYPES = Object.keys(PM_DEVICE_TYPE_LABEL);
const CYCLES = Object.keys(PM_CYCLE_LABEL);
const ITEM_KINDS = Object.keys(ITEM_KIND_LABEL) as (keyof typeof ITEM_KIND_LABEL)[];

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

/**
 * หน้าสร้าง/แก้ไขแม่แบบ Checklist (ธีม nx) — แบบที่อนุมัติ: docs/mockups/pm-checklists-nx-minimal.html
 * ซ้าย = แก้บนตัวใบตรวจ (สลับดู "แบบที่ช่างเห็น" ได้) · ขวา = ข้อมูลแม่แบบและปุ่มบันทึก
 * การตรวจข้อมูลใช้ validateTemplateInput ชุดเดียวกับ server (lib/pm-item-result.ts)
 */
export function TemplateEditor({
  mode,
  templateId,
  init,
  usage,
  version,
  sourceCode,
}: {
  mode: "create" | "edit";
  templateId?: number;
  init: EditorInit;
  /** จำนวนงาน PM ที่สร้างจากแม่แบบนี้ (หน้าแก้ไขเท่านั้น) */
  usage?: number;
  version?: number;
  /** รหัสของแม่แบบต้นทาง เมื่อเป็นการทำสำเนา */
  sourceCode?: string;
}) {
  const router = useRouter();
  const [code, setCode] = useState(init.code);
  const [name, setName] = useState(init.name);
  const [description, setDescription] = useState(init.description);
  const [deviceType, setDeviceType] = useState(init.deviceType);
  const [cycle, setCycle] = useState(init.cycle);
  const [rows, setRows] = useState<Row[]>(() => (init.items.length ? toRows(init.items) : toRows([{ kind: "passfail", label: "", unit: null, minValue: null, maxValue: null, required: true, ruleKey: null }])));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [view, setView] = useState<"edit" | "sheet">("edit");
  const [pending, startSave] = useTransition();
  const summaryRef = useRef<HTMLDivElement | null>(null);

  const snapshot = useMemo(() => JSON.stringify({ code, name, description, deviceType, cycle, rows: rows.map(({ key: _k, ...r }) => r) }), [code, name, description, deviceType, cycle, rows]);
  const [initialSnapshot] = useState(snapshot);
  const exitDialog = usePageExitGuard(snapshot !== initialSnapshot && !pending);

  const sheetItems: TemplateItemView[] = useMemo(() => rows.map((r) => ({ kind: r.kind, label: r.label, unit: r.unit || null, min: r.min, max: r.max, required: r.required, ruleKey: r.ruleKey })), [rows]);
  const itemCount = realItems(rows).length;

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
    setRows((prev) => [...prev, { key: newKey(), kind, label: "", unit: "", min: "", max: "", required: kind === "passfail" || kind === "number", ruleKey: null }]);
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
    // เรียงตามลำดับช่องบนจอ (focusFirstError ใช้ลำดับคีย์): รายการตรวจตามลำดับแถวก่อน (คอลัมน์ซ้าย) แล้วข้อมูลแม่แบบ
    // — จอแคบข้อมูลแม่แบบขึ้นก่อน แต่กล่องสรุปด้านบนพาไปทุกช่องได้อยู่แล้ว
    const ordered: Record<string, string> = {};
    for (const k of ["code", "name", "deviceType", "cycle", "items"]) if (v[k]) ordered[k] = v[k];
    rows.forEach((_, i) => {
      if (v[`item-${i}-label`]) ordered[`item-${i}-label`] = v[`item-${i}-label`];
      const rng = errs[`item-${i}-range`] ?? v[`item-${i}-range`];
      if (rng) ordered[`item-${i}-range`] = rng;
    });
    setErrors(ordered);
    if (Object.keys(ordered).length) {
      setView("edit"); // ช่องที่ผิดอยู่ในมุมมองแก้ไขเท่านั้น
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
        setView("edit");
        focusFirstError(r.errors, { summaryRef });
      } else {
        toast.error(r.error ?? "บันทึกไม่สำเร็จ");
      }
    });
  }

  const errorList = Object.entries(errors);
  // เลขข้อของแต่ละแถว (หัวข้อกลุ่มไม่นับ) — คิดครั้งเดียวก่อนวาด ไม่นับระหว่าง render
  const rowNo = rows.reduce<number[]>((acc, r) => [...acc, (acc[acc.length - 1] ?? 0) + (r.kind === "section" ? 0 : 1)], []);

  return (
    <form onSubmit={submit} noValidate className="nxr nxrp nxpm nxcl">
      {exitDialog}
      <div className="nxr-wrap">
        <div className="nxrp-title">
          <div>
            <h1>{mode === "create" ? "สร้างแม่แบบ Checklist" : <>แก้ไขแม่แบบ <span translate="no">{init.code}</span></>}</h1>
            <p>{mode === "create" ? (sourceCode ? `ทำสำเนาจาก ${sourceCode}` : "ใบตรวจที่ใช้ซ้ำได้ตอนสร้างงาน PM") : name || "ยังไม่ได้ตั้งชื่อ"}</p>
          </div>
          <div className="nxcl-acts">
            <Link className="nxr-btn" href="/pm/checklists"><ChevronLeft aria-hidden="true" />รายการแม่แบบ</Link>
          </div>
        </div>

        {errorList.length >= 2 && (
          <div ref={summaryRef} role="alert" tabIndex={-1} className="nxcl-sum">
            <p><AlertCircle aria-hidden="true" />ยังกรอกไม่ครบ {errorList.length} จุด กดที่รายการเพื่อไปยังช่องนั้น</p>
            <ul>
              {errorList.map(([key, msg]) => (
                <li key={key}><button type="button" onClick={() => { setView("edit"); requestAnimationFrame(() => focusFieldByKey(key)); }}>{msg}</button></li>
              ))}
            </ul>
          </div>
        )}

        <div className="nxcl-edit">
          <section className="nx-card nx-still">
            <div className="nxcl-eh">
              <h2>รายการตรวจ<b>{itemCount}</b></h2>
              <div className="nx-seg" role="group" aria-label="มุมมองของรายการตรวจ">
                <button type="button" aria-pressed={view === "edit"} onClick={() => setView("edit")}>แก้ไข</button>
                <button type="button" aria-pressed={view === "sheet"} onClick={() => setView("sheet")}>แบบที่ช่างเห็น</button>
              </div>
            </div>

            {view === "sheet" ? (
              <div className="nxcl-body"><TemplateSheet items={sheetItems} /></div>
            ) : (
              <>
                <div className="nxcl-body" id="f-items" tabIndex={-1}>
                  {errors.items && <p className="nxcl-items-err" role="alert">{errors.items}</p>}
                  {rows.length === 0 && <div className="nxcl-none"><b>ยังไม่มีข้อตรวจ</b>เพิ่มข้อแรกจากปุ่มด้านล่าง</div>}
                  {rows.map((r, i) => {
                    const isSec = r.kind === "section";
                    const no = rowNo[i];
                    const what = r.label.trim() || (isSec ? `หัวข้อกลุ่มลำดับที่ ${i + 1}` : `ข้อที่ ${no}`);
                    const labelErr = errors[`item-${i}-label`];
                    const rangeErr = errors[`item-${i}-range`];
                    return (
                      <div key={r.key} className={cn("nxcl-er", isSec && "sec", labelErr && "bad")}>
                        <i aria-hidden="true">{isSec ? <Heading /> : String(no).padStart(2, "0")}</i>
                        <textarea
                          id={`f-item-${i}-label`} rows={1} className="nxcl-in lb" value={r.label}
                          onChange={(e) => patch(r.key, { label: e.target.value.replace(/\n/g, " ") })}
                          placeholder={isSec ? "ชื่อหัวข้อกลุ่ม เช่น ฮาร์ดแวร์" : "รายการตรวจ เช่น ไฟสถานะปกติ ไม่มี Alert"}
                          aria-label={isSec ? "ชื่อหัวข้อกลุ่ม" : `รายการตรวจข้อที่ ${no}`} aria-invalid={labelErr ? true : undefined}
                          aria-describedby={labelErr ? `e-item-${i}-label` : undefined}
                        />
                        <span className="nxcl-ops">
                          <button type="button" className="nxcl-ic" aria-label={`เลื่อนขึ้น: ${what}`} disabled={i === 0} onClick={() => move(i, -1)}><ChevronUp aria-hidden="true" /></button>
                          <button type="button" className="nxcl-ic" aria-label={`เลื่อนลง: ${what}`} disabled={i === rows.length - 1} onClick={() => move(i, 1)}><ChevronDown aria-hidden="true" /></button>
                          <button type="button" className="nxcl-ic dng" aria-label={`ลบ: ${what}`} onClick={() => setRows((prev) => prev.filter((x) => x.key !== r.key))}><Trash2 aria-hidden="true" /></button>
                        </span>
                        {labelErr && <p className="nxcl-err" id={`e-item-${i}-label`}>{labelErr}</p>}
                        {!isSec && (
                          <div className="ex">
                            <Select
                              className="nxcl-in" value={r.kind} aria-label={`ชนิดของข้อที่ ${no}`}
                              onChange={(e) => { const kind = e.target.value as PmItemKindValue; patch(r.key, { kind, required: kind !== "text" }); }}
                            >
                              {ITEM_KINDS.map((k) => <option key={k} value={k}>{ITEM_KIND_LABEL[k]}</option>)}
                            </Select>
                            <button type="button" className="nxcl-sw" aria-pressed={r.required} aria-label={`บังคับตอบ: ${what}`} onClick={() => patch(r.key, { required: !r.required })}>บังคับ</button>
                            {r.kind === "number" && (
                              <>
                                <label>หน่วย<input className="nxcl-in" value={r.unit} onChange={(e) => patch(r.key, { unit: e.target.value })} placeholder="°C" maxLength={20} /></label>
                                <label>ต่ำสุด<input id={`f-item-${i}-range`} className="nxcl-in" inputMode="decimal" value={r.min} onChange={(e) => patch(r.key, { min: e.target.value })} aria-invalid={rangeErr ? true : undefined} /></label>
                                <label>สูงสุด<input className="nxcl-in" inputMode="decimal" value={r.max} onChange={(e) => patch(r.key, { max: e.target.value })} aria-invalid={rangeErr ? true : undefined} /></label>
                                <span>ค่านอกช่วงนี้นับเป็นไม่ผ่านเอง ตั้งอย่างน้อยด้านเดียว</span>
                              </>
                            )}
                          </div>
                        )}
                        {rangeErr && <p className="nxcl-err">{rangeErr}</p>}
                        {r.ruleKey && (
                          <div className="ex">
                            <span className="nxr-tag">{dot("--nx-info")}Agent ตรวจให้: {ruleShortLabel(r.ruleKey)}</span>
                            <span>ผูกไว้กับข้อนี้ ย้ายลำดับหรือแก้ข้อความได้</span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
                <div className="nxcl-add">
                  <button type="button" className="nxr-btn" onClick={() => addRow("passfail")}><Plus aria-hidden="true" />ข้อผ่าน / ไม่ผ่าน</button>
                  <button type="button" className="nxr-btn" onClick={() => addRow("number")}><Plus aria-hidden="true" />ข้อตัวเลข</button>
                  <button type="button" className="nxr-btn" onClick={() => addRow("text")}><Plus aria-hidden="true" />ข้อข้อความ</button>
                  <button type="button" className="nxr-btn" onClick={() => addRow("section")}><Plus aria-hidden="true" />หัวข้อกลุ่ม</button>
                </div>
              </>
            )}
          </section>

          <aside className="nxcl-side">
            <section className="nx-card nx-still">
              <h2 className="nxcl-h">ข้อมูลแม่แบบ</h2>
              <div className="nxcl-form">
                <div className="nxcl-fld">
                  <label htmlFor="f-code">รหัสแม่แบบ{mode === "create" && " *"}</label>
                  <input id="f-code" className="nxcl-in" value={code} onChange={(e) => setCode(e.target.value)} disabled={mode === "edit"} spellCheck={false} autoCapitalize="off" placeholder="CL-SRV-M" translate="no" aria-invalid={errors.code ? true : undefined} />
                  {errors.code ? <p className="nxcl-err">{errors.code}</p> : <small>{mode === "edit" ? "แก้รหัสไม่ได้หลังสร้าง" : "ใช้ A–Z 0–9 เช่น CL-SRV-M"}</small>}
                </div>
                <div className="nxcl-fld">
                  <label htmlFor="f-name">ชื่อแม่แบบ *</label>
                  <input id="f-name" className="nxcl-in" value={name} onChange={(e) => setName(e.target.value)} placeholder="เช่น ตรวจเช็คเซิร์ฟเวอร์ประจำเดือน" aria-invalid={errors.name ? true : undefined} />
                  {errors.name && <p className="nxcl-err">{errors.name}</p>}
                </div>
                <div className="nxcl-two">
                  <div className="nxcl-fld">
                    <label htmlFor="f-deviceType">ชนิดอุปกรณ์ *</label>
                    <Select id="f-deviceType" className="nxcl-in" value={deviceType} onChange={(e) => setDeviceType(e.target.value)} aria-invalid={errors.deviceType ? true : undefined}>
                      {DEVICE_TYPES.map((d) => <option key={d} value={d}>{PM_DEVICE_TYPE_LABEL[d as keyof typeof PM_DEVICE_TYPE_LABEL]}</option>)}
                    </Select>
                    {errors.deviceType && <p className="nxcl-err">{errors.deviceType}</p>}
                  </div>
                  <div className="nxcl-fld">
                    <label htmlFor="f-cycle">รอบ *</label>
                    <Select id="f-cycle" className="nxcl-in" value={cycle} onChange={(e) => setCycle(e.target.value)} aria-invalid={errors.cycle ? true : undefined}>
                      {CYCLES.map((c) => <option key={c} value={c}>{PM_CYCLE_LABEL[c]}</option>)}
                    </Select>
                    {errors.cycle && <p className="nxcl-err">{errors.cycle}</p>}
                  </div>
                </div>
                <div className="nxcl-fld">
                  <label htmlFor="f-description">คำอธิบาย</label>
                  <textarea id="f-description" className="nxcl-in" rows={4} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="แม่แบบนี้ใช้ตอนไหน" />
                  <small>ไม่บังคับ</small>
                </div>
              </div>
            </section>
            <section className="nx-card nx-still nxcl-save">
              {mode === "edit" ? (
                <p>บันทึกแล้วเป็น <b>เวอร์ชัน {(version ?? 1) + 1}</b> · มีผลกับงาน PM ที่สร้างหลังจากนี้{usage != null && <> · ใช้อยู่ใน <b>{usage} งาน</b> (งานเดิมไม่เปลี่ยน)</>}</p>
              ) : (
                <p>สร้างแล้วเป็น <b>เวอร์ชัน 1</b> และเลือกใช้ได้ทันทีตอนสร้างงาน PM ของ{PM_DEVICE_TYPE_LABEL[deviceType as keyof typeof PM_DEVICE_TYPE_LABEL] ?? "อุปกรณ์ชนิดนี้"}</p>
              )}
              <button type="submit" className="nxr-btn pri" disabled={pending}>
                {pending && <Loader2 className="animate-spin" aria-hidden="true" />}{mode === "create" ? "สร้างแม่แบบ" : "บันทึกแม่แบบ"}
              </button>
              <Link className="nxr-btn" href="/pm/checklists">ยกเลิก</Link>
            </section>
          </aside>
        </div>
      </div>
    </form>
  );
}
