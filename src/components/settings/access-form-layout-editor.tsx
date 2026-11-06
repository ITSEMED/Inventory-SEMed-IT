"use client";

import { Select } from "@/components/ui/select";
import { useEffect, useRef, useState, useCallback } from "react";
import { toast } from "sonner";
import { Check, Loader2, Plus, Save, Search, Trash2, Undo2, Upload, X } from "lucide-react";
import {
  getAccessFormTemplateData, uploadAccessFormTemplate, deleteAccessFormTemplate, saveFieldPlacements,
  type AccessFormTemplateData, type FieldPlacementInput,
} from "@/lib/actions/access-form-templates";
import { ACCESS_FORM_FIELDS, type AccessFormCode } from "@/lib/access-form-fields";
import { useConfirm } from "@/components/ui/use-confirm";
import { cn } from "@/lib/utils";
import { pageSizeLabel, unsavedCount } from "@/lib/pm/pm-form-settings-view.pure";
import { accessFieldFact, accessOptionalReason, accessSample, accessStages } from "@/lib/pdf-layout/layout-b.pure";
import { FieldBox, NudgePad, NumInput, PaperSheet, PdfPageImage, useFitWidth } from "@/components/settings/pdf-layout-parts";

const r1 = (v: number) => Math.round(v * 10) / 10;
const dot = (c: string) => <i className="nxpf-dot" style={{ "--c": `var(${c})` } as React.CSSProperties} />;

/**
 * ตัวแก้ไขตำแหน่งช่องข้อมูลบนแม่แบบฟอร์ม PDF ต้นฉบับ FM-IT-01/09/10 — ลากวางกล่องทับรูปหน้ากระดาษจริง (แนว Crystal Reports)
 * ธีม nx แบบ B "ตามเส้นทางของคำขอ" (ผู้ใช้เลือก 2569-10-17 docs/mockups/access-layout-editor-nx-b.src.html)
 * กระดาษกว้างเต็มคอลัมน์ขวา (ผู้ใช้สั่งให้เต็มหน้า วางกรอบง่าย)
 *
 *  - รายการช่องเรียงตามช่วงที่ค่าโผล่บนกระดาษ (accessStages): ยื่นคำขอ → ขั้นอนุมัติ → แจ้งผล → ผู้ขอรับทราบ
 *    แต่ละช่องมีตัวอย่างรูปแบบค่า · ช่องที่กระดาษไม่มีที่ว่างติดป้าย "ไม่บังคับ" และไม่นับเข้ายอดที่ต้องวาง
 *  - พิกัดที่เก็บเป็นหน่วย pt ของ PDF จริงเสมอ (ไม่ใช่ px จอ) แปลงไป-กลับด้วย `scale` ที่นี่ที่เดียว
 * ตรรกะโหลด/อัปโหลด/ลบ/เลิกทำ/บันทึก/จำกัดค่า เป็นของเดิมทั้งหมด
 */
const FORM_CODE_TABS: { key: AccessFormCode; label: string }[] = [
  { key: "FM-IT-01", label: "FM-IT-01 · ขอสิทธิ์" },
  { key: "FM-IT-09", label: "FM-IT-09 · แก้ไขสิทธิ์" },
  { key: "FM-IT-10", label: "FM-IT-10 · ยกเลิกสิทธิ์" },
];

/** ตัวสลับฟอร์ม + ตัวแก้ไข — เตือนก่อนสลับฟอร์มถ้ายังมีตำแหน่งที่ลากไว้แต่ยังไม่กดบันทึก
 *  (สลับฟอร์ม = unmount ตัวแก้ไขเดิมทิ้ง ถ้าไม่เตือนงานที่ลากไว้จะหายเงียบ ๆ) */
