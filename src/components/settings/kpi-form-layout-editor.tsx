"use client";

import { Select } from "@/components/ui/select";
import { useEffect, useRef, useState, useCallback } from "react";
import { toast } from "sonner";
import { Loader2, Plus, Save, Search, Trash2, Undo2, Upload, X } from "lucide-react";
import {
  getKpiFormTemplateData, uploadKpiFormTemplate, deleteKpiFormTemplate, saveKpiFieldPlacements,
  type KpiFormTemplateData, type KpiFieldPlacementInput,
} from "@/lib/actions/kpi-form-templates";
import { useConfirm } from "@/components/ui/use-confirm";
import { cn } from "@/lib/utils";
import { KPI_FORM_FIELDS } from "@/lib/kpi-form-fields";
import { ghostRowOffsets, pageSizeLabel, unsavedCount } from "@/lib/pm/pm-form-settings-view.pure";
import { KPI_SINGLE_ROW_KEYS, KPI_SPLIT_KEYS, isRepeatingRow, kpiMonthRuler, kpiRowContext, kpiRowFlags, kpiTotalRowY } from "@/lib/pdf-layout/layout-b.pure";
import { FieldBox, NudgePad, NumInput, PaperSheet, PdfPageImage, useFitWidth } from "@/components/settings/pdf-layout-parts";

const GROUPS = ["header", "row", "total", "signature"] as const;
const GROUP_LABEL: Record<string, string> = {
  header: "หัวใบ", row: "แถวข้อมูลรายเดือน (วางแถวมกราคม)", total: "แถวรวม/เฉลี่ย", signature: "บล็อกลงชื่อ",
};
const ALIGN_LABEL = { left: "ซ้าย", center: "กลาง", right: "ขวา" } as const;
const r1 = (v: number) => Math.round(v * 10) / 10;
const dot = (c: string) => <i className="nxpf-dot" style={{ "--c": `var(${c})` } as React.CSSProperties} />;

/**
 * ตัวแก้ไขตำแหน่งช่องข้อมูลบนแม่แบบ FM-MR-16-1 — ธีม nx แบบ B "ตารางพิกัดตามส่วนของใบ" (ผู้ใช้เลือก 2569-10-17
 * docs/mockups/kpi-layout-editor-nx-b.src.html) กระดาษกว้างเต็มคอลัมน์ขวา (ผู้ใช้สั่งให้เต็มหน้า วางกรอบง่าย)
 *
 *  - ซ้าย: รายการช่องแยก 4 ส่วนของใบ ทุกแถวโชว์พิกัดเป็นตัวเลข · คอลัมน์รายเดือนที่ Y/ระยะห่างไม่ตรงคอลัมน์อื่นมีป้าย
 *    (kpiRowContext/kpiRowFlags) · กดแถว = กางแก้ในที่ · ช่องที่ยังไม่วาง กดแล้ววางทันที
 *  - ขวา: กระดาษติดจอ ลากย้าย/ปรับขนาด/ลูกศรเหมือนเดิม
 *  - แถวกลุ่ม "row" ซ้ำ 12 เดือน: วางแค่แถวมกราคม แล้วตั้ง rowCount + rowHeight (kpi-form-render.ts คำนวณเดือนถัดไปเอง)
 *    ไม้บรรทัดเดือนบอกว่าแต่ละเดือนลงที่ y เท่าไร และเตือนเมื่อแถวท้ายทับแถวรวม
 * ตรรกะโหลด/อัปโหลด/ลบ/เลิกทำ/บันทึก/จำกัดค่า เป็นของเดิมทั้งหมด
 */