export function AccessFormLayoutTabs() {
  const [formCode, setFormCode] = useState<AccessFormCode>("FM-IT-01");
  const [dirty, setDirty] = useState(false);
  const { confirm, dialog } = useConfirm();

  async function switchTo(next: AccessFormCode) {
    if (next === formCode) return;
    if (dirty) {
      const ok = await confirm({ title: "ยังไม่ได้บันทึกตำแหน่งช่อง", description: "สลับฟอร์มตอนนี้จะทำให้การลากวางที่ยังไม่ได้กด \"บันทึกตำแหน่ง\" หายไป — สลับเลยไหม?", tone: "destructive", confirmLabel: "สลับเลย" });
      if (!ok) return;
    }
    setDirty(false);
    setFormCode(next);
  }

  return (
    <div className="nxpf nxlb">
      <p className="nxdm-note">อัปโหลดไฟล์ PDF ต้นฉบับที่สแกน/อนุมัติแล้วจริง แล้ววางกล่องข้อมูลทับตำแหน่งที่ต้องการ ตอนพิมพ์ระบบวางค่าจริงทับไฟล์นี้ตรง ๆ เอกสารจึงเหมือนต้นฉบับ · ฟอร์มที่ยังไม่มีแม่แบบหรือยังไม่วางช่อง ระบบใช้ฟอร์มที่วาดเองแทนอัตโนมัติ</p>
      <div className="nxlb-forms">
        <span>ฟอร์ม</span>
        <div className="nx-seg" role="group" aria-label="เลือกฟอร์ม">
          {FORM_CODE_TABS.map((ft) => (
            <button key={ft.key} type="button" aria-pressed={formCode === ft.key} onClick={() => switchTo(ft.key)}>
              {ft.label}
              {formCode === ft.key && dirty && <i className="nxpf-dot" style={{ "--c": "var(--nx-warn)" } as React.CSSProperties} title="ยังไม่ได้บันทึก" />}
            </button>
          ))}
        </div>
      </div>
      <AccessFormLayoutEditor key={formCode} formCode={formCode} formLabel={FORM_CODE_TABS.find((f) => f.key === formCode)!.label} onDirtyChange={setDirty} />
      {dialog}
    </div>
  );
}

function AccessFormLayoutEditor({ formCode, formLabel, onDirtyChange }: { formCode: AccessFormCode; formLabel: string; onDirtyChange: (dirty: boolean) => void }) {
  const [data, setData] = useState<AccessFormTemplateData | null | undefined>(undefined); // undefined = กำลังโหลด
  const [loadError, setLoadError] = useState<string | null>(null);
  const [placements, setPlacements] = useState<Record<string, FieldPlacementInput>>({});
  const [savedPlacements, setSavedPlacements] = useState<Record<string, FieldPlacementInput>>({});
  const [selected, setSelected] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState("");
  // ซูมเฉพาะพื้นที่ PDF — แยกจากซูมทั้งหน้าเบราว์เซอร์ (ผู้ใช้ขอ 2569-08-26) · 100% = กว้างเต็มคอลัมน์
  const [zoom, setZoom] = useState(1);
  const [fitRef, fitW] = useFitWidth(700);
  const { confirm, dialog } = useConfirm();

  // ประวัติแก้ไข (Ctrl/Cmd+Z) — เก็บสแนปช็อตก่อนเริ่มลาก/ปรับขนาด/เพิ่ม/ลบ/แก้ตัวเลขแต่ละครั้ง (ไม่ใช่ทุก pixel ที่ขยับ)
  const undoStackRef = useRef<Record<string, FieldPlacementInput>[]>([]);
  const [canUndo, setCanUndo] = useState(false);
  function pushHistory() {
    undoStackRef.current.push(placements);
    if (undoStackRef.current.length > 50) undoStackRef.current.shift();
    setCanUndo(true);
  }
  function undo() {
    const prev = undoStackRef.current.pop();
    if (prev) { setPlacements(prev); if (selected && !prev[selected]) setSelected(null); }
    setCanUndo(undoStackRef.current.length > 0);
  }

  const dirty = JSON.stringify(placements) !== JSON.stringify(savedPlacements);
  useEffect(() => { onDirtyChange(dirty); }, [dirty, onDirtyChange]);

  const load = useCallback(() => {
    setData(undefined);
    setLoadError(null);
    undoStackRef.current = [];
    setCanUndo(false);
    getAccessFormTemplateData(formCode)
      .then((d) => {
        setData(d);
        const initial = Object.fromEntries((d?.fields ?? []).map((f) => [f.fieldKey, f]));
        setPlacements(initial);
        setSavedPlacements(initial);
      })
      // ไม่มี catch = error ใด ๆ (session หลุด, Supabase ล่ม) ค้างที่ "กำลังโหลด…" ตลอดไป — อาการที่เจอจริงบน prod
      .catch((e) => setLoadError((e as Error).message || "โหลดข้อมูลไม่สำเร็จ"));
  }, [formCode]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!dirty) return;
    function onBeforeUnload(e: BeforeUnloadEvent) { e.preventDefault(); }
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  async function handleUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    const fd = new FormData();
    fd.set("file", file);
    const r = await uploadAccessFormTemplate(formCode, fd);
    setUploading(false);
    e.target.value = "";
    if (r.ok) {
      if (r.warning) toast.warning(r.warning); else toast.success("อัปโหลดแม่แบบแล้ว");
      load();
    } else toast.error(r.error ?? "อัปโหลดไม่สำเร็จ");
  }

  async function handleDeleteTemplate() {
    const ok = await confirm({ title: `ลบแม่แบบ ${formCode}?`, description: `ตำแหน่งช่องที่วางไว้ทั้งหมด (${Object.keys(savedPlacements).length} ช่อง) จะหายไปด้วย ใบที่พิมพ์จะกลับไปใช้ฟอร์มที่ระบบวาดเอง`, tone: "destructive", confirmLabel: "ลบแม่แบบ" });
    if (!ok) return;
    const r = await deleteAccessFormTemplate(formCode);
    if (r.ok) { toast.success("ลบแล้ว"); load(); } else toast.error(r.error ?? "ลบไม่สำเร็จ");
  }

  function addField(key: string) {
    pushHistory();
    // กระจายตำแหน่งเริ่มต้นของช่องใหม่ตามจำนวนช่องที่วางแล้ว กันวางซ้อนทับช่องแรกเป๊ะ ๆ (บั๊กจริงตอนเพิ่มช่องที่สอง) วนทุก 10 ช่องกันหลุดจอ
    const placedCount = Object.keys(placements).length;
    const offset = (placedCount % 10) * 24;
    setPlacements((prev) => ({ ...prev, [key]: { fieldKey: key, x: 40 + offset, y: 40 + offset, width: 160, height: 20, fontSize: 10, align: "left" } }));
    setSelected(key);
  }
  function removeField(key: string) {
    pushHistory();
    setPlacements((prev) => { const next = { ...prev }; delete next[key]; return next; });
    if (selected === key) setSelected(null);
  }
  function updateField(key: string, patch: Partial<FieldPlacementInput>) {
    setPlacements((prev) => ({ ...prev, [key]: { ...prev[key], ...patch } }));
  }
  /** แก้ผ่านช่องตัวเลข — ไม่ยอมให้ค่าติดลบหรือเกินขอบหน้ากระดาษ กันพิมพ์ผิดแล้วช่องหลุดออกนอกเอกสารแบบมองไม่เห็น */
  function updateFieldClamped(key: string, field: keyof FieldPlacementInput, raw: number) {
    if (!data) return;
    const current = placements[key];
    let v = raw;
    if (field === "x") v = Math.max(0, Math.min(raw, data.pageWidth - current.width));
    else if (field === "y") v = Math.max(0, Math.min(raw, data.pageHeight - current.height));
    else if (field === "width") v = Math.max(10, Math.min(raw, data.pageWidth - current.x));
    else if (field === "height") v = Math.max(6, Math.min(raw, data.pageHeight - current.y));
    else if (field === "fontSize") v = Math.max(4, Math.min(raw, 72));
    updateField(key, { [field]: v } as Partial<FieldPlacementInput>);
  }
  // ปุ่มขยับทีละ 1 pt (ใหม่ในรอบธีม nx — ใบ KPI มีมาก่อน) สำหรับจอสัมผัส
  function nudge(key: string, dx: number, dy: number) {
    pushHistory();
    const p = placements[key];
    updateFieldClamped(key, dx ? "x" : "y", dx ? p.x + dx : p.y + dy);
  }

  async function handleSave() {
    setSaving(true);
    const r = await saveFieldPlacements(formCode, Object.values(placements));
    setSaving(false);
    if (r.ok) { toast.success("บันทึกตำแหน่งช่องแล้ว"); setSavedPlacements(placements); } else toast.error(r.error ?? "บันทึกไม่สำเร็จ");
  }

  const uploadLabel = (text: string, primary = false) => (
    <label className={cn("nxr-btn nxpf-up", primary && "pri")} aria-disabled={uploading}>
      {uploading ? <Loader2 className="nxpf-spin" aria-hidden="true" /> : <Upload aria-hidden="true" />}
      {text}
      <input type="file" accept="application/pdf" className="sr-only" disabled={uploading} onChange={handleUpload} />
    </label>
  );

  if (loadError) {
    return (
      <section className="nx-card nx-still nxpf-drop" role="alert">
        <h3>โหลดแม่แบบ {formCode} ไม่สำเร็จ</h3>
        <p>{loadError}</p>
        <button type="button" className="nxr-btn" onClick={load}>ลองใหม่</button>
      </section>
    );
  }

  if (data === undefined) {
    return (
      <>
        <span className="nx-sk h-[76px]" aria-hidden="true" />
        <span className="nx-sk h-[420px]" aria-hidden="true" />
        <span className="sr-only" role="status">กำลังโหลดแม่แบบ…</span>
      </>
    );
  }

  const registryKeys = (data?.fieldRegistry ?? ACCESS_FORM_FIELDS[formCode]).map((f) => f.key);
  const labelOf = (k: string) => (data?.fieldRegistry ?? ACCESS_FORM_FIELDS[formCode]).find((f) => f.key === k)?.label ?? k;
  const stages = accessStages(formCode, registryKeys);

  if (data === null) {
    return (
      <div className="nxpf-empty">
        <section className="nx-card nx-still nxpf-drop">
          <h3>ยังไม่มีแม่แบบ PDF สำหรับ {formLabel}</h3>
          <p>อัปโหลดไฟล์ PDF ต้นฉบับที่สแกน/อนุมัติแล้วจริง ระบบจะพิมพ์โดยวางค่าทับไฟล์นี้ตรง ๆ แทนการวาดฟอร์มขึ้นใหม่</p>
          <ul>
            <li>ระหว่างนี้ใบที่พิมพ์ใช้ฟอร์มที่ระบบวาดเองแทนโดยอัตโนมัติ</li>
            <li>แต่ละฟอร์มมีแม่แบบของตัวเอง</li>
            <li>ถ้าไฟล์มีหลายหน้า วางช่องได้เฉพาะหน้าแรก</li>
          </ul>
          {uploadLabel("เลือกไฟล์ PDF", true)}
        </section>
        <section className="nx-card nx-still">
          <div className="nxpf-fh"><h2>ช่องข้อมูลของ {formCode}</h2><span>{registryKeys.length} ช่อง</span></div>
          {stages.map((s) => (
            <div key={s.title}>
              <p className="nxpf-gl">{s.title} · {s.keys.length} ช่อง</p>
              <ul className="nxpf-reg">{s.keys.map((k) => <li key={k}>{labelOf(k)}</li>)}</ul>
            </div>
          ))}
        </section>
        {dialog}
      </div>
    );
  }

  const canvasWidthPx = Math.max(280, fitW) * zoom;
  const scale = canvasWidthPx / data.pageWidth;
  const canvasHeightPx = data.pageHeight * scale;
  const unsaved = unsavedCount(placements, savedPlacements);
  const required = registryKeys.filter((k) => !accessOptionalReason(formCode, k));
  const q = search.trim().toLowerCase();

  function editPanel(key: string) {
    const p = placements[key];
    const fact = accessFieldFact(formCode, key);
    return (
      <div className="nxlb-ed">
        <div className="nxpf-grid nxlb-g3">
          <NumInput label="X (pt)" value={p.x} onFocus={pushHistory} onChange={(v) => updateFieldClamped(key, "x", v)} />
          <NumInput label="Y (pt)" value={p.y} onFocus={pushHistory} onChange={(v) => updateFieldClamped(key, "y", v)} />
          <NumInput label="กว้าง (pt)" value={p.width} onFocus={pushHistory} onChange={(v) => updateFieldClamped(key, "width", v)} />
          <NumInput label="สูง (pt)" value={p.height} onFocus={pushHistory} onChange={(v) => updateFieldClamped(key, "height", v)} />
          <NumInput label="ขนาดตัวอักษร" value={p.fontSize} onFocus={pushHistory} onChange={(v) => updateFieldClamped(key, "fontSize", v)} />
          <label>
            จัดแนว
            <Select aria-label="จัดแนว" className="nxpf-in" value={p.align} onChange={(e) => { pushHistory(); updateField(key, { align: e.target.value as FieldPlacementInput["align"] }); }}>
              <option value="left">ซ้าย</option>
              <option value="center">กลาง</option>
              <option value="right">ขวา</option>
            </Select>
          </label>
        </div>
        <NudgePad hint="สำหรับจอสัมผัส หรือเล็งให้ตรงเส้นประบนกระดาษ" onNudge={(dx, dy) => nudge(key, dx, dy)} />
        {fact && <p className="nxlb-note">{fact}</p>}
        <footer>
          <button type="button" className="nxr-btn" onClick={() => setSelected(null)}><X aria-hidden="true" />พับ</button>
          <button type="button" className="nxr-btn dng" onClick={() => removeField(key)}><Trash2 aria-hidden="true" />เอาช่องนี้ออกจากฟอร์ม</button>
        </footer>
      </div>
    );
  }

  function row(key: string) {
    const p = placements[key];
    const on = selected === key && !!p;
    const opt = accessOptionalReason(formCode, key);
    const sample = accessSample(formCode, key);
    const meta = p ? `x ${r1(p.x)} · y ${r1(p.y)} · ${r1(p.width)}×${r1(p.height)} · ${r1(p.fontSize)}pt` : opt ? `ไม่บังคับ — ${opt}` : "ยังไม่ได้วาง — ไม่พิมพ์ค่านี้";
    const changed = p && JSON.stringify(p) !== JSON.stringify(savedPlacements[key]);
    return (
      <div key={key} className={cn("nxlb-it", on && "on", !p && !opt && "todo")}>
        <button type="button" className="nxlb-r" aria-expanded={p ? on : undefined}
          onClick={() => { if (!p) addField(key); else setSelected(on ? null : key); }}>
          <span>
            <b>{labelOf(key)}</b>
            {sample && <q>{sample}</q>}
            <small>{meta}</small>
          </span>
          <span className="st">{p ? (changed ? <>{dot("--nx-warn")}ยังไม่บันทึก</> : <>{dot("--nx-ok")}วางแล้ว</>) : <><Plus aria-hidden="true" />วาง</>}</span>
        </button>
        {on && editPanel(key)}
      </div>
    );
  }

  const journey = stages.map((s, i) => {
    const keys = s.keys.filter((k) => !q || labelOf(k).toLowerCase().includes(q));
    if (!keys.length) return null;
    const need = s.keys.filter((k) => !accessOptionalReason(formCode, k));
    const done = need.filter((k) => placements[k]).length;
    const ok = done === need.length;
    return (
      <section key={s.title} className={cn("nxlb-st", ok && "done")} aria-label={s.title}>
        <i aria-hidden="true">{ok ? <Check /> : i + 1}</i>
        <div>
          <header>
            <b>{s.title}</b>
            <small>{done}/{need.length}{s.keys.length > need.length ? ` · ไม่บังคับ ${s.keys.length - need.length}` : ""}</small>
            <p>{s.when}</p>
          </header>
          {keys.map(row)}
        </div>
      </section>
    );
  });

  return (
    <>
      <section className="nx-card nx-still nxlb-tb">
        <p>
          <span>{dot(unsaved ? "--nx-warn" : "--nx-ok")}<b>{unsaved ? `ยังไม่ได้บันทึก ${unsaved} ช่อง` : "บันทึกแล้วทุกช่อง"}</b></span>
          <span>ต้องวาง {required.filter((k) => placements[k]).length} จาก {required.length} ช่อง</span>
          <span>{formCode} · {pageSizeLabel(data.pageWidth, data.pageHeight)}</span>
        </p>
        <div className="nxpf-acts">
          {uploadLabel("อัปโหลดใหม่")}
          <button type="button" className="nxr-btn dng" onClick={handleDeleteTemplate}><Trash2 aria-hidden="true" />ลบแม่แบบ</button>
          <button type="button" className="nxr-btn" onClick={undo} disabled={!canUndo} title="เลิกทำ (Ctrl/Cmd+Z)"><Undo2 aria-hidden="true" />เลิกทำ</button>
          <button type="button" className="nxr-btn pri" onClick={handleSave} disabled={saving}>
            {saving ? <Loader2 className="nxpf-spin" aria-hidden="true" /> : <Save aria-hidden="true" />}บันทึกตำแหน่ง
          </button>
        </div>
      </section>

      <div className="nxlb-cols" onKeyDownCapture={(e) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z" && !(e.target instanceof HTMLInputElement && e.target.type === "search")) { e.preventDefault(); undo(); } }}>
        <div className="nxlb-list">
          <label className="nxr-search nxpf-find">
            <Search aria-hidden="true" />
            <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="ค้นหาช่อง" aria-label="ค้นหาช่องข้อมูล" spellCheck={false} autoComplete="off" />
          </label>
          <section className="nx-card nx-still nxlb-path" aria-label="ช่องข้อมูลตามเส้นทางของคำขอ">
            {journey}
            {journey.every((j) => j === null) && <p className="nxpf-hint">ไม่พบช่องที่ตรงกับ “{search.trim()}”</p>}
          </section>
        </div>

        <aside className="nxlb-prev">
          <PaperSheet
            label={`กระดาษของแม่แบบ ${formCode}`} zoom={zoom} setZoom={setZoom} dirty={dirty} fitRef={fitRef}
            widthPx={canvasWidthPx} heightPx={canvasHeightPx}
            hint="ลากกล่องเพื่อย้าย ลากมุมล่างขวาเพื่อปรับขนาด · โฟกัสกล่องแล้วกดลูกศรเพื่อย้ายทีละจุด Shift + ลูกศรเพื่อปรับขนาด · พิกัดเป็นหน่วย pt ของไฟล์ PDF จริง · กดกล่องเพื่อกางช่องนั้นในรายการซ้าย"
          >
            {data.pdfUrl && <PdfPageImage pdfUrl={data.pdfUrl} widthPx={canvasWidthPx} heightPx={canvasHeightPx} />}
            {data.fieldRegistry.filter((f) => placements[f.key]).map((f) => {
              const p = placements[f.key];
              return (
                <FieldBox
                  key={f.key}
                  label={f.label}
                  selected={selected === f.key}
                  xPx={p.x * scale} yPx={p.y * scale} widthPx={p.width * scale} heightPx={p.height * scale} xPt={p.x} yPt={p.y}
                  fontSizePx={p.fontSize * scale} align={p.align}
                  onSelect={() => setSelected(f.key)}
                  onDragStart={pushHistory}
                  onMove={(dxPx, dyPx) => updateField(f.key, { x: p.x + dxPx / scale, y: p.y + dyPx / scale })}
                  onResize={(dwPx, dhPx) => updateField(f.key, { width: Math.max(20, p.width + dwPx / scale), height: Math.max(12, p.height + dhPx / scale) })}
                  canvasWidthPx={canvasWidthPx}
                  canvasHeightPx={canvasHeightPx}
                />
              );
            })}
          </PaperSheet>
        </aside>
      </div>
      {dialog}
    </>
  );
}