export function KpiFormLayoutEditor() {
  const [data, setData] = useState<KpiFormTemplateData | null | undefined>(undefined);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [placements, setPlacements] = useState<Record<string, KpiFieldPlacementInput>>({});
  const [savedPlacements, setSavedPlacements] = useState<Record<string, KpiFieldPlacementInput>>({});
  const [selected, setSelected] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState("");
  const [zoom, setZoom] = useState(1);
  const [fitRef, fitW] = useFitWidth(900);
  const { confirm, dialog } = useConfirm();

  const undoStackRef = useRef<Record<string, KpiFieldPlacementInput>[]>([]);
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

  const load = useCallback(() => {
    setData(undefined);
    setLoadError(null);
    undoStackRef.current = [];
    setCanUndo(false);
    getKpiFormTemplateData()
      .then((d) => {
        setData(d);
        const initial = Object.fromEntries((d?.fields ?? []).map((f) => [f.fieldKey, f]));
        setPlacements(initial);
        setSavedPlacements(initial);
      })
      .catch((e) => setLoadError((e as Error).message || "โหลดข้อมูลไม่สำเร็จ"));
  }, []);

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
    const r = await uploadKpiFormTemplate(fd);
    setUploading(false);
    e.target.value = "";
    if (r.ok) {
      if (r.warning) toast.warning(r.warning); else toast.success("อัปโหลดแม่แบบแล้ว");
      load();
    } else toast.error(r.error ?? "อัปโหลดไม่สำเร็จ");
  }

  async function handleDeleteTemplate() {
    const ok = await confirm({ title: "ลบแม่แบบ FM-MR-16-1?", description: `ตำแหน่งช่องที่วางไว้ทั้งหมด (${Object.keys(savedPlacements).length} ช่อง) จะหายไปด้วย และการส่งออก PDF ทับแม่แบบจากหน้าใบ KPI จะใช้ไม่ได้จนกว่าจะอัปโหลดใหม่`, tone: "destructive", confirmLabel: "ลบแม่แบบ" });
    if (!ok) return;
    const r = await deleteKpiFormTemplate();
    if (r.ok) { toast.success("ลบแล้ว"); load(); } else toast.error(r.error ?? "ลบไม่สำเร็จ");
  }

  function addField(key: string) {
    pushHistory();
    const placedCount = Object.keys(placements).length;
    const offset = (placedCount % 10) * 24;
    setPlacements((prev) => ({ ...prev, [key]: { fieldKey: key, x: 40 + offset, y: 40 + offset, width: 160, height: 20, fontSize: 10, align: "left", rowCount: 1, rowHeight: 0 } }));
    setSelected(key);
  }
  function removeField(key: string) {
    pushHistory();
    setPlacements((prev) => { const next = { ...prev }; delete next[key]; return next; });
    if (selected === key) setSelected(null);
  }
  function updateField(key: string, patch: Partial<KpiFieldPlacementInput>) {
    setPlacements((prev) => ({ ...prev, [key]: { ...prev[key], ...patch } }));
  }
  function updateFieldClamped(key: string, field: keyof KpiFieldPlacementInput, raw: number) {
    if (!data) return;
    const current = placements[key];
    let v = raw;
    if (field === "x") v = Math.max(0, Math.min(raw, data.pageWidth - current.width));
    else if (field === "y") v = Math.max(0, Math.min(raw, data.pageHeight - current.height));
    else if (field === "width") v = Math.max(10, Math.min(raw, data.pageWidth - current.x));
    else if (field === "height") v = Math.max(6, Math.min(raw, data.pageHeight - current.y));
    else if (field === "fontSize") v = Math.max(4, Math.min(raw, 72));
    else if (field === "rowCount") v = Math.max(1, Math.min(raw, 12));
    else if (field === "rowHeight") v = Math.max(0, raw);
    updateField(key, { [field]: v } as Partial<KpiFieldPlacementInput>);
  }

  // ขยับด้วยปุ่ม — ทางเลือกของจอสัมผัส: กล่องบนกระดาษเป็นขนาดจริงของช่อง ใช้นิ้วลากให้แม่นไม่ได้
  function nudge(key: string, dx: number, dy: number) {
    pushHistory();
    const p = placements[key];
    updateFieldClamped(key, dx ? "x" : "y", dx ? p.x + dx : p.y + dy);
  }

  async function handleSave() {
    setSaving(true);
    const r = await saveKpiFieldPlacements(Object.values(placements));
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
      <div className="nxpf nxlb">
        <section className="nx-card nx-still nxpf-drop" role="alert">
          <h3>โหลดแม่แบบไม่สำเร็จ</h3>
          <p>{loadError}</p>
          <button type="button" className="nxr-btn" onClick={load}>ลองใหม่</button>
        </section>
      </div>
    );
  }

  if (data === undefined) {
    return (
      <div className="nxpf nxlb" aria-busy="true">
        <span className="nx-sk h-[76px]" aria-hidden="true" />
        <span className="nx-sk h-[420px]" aria-hidden="true" />
        <span className="sr-only" role="status">กำลังโหลดแม่แบบ…</span>
      </div>
    );
  }

  if (data === null) {
    return (
      <div className="nxpf nxlb">
        <div className="nxpf-empty">
          <section className="nx-card nx-still nxpf-drop">
            <h3>ยังไม่มีแม่แบบ PDF ของใบ FM-MR-16-1</h3>
            <p>อัปโหลดไฟล์ PDF ต้นฉบับว่างที่ QMR อนุมัติแล้ว ระบบจะพิมพ์ค่าทับไฟล์นี้ตรง ๆ แทนการวาดฟอร์มขึ้นใหม่ · ตอนนี้ส่งออกได้เฉพาะแบบที่ระบบวาดเอง</p>
            <ul>
              <li>ใบเดียวใช้ได้กับ KPI ทุกข้อ</li>
              <li>แถวรายเดือนวางแค่มกราคม แล้วตั้งให้ซ้ำ 12 เดือน</li>
              <li>ถ้าไฟล์มีหลายหน้า วางช่องได้เฉพาะหน้าแรก</li>
            </ul>
            {uploadLabel("เลือกไฟล์ PDF", true)}
          </section>
          <section className="nx-card nx-still">
            <div className="nxpf-fh"><h2>ช่องข้อมูลที่ระบบเติมให้</h2><span>{KPI_FORM_FIELDS.length} ช่อง</span></div>
            {GROUPS.map((g) => {
              const items = KPI_FORM_FIELDS.filter((f) => f.group === g);
              return (
                <div key={g}>
                  <p className="nxpf-gl">{GROUP_LABEL[g]} · {items.length} ช่อง</p>
                  <ul className="nxpf-reg">{items.map((f) => <li key={f.key}>{f.label}</li>)}</ul>
                </div>
              );
            })}
          </section>
        </div>
        {dialog}
      </div>
    );
  }

  const canvasWidthPx = Math.max(280, fitW) * zoom;
  const scale = canvasWidthPx / data.pageWidth;
  const canvasHeightPx = data.pageHeight * scale;
  const registry = data.fieldRegistry;
  const groupOf = (k: string) => registry.find((f) => f.key === k)?.group;
  const rowCtx = kpiRowContext(placements, groupOf);
  const totalY = kpiTotalRowY(placements, groupOf);
  const unsaved = unsavedCount(placements, savedPlacements);
  const placedCount = registry.filter((f) => placements[f.key]).length;
  const q = search.trim().toLowerCase();
  const noMatch = q !== "" && !registry.some((f) => f.label.toLowerCase().includes(q));

  function editPanel(key: string, group: string) {
    const p = placements[key];
    const ruler = group === "row" && !KPI_SINGLE_ROW_KEYS.has(key) ? kpiMonthRuler(p, totalY) : null;
    const clash = ruler?.some((m) => m.clash);
    const last = p.rowCount > 0 ? r1(p.y + p.rowHeight * (p.rowCount - 1) + p.height) : p.y;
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
            <Select aria-label="จัดแนว" className="nxpf-in" value={p.align} onChange={(e) => { pushHistory(); updateField(key, { align: e.target.value as KpiFieldPlacementInput["align"] }); }}>
              <option value="left">ซ้าย</option>
              <option value="center">กลาง</option>
              <option value="right">ขวา</option>
            </Select>
          </label>
        </div>
        <NudgePad hint="สำหรับจอสัมผัส หรือเล็งให้ตรงเส้นของตาราง" onNudge={(dx, dy) => nudge(key, dx, dy)} />
        {/* เฉพาะช่องกลุ่ม "row" ที่ซ้ำได้ — วางแค่แถวมกราคม ระบบคำนวณเดือนถัดไปเองตอนพิมพ์ (kpi-form-render.ts) */}
        {group === "row" && (
          <div className="nxpf-rep">
            <div className="nxpf-grid">
              <NumInput label="จำนวนแถว" value={p.rowCount} onFocus={pushHistory} onChange={(v) => updateFieldClamped(key, "rowCount", v)} />
              <NumInput label="ระยะห่างแถว (pt)" value={p.rowHeight} onFocus={pushHistory} onChange={(v) => updateFieldClamped(key, "rowHeight", v)} />
            </div>
            {ruler ? (
              <>
                <p>วางเฉพาะแถว <b>มกราคม</b> ระบบพิมพ์เดือนถัดไปลงมาตามระยะห่างนี้ · 1 = แถวเดียว (ยังไม่ซ้ำ) · 12 = ซ้ำครบทุกเดือน</p>
                <ol className="nxlb-ruler" aria-label="ตำแหน่ง y ของแต่ละเดือน (pt)">
                  {ruler.map((m) => <li key={m.month} className={cn(m.y == null && "off", m.clash && "bad")}><span>{m.month}</span><b>{m.y ?? "—"}</b></li>)}
                </ol>
                {totalY == null ? (
                  <p className="nxlb-warn">{dot("--nx-muted")}ยังไม่ได้วางแถว “รวม/เฉลี่ย” จึงยังเช็กไม่ได้ว่าแถวท้ายชนหรือไม่</p>
                ) : clash ? (
                  <p className="nxlb-warn">{dot("--nx-crit")}แถวท้ายลงทับแถว “รวม/เฉลี่ย” (y {r1(totalY)} pt) — ลดระยะห่างแถว</p>
                ) : (
                  <p className="nxlb-warn">{dot("--nx-ok")}เดือนสุดท้ายจบที่ y {last} pt ไม่ชนแถว “รวม/เฉลี่ย” ({r1(totalY)} pt)</p>
                )}
              </>
            ) : (
              <p>ป้ายชื่อคอลัมน์ย่อยพิมพ์ <b>ครั้งเดียว</b> เหนือแถวมกราคมเสมอ ไม่ว่าจะตั้งจำนวนแถวเท่าไร ระบบวาดเส้นแบ่งคอลัมน์ยาวลงไปถึงแถวธันวาคมเอง</p>
            )}
          </div>
        )}
        {KPI_SPLIT_KEYS.has(key) && (
          <p className="nxlb-note"><b>ช่องนี้แบ่งคอลัมน์ย่อยเอง</b> ตามจำนวนค่าข้อมูลของ KPI แต่ละข้อ (2–3 ช่อง) วางให้กว้างเต็มคอลัมน์บนกระดาษ เส้นประในกล่องเป็นแค่ตัวอย่าง</p>
        )}
        <footer>
          <button type="button" className="nxr-btn" onClick={() => setSelected(null)}><X aria-hidden="true" />พับ</button>
          <button type="button" className="nxr-btn dng" onClick={() => removeField(key)}><Trash2 aria-hidden="true" />เอาช่องนี้ออกจากกระดาษ</button>
        </footer>
      </div>
    );
  }

  function row(f: { key: string; label: string; group: string }) {
    const p = placements[f.key];
    const on = selected === f.key && !!p;
    const rep = isRepeatingRow(f.key, f.group, p);
    const flags = rep && p ? kpiRowFlags(p, rowCtx) : null;
    const meta = p
      ? `x ${r1(p.x)} · y ${r1(p.y)} · ${r1(p.width)}×${r1(p.height)} · ${r1(p.fontSize)}pt ${ALIGN_LABEL[p.align]}${rep ? ` · ×${p.rowCount} ทุก ${r1(p.rowHeight)}` : ""}`
      : "ยังไม่ได้วาง — ไม่พิมพ์ค่านี้";
    const changed = p && JSON.stringify(p) !== JSON.stringify(savedPlacements[f.key]);
    return (
      <div key={f.key} className={cn("nxlb-it", on && "on", !p && "todo")}>
        <button type="button" className="nxlb-r" aria-expanded={p ? on : undefined}
          onClick={() => { if (!p) addField(f.key); else setSelected(on ? null : f.key); }}>
          <span>
            <b>{f.label}</b>
            <small>{meta}</small>
            {flags?.yOff && rowCtx && <span className="nxlb-flag">{dot("--nx-warn")}Y ไม่ตรงคอลัมน์อื่น (ส่วนใหญ่ {rowCtx.y})</span>}
            {flags?.gapOff && rowCtx && <span className="nxlb-flag">{dot("--nx-warn")}ระยะห่างแถวไม่เท่าคอลัมน์อื่น ({rowCtx.rowHeight})</span>}
          </span>
          <span className="st">{p ? (changed ? <>{dot("--nx-warn")}ยังไม่บันทึก</> : <>{dot("--nx-ok")}วางแล้ว</>) : <><Plus aria-hidden="true" />วาง</>}</span>
        </button>
        {on && editPanel(f.key, f.group)}
      </div>
    );
  }

  return (
    <div className="nxpf nxlb">
      <section className="nx-card nx-still nxlb-tb">
        <p>
          <span>{dot(unsaved ? "--nx-warn" : "--nx-ok")}<b>{unsaved ? `ยังไม่ได้บันทึก ${unsaved} ช่อง` : "บันทึกแล้วทุกช่อง"}</b></span>
          <span>วางแล้ว {placedCount} จาก {registry.length} ช่อง</span>
          <span>FM-MR-16-1 · {pageSizeLabel(data.pageWidth, data.pageHeight)} · ใช้กับ KPI ทุกข้อ</span>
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
          {GROUPS.map((g) => {
            const all = registry.filter((f) => f.group === g);
            const items = all.filter((f) => !q || f.label.toLowerCase().includes(q));
            if (!items.length) return null;
            return (
              <section key={g} className="nx-card nx-still nxlb-card" aria-label={GROUP_LABEL[g]}>
                <header><h2>{GROUP_LABEL[g]}</h2><span>{all.filter((f) => placements[f.key]).length}/{all.length}</span></header>
                {g === "row" && rowCtx && <p>คอลัมน์ส่วนใหญ่วางแถวมกราคมที่ y <b>{rowCtx.y}</b> pt ระยะห่างแถว <b>{rowCtx.rowHeight}</b> pt · คอลัมน์ที่ไม่ตรงมีป้ายเตือน</p>}
                {items.map(row)}
              </section>
            );
          })}
          {noMatch && <p className="nxpf-hint">ไม่พบช่องที่ตรงกับ “{search.trim()}”</p>}
        </div>

        <aside className="nxlb-prev">
          <PaperSheet
            label="กระดาษของแม่แบบ FM-MR-16-1" zoom={zoom} setZoom={setZoom} dirty={dirty} fitRef={fitRef}
            widthPx={canvasWidthPx} heightPx={canvasHeightPx}
            hint="ลากกล่องเพื่อย้าย ลากมุมล่างขวาเพื่อปรับขนาด · โฟกัสกล่องแล้วกดลูกศรเพื่อย้ายทีละจุด Shift + ลูกศรเพื่อปรับขนาด · พิกัดเป็นหน่วย pt ของไฟล์ PDF จริง · กล่องสีม่วงคือคอลัมน์ที่ซ้ำ 12 เดือน · กดกล่องเพื่อกางช่องนั้นในรายการซ้าย"
          >
            {data.pdfUrl && <PdfPageImage pdfUrl={data.pdfUrl} widthPx={canvasWidthPx} heightPx={canvasHeightPx} />}
            {registry.filter((f) => placements[f.key]).map((f) => {
              const p = placements[f.key];
              const rep = isRepeatingRow(f.key, f.group, p);
              return (
                <FieldBox
                  key={f.key}
                  label={f.label}
                  selected={selected === f.key}
                  repeating={rep}
                  badge={rep ? `× ${p.rowCount} แถว` : undefined}
                  split={KPI_SPLIT_KEYS.has(f.key)}
                  ghostOffsetsPx={rep ? ghostRowOffsets(p.rowCount, p.rowHeight).map((o) => o * scale) : []}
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
    </div>
  );
}
