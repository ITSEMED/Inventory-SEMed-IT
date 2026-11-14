"use client";

import { Select } from "@/components/ui/select";
import { useEffect, useRef, useState, useCallback } from "react";
import Link from "@/components/ui/link";
import { toast } from "sonner";
import { Check, ChevronLeft, Loader2, Plus, Save, Search, Trash2, Undo2, Upload, X, ZoomIn, ZoomOut } from "lucide-react";
import {
  getPmFormTemplateData, uploadPmFormTemplate, deletePmFormTemplate, savePmFieldPlacements,
  type PmFormTemplateData, type PmFieldPlacementInput,
} from "@/lib/actions/pm-form-templates";
import { useConfirm } from "@/components/ui/use-confirm";
import { cn } from "@/lib/utils";
import { PM_FORM_FIELDS } from "@/lib/pm-form-fields";
import { ghostRowOffsets, pageSizeLabel, setupSteps, unsavedCount } from "@/lib/pm/pm-form-settings-view.pure";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "@/components/repairs/nx-repair-report.css";
import "@/components/pm/nx-pm.css";
import "@/components/pm/nx-pm-form-settings.css";

const CANVAS_WIDTH_PX = 620;
const ZOOM_MIN = 0.5;
const ZOOM_MAX = 3;
const ZOOM_STEP = 0.25;
/** เพดานจำนวนแถวของ checklist ที่ยาวที่สุดเท่าที่ระบบเคยกำหนด (checklist ปัจจุบันยาวสุด 8 ข้อ)
 *  เผื่อไว้กว้างกว่านั้นสำหรับ checklist กำหนดเองที่ยาวขึ้นได้ในอนาคต */
const MAX_ROW_COUNT = 30;

const GROUPS = ["header", "row", "signature"] as const;
const GROUP_LABEL: Record<string, string> = {
  header: "หัวใบ", row: "รายการ checklist (วางตำแหน่งรายการที่ 1)", signature: "บล็อกพิมพ์ / ลงชื่อ",
};

/**
 * หน้าตั้งค่าแม่แบบใบบันทึกผล PM (ธีม nx) — แบบที่อนุมัติ: docs/mockups/pm-settings-nx-minimal.html
 * บนสุด = 3 ขั้นของการตั้งค่า (setupSteps) · ซ้าย = กระดาษ ลากกล่องวางตำแหน่ง · ขวา = ช่องที่เลือก ปุ่มบันทึก รายการช่องทั้งหมด ไฟล์ต้นฉบับ
 *
 * ตรรกะลากวาง/เลิกทำ/บันทึกเป็นของเดิม (มิเรอร์ KpiFormLayoutEditor) — รอบเข้าธีม nx เปลี่ยนเฉพาะหน้าตา ยกเว้น:
 *  1. รายการช่องแสดงทุกช่อง (วางแล้วกดเพื่อชี้บนกระดาษ · ยังไม่วางกดเพื่อวาง) เดิมแสดงเฉพาะที่ยังไม่วาง
 *  2. แถวที่ซ้ำของ checklist วาดเป็นเงาบนกระดาษ และป้ายบอกจำนวนแถวจริง (เดิมพิมพ์ "×1" เสมอ)
 * ต่างจากตัวแก้ไขของ KPI: ไม่มี dynamic-split column และช่องกลุ่ม "row" ซ้ำตามจำนวน checklist item จริง (เพดาน MAX_ROW_COUNT)
 */
export function PmFormLayoutEditor() {
  const [data, setData] = useState<PmFormTemplateData | null | undefined>(undefined);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [placements, setPlacements] = useState<Record<string, PmFieldPlacementInput>>({});
  const [savedPlacements, setSavedPlacements] = useState<Record<string, PmFieldPlacementInput>>({});
  const [selected, setSelected] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState("");
  const [zoom, setZoom] = useState(1);
  const canvasRef = useRef<HTMLDivElement>(null);
  const { confirm, dialog } = useConfirm();

  const undoStackRef = useRef<Record<string, PmFieldPlacementInput>[]>([]);
  const [canUndo, setCanUndo] = useState(false);
  function pushHistory() {
    undoStackRef.current.push(placements);
    if (undoStackRef.current.length > 50) undoStackRef.current.shift();
    setCanUndo(true);
  }
  function undo() {
    const prev = undoStackRef.current.pop();
    if (prev) setPlacements(prev);
    setCanUndo(undoStackRef.current.length > 0);
  }

  const unsaved = unsavedCount(placements, savedPlacements);
  const dirty = unsaved > 0;

  const load = useCallback(() => {
    setData(undefined);
    setLoadError(null);
    undoStackRef.current = [];
    setCanUndo(false);
    getPmFormTemplateData()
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
    const r = await uploadPmFormTemplate(fd);
    setUploading(false);
    e.target.value = "";
    if (r.ok) {
      if (r.warning) toast.warning(r.warning); else toast.success("อัปโหลดแม่แบบแล้ว");
      load();
    } else toast.error(r.error ?? "อัปโหลดไม่สำเร็จ");
  }

  async function handleDeleteTemplate() {
    const ok = await confirm({ title: "ลบแม่แบบฟอร์มนี้?", description: "ตำแหน่งช่องที่วางไว้ทั้งหมดจะหายไปด้วย และปุ่มพิมพ์ใบบันทึกผลในหน้าลงผลจะใช้ไม่ได้จนกว่าจะอัปโหลดใหม่", confirmLabel: "ลบแม่แบบ", tone: "destructive" });
    if (!ok) return;
    const r = await deletePmFormTemplate();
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
  function updateField(key: string, patch: Partial<PmFieldPlacementInput>) {
    setPlacements((prev) => ({ ...prev, [key]: { ...prev[key], ...patch } }));
  }
  function updateFieldClamped(key: string, field: keyof PmFieldPlacementInput, raw: number) {
    if (!data) return;
    const current = placements[key];
    let v = raw;
    if (field === "x") v = Math.max(0, Math.min(raw, data.pageWidth - current.width));
    else if (field === "y") v = Math.max(0, Math.min(raw, data.pageHeight - current.height));
    else if (field === "width") v = Math.max(10, Math.min(raw, data.pageWidth - current.x));
    else if (field === "height") v = Math.max(6, Math.min(raw, data.pageHeight - current.y));
    else if (field === "fontSize") v = Math.max(4, Math.min(raw, 72));
    else if (field === "rowCount") v = Math.max(1, Math.min(raw, MAX_ROW_COUNT));
    else if (field === "rowHeight") v = Math.max(0, raw);
    updateField(key, { [field]: v } as Partial<PmFieldPlacementInput>);
  }

  async function handleSave() {
    setSaving(true);
    const r = await savePmFieldPlacements(Object.values(placements));
    setSaving(false);
    if (r.ok) { toast.success("บันทึกตำแหน่งช่องแล้ว"); setSavedPlacements(placements); } else toast.error(r.error ?? "บันทึกไม่สำเร็จ");
  }

  const registry = data?.fieldRegistry ?? [];
  const placedCount = Object.keys(placements).length;
  const steps = setupSteps({
    hasTemplate: !!data,
    pageLabel: data ? pageSizeLabel(data.pageWidth, data.pageHeight) : undefined,
    placed: placedCount, total: registry.length || PM_FORM_FIELDS.length, saved: Object.keys(savedPlacements).length, dirty,
  });

  const title = (
    <div className="nxrp-title">
      <div>
        <h1>แม่แบบใบบันทึกผล PM</h1>
        <p>พิมพ์ผลการตรวจทับลงบนฟอร์ม PDF ต้นฉบับ · ใบเดียวใช้ได้ทุกประเภทงาน PM</p>
      </div>
      <div className="nxpf-acts"><Link className="nxr-btn" href="/pm"><ChevronLeft aria-hidden="true" />แผน PM</Link></div>
    </div>
  );
  const uploadButton = (label: string, primary?: boolean) => (
    <label className={cn("nxr-btn nxpf-up", primary && "pri")} aria-disabled={uploading}>
      {uploading ? <Loader2 className="nxpf-spin" aria-hidden="true" /> : <Upload aria-hidden="true" />}
      {label}
      <input type="file" accept="application/pdf" className="sr-only" disabled={uploading} onChange={handleUpload} />
    </label>
  );

  if (loadError) {
    return (
      <div className="nxr nxrp nxpm nxpf">
        <div className="nxr-wrap">
          {title}
          <section className="nx-card nx-still nxpf-drop" role="alert">
            <h3>โหลดข้อมูลแม่แบบไม่สำเร็จ</h3>
            <p>{loadError}</p>
            <button type="button" className="nxr-btn" onClick={load}>ลองใหม่</button>
          </section>
        </div>
      </div>
    );
  }

  if (data === undefined) {
    return (
      <div className="nxr nxrp nxpm nxpf" aria-busy="true">
        <div className="nxr-wrap">
          {title}
          <span className="nx-sk h-[76px]" aria-hidden="true" />
          <span className="nx-sk h-[420px]" aria-hidden="true" />
          <span className="sr-only" role="status">กำลังโหลดแม่แบบ…</span>
        </div>
      </div>
    );
  }

  const stepStrip = (
    <section className="nxpm-panel nx-still nxpf-steps" aria-label="ขั้นของการตั้งค่า">
      {steps.map((s, i) => (
        <div key={s.key} className={cn("nxpf-step", s.state)}>
          <i aria-hidden="true">{s.state === "done" ? <Check /> : i + 1}</i>
          <b>{s.title}<span className="sr-only"> — {s.state === "done" ? "เสร็จแล้ว" : s.state === "now" ? "ขั้นที่ต้องทำตอนนี้" : "ยังทำไม่ได้"}</span></b>
          <span>{s.detail}</span>
        </div>
      ))}
    </section>
  );

  if (data === null) {
    return (
      <div className="nxr nxrp nxpm nxpf">
        <div className="nxr-wrap">
          {title}
          {stepStrip}
          <div className="nxpf-empty">
            <section className="nx-card nx-still nxpf-drop">
              <h3>ยังไม่มีแม่แบบของใบบันทึกผล PM</h3>
              <p>อัปโหลดไฟล์ PDF ฟอร์มเปล่าที่ QMR อนุมัติแล้ว ระบบจะพิมพ์ค่าทับลงบนไฟล์นี้ตรง ๆ ไม่วาดฟอร์มขึ้นใหม่ เอกสารที่ออกจากระบบจึงหน้าตาเหมือนฟอร์มที่ใช้อยู่ทุกจุด</p>
              <ul>
                <li>ใบเดียวใช้ได้กับงาน PM ทุกประเภท</li>
                <li>ไฟล์ PDF ไม่เกิน 20 MB</li>
                <li>ถ้าไฟล์มีหลายหน้า วางช่องได้เฉพาะหน้าแรก</li>
              </ul>
              {uploadButton("เลือกไฟล์ PDF", true)}
            </section>
            {/* ยังไม่มีแม่แบบ: บอกก่อนว่าระบบเติมอะไรให้ได้ ผู้ใช้จะได้รู้ว่าฟอร์มควรมีช่องอะไร */}
            <section className="nx-card nx-still">
              <div className="nxpf-fh"><h2>ช่องข้อมูลที่ระบบเติมให้</h2><span>{PM_FORM_FIELDS.length} ช่อง</span></div>
              {GROUPS.map((group) => {
                const items = PM_FORM_FIELDS.filter((f) => f.group === group);
                return (
                  <div key={group}>
                    <p className="nxpf-gl">{GROUP_LABEL[group]} · {items.length} ช่อง</p>
                    <ul className="nxpf-reg">{items.map((f) => <li key={f.key}>{f.label}</li>)}</ul>
                  </div>
                );
              })}
            </section>
          </div>
        </div>
        {dialog}
      </div>
    );
  }

  const canvasWidthPx = CANVAS_WIDTH_PX * zoom;
  const scale = canvasWidthPx / data.pageWidth;
  const canvasHeightPx = data.pageHeight * scale;
  const placed = registry.filter((f) => placements[f.key]);
  const selectedDef = selected ? registry.find((f) => f.key === selected) : undefined;
  const sel = selected ? placements[selected] : undefined;
  const term = search.trim().toLowerCase();

  return (
    <div className="nxr nxrp nxpm nxpf">
      <div className="nxr-wrap">
        {title}
        {stepStrip}

        <div
          className="nxpf-cols"
          onKeyDownCapture={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") { e.preventDefault(); undo(); }
          }}
        >
          <section className="nxpm-panel nx-still nxpf-sheet" aria-label="กระดาษของแม่แบบ">
            <div className="nxpf-bar">
              <div className="nxpf-zoom">
                <button type="button" className="nxpf-ic" onClick={() => setZoom((z) => Math.max(ZOOM_MIN, +(z - ZOOM_STEP).toFixed(2)))} disabled={zoom <= ZOOM_MIN} aria-label="ซูมออก"><ZoomOut aria-hidden="true" /></button>
                <button type="button" className="nxpf-ic" onClick={() => setZoom(1)} aria-label={`ซูม ${Math.round(zoom * 100)}% กดเพื่อรีเซ็ตเป็น 100%`}>{Math.round(zoom * 100)}%</button>
                <button type="button" className="nxpf-ic" onClick={() => setZoom((z) => Math.min(ZOOM_MAX, +(z + ZOOM_STEP).toFixed(2)))} disabled={zoom >= ZOOM_MAX} aria-label="ซูมเข้า"><ZoomIn aria-hidden="true" /></button>
              </div>
              <span className="nxpf-dirty" role="status">
                <i className="nxpf-dot" style={{ "--c": `var(${dirty ? "--nx-warn" : "--nx-ok"})` } as React.CSSProperties} />
                {dirty ? "มีการแก้ไขที่ยังไม่ได้บันทึก" : "บันทึกแล้วทั้งหมด"}
              </span>
            </div>
            <div className="nxpf-scroll">
              <div ref={canvasRef} className="nxpf-page" style={{ width: canvasWidthPx, height: canvasHeightPx }}>
                {data.pdfUrl && <PdfPageImage pdfUrl={data.pdfUrl} widthPx={canvasWidthPx} heightPx={canvasHeightPx} />}
                {placed.map((f) => {
                  const p = placements[f.key];
                  return (
                    <FieldBox
                      key={f.key}
                      label={f.label}
                      selected={selected === f.key}
                      rowCount={p.rowCount}
                      ghostOffsetsPx={ghostRowOffsets(p.rowCount, p.rowHeight).map((o) => o * scale)}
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
              </div>
            </div>
            <p className="nxpf-hint">ลากกล่องเพื่อย้าย ลากมุมล่างขวาเพื่อปรับขนาด · โฟกัสกล่องแล้วกดลูกศรเพื่อย้ายทีละจุด Shift + ลูกศรเพื่อปรับขนาด · พิกัดเป็นหน่วย pt ของไฟล์ PDF จริง</p>
          </section>

          <aside className="nxpf-rail">
            {selected && sel && selectedDef && (
              <section className="nx-card nx-still nxpf-insp" aria-label="ช่องที่เลือก">
                <header>
                  <div><h2>ช่องที่เลือก</h2><b>{selectedDef.label}</b></div>
                  <button type="button" className="nxpf-ic" onClick={() => setSelected(null)} aria-label="เลิกเลือกช่องนี้"><X aria-hidden="true" /></button>
                </header>
                <div className="nxpf-grid">
                  <label>X (pt)<NumInput value={sel.x} onFocus={pushHistory} onChange={(v) => updateFieldClamped(selected, "x", v)} /></label>
                  <label>Y (pt)<NumInput value={sel.y} onFocus={pushHistory} onChange={(v) => updateFieldClamped(selected, "y", v)} /></label>
                  <label>กว้าง (pt)<NumInput value={sel.width} onFocus={pushHistory} onChange={(v) => updateFieldClamped(selected, "width", v)} /></label>
                  <label>สูง (pt)<NumInput value={sel.height} onFocus={pushHistory} onChange={(v) => updateFieldClamped(selected, "height", v)} /></label>
                  <label>ขนาดตัวอักษร<NumInput value={sel.fontSize} onFocus={pushHistory} onChange={(v) => updateFieldClamped(selected, "fontSize", v)} /></label>
                  <label>
                    จัดแนว
                    <Select aria-label="จัดแนว" className="nxpf-in" value={sel.align} onChange={(e) => { pushHistory(); updateField(selected, { align: e.target.value as PmFieldPlacementInput["align"] }); }}>
                      <option value="left">ซ้าย</option>
                      <option value="center">กลาง</option>
                      <option value="right">ขวา</option>
                    </Select>
                  </label>
                </div>
                {/* เฉพาะช่องกลุ่ม "row" (checklist) เท่านั้นที่ซ้ำได้ — วางแค่ตำแหน่งรายการที่ 1 แล้วตั้งจำนวนแถว+ระยะห่างตรงนี้
                    ระบบคำนวณตำแหน่งรายการถัดไปเองตอนพิมพ์ (pm-form-render.ts) รายการที่เกินจำนวนแถวจะไม่ถูกพิมพ์ */}
                {selectedDef.group === "row" && (
                  <div className="nxpf-rep">
                    <div className="nxpf-grid">
                      <label>จำนวนแถว<NumInput value={sel.rowCount} onFocus={pushHistory} onChange={(v) => updateFieldClamped(selected, "rowCount", v)} /></label>
                      <label>ระยะห่างแถว (pt)<NumInput value={sel.rowHeight} onFocus={pushHistory} onChange={(v) => updateFieldClamped(selected, "rowHeight", v)} /></label>
                    </div>
                    <p>วางเฉพาะรายการที่ 1 ระบบพิมพ์รายการถัดไปลงมาตามระยะห่างนี้ · ตอนนี้ครอบ <b>{sel.rowCount} แถว</b> รายการที่เกินจำนวนนี้จะไม่ถูกพิมพ์ (ตั้งได้สูงสุด {MAX_ROW_COUNT})</p>
                  </div>
                )}
                <button type="button" className="nxr-btn dng" onClick={() => removeField(selected)}><Trash2 aria-hidden="true" />เอาช่องนี้ออกจากกระดาษ</button>
              </section>
            )}

            <section className="nx-card nx-still nxpf-save">
              <p>วางแล้ว <b>{placedCount} จาก {registry.length} ช่อง</b>{dirty ? <> · ยังไม่ได้บันทึก <b>{unsaved} ช่อง</b></> : " · บันทึกแล้วทั้งหมด"}</p>
              <button type="button" className="nxr-btn pri" onClick={handleSave} disabled={saving}>
                {saving ? <Loader2 className="nxpf-spin" aria-hidden="true" /> : <Save aria-hidden="true" />}บันทึกตำแหน่ง
              </button>
              <button type="button" className="nxr-btn" onClick={undo} disabled={!canUndo} title="เลิกทำ (Ctrl/Cmd+Z)"><Undo2 aria-hidden="true" />เลิกทำ</button>
            </section>

            <section className="nx-card nx-still">
              <div className="nxpf-fh"><h2>ช่องข้อมูลที่ระบบเติมให้</h2><span>วางแล้ว {placedCount} จาก {registry.length}</span></div>
              <label className="nxr-search nxpf-find">
                <Search aria-hidden="true" />
                <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="ค้นหาช่อง" aria-label="ค้นหาช่องข้อมูล" spellCheck={false} autoComplete="off" />
              </label>
              {GROUPS.map((group) => {
                const items = registry.filter((f) => f.group === group && (!term || f.label.toLowerCase().includes(term)));
                if (items.length === 0) return null;
                return (
                  <div key={group}>
                    <p className="nxpf-gl">{GROUP_LABEL[group]}</p>
                    {items.map((f) => {
                      const on = !!placements[f.key];
                      return (
                        <button
                          key={f.key} type="button" className={cn("nxpf-f", !on && "todo")} aria-pressed={selected === f.key}
                          aria-label={on ? `${f.label} วางแล้ว กดเพื่อเลือกบนกระดาษ` : `วางช่อง ${f.label} ลงบนกระดาษ`}
                          onClick={() => (on ? setSelected(f.key) : addField(f.key))}
                        >
                          <b>{f.label}</b>
                          <span>{on ? <><i className="nxpf-dot" style={{ "--c": "var(--nx-ok)" } as React.CSSProperties} />วางแล้ว</> : <><Plus aria-hidden="true" />วาง</>}</span>
                        </button>
                      );
                    })}
                  </div>
                );
              })}
              {term && !registry.some((f) => f.label.toLowerCase().includes(term)) && <p className="nxpf-gl">ไม่พบช่องที่ตรงกับคำค้น</p>}
            </section>

            <section className="nx-card nx-still nxpf-file">
              <h2>ไฟล์ต้นฉบับ</h2>
              <div className="nxpf-set"><span>เปลี่ยนไฟล์ PDF<small>ตำแหน่งช่องที่วางไว้ยังอยู่</small></span>{uploadButton("อัปโหลดใหม่")}</div>
              <div className="nxpf-set"><span>ลบแม่แบบ<small>ตำแหน่งช่องทั้งหมดหายไปด้วย ปุ่มพิมพ์จะใช้ไม่ได้</small></span><button type="button" className="nxr-btn dng" onClick={handleDeleteTemplate}><Trash2 aria-hidden="true" />ลบ</button></div>
            </section>
          </aside>
        </div>
      </div>
      {dialog}
    </div>
  );
}

function NumInput({ value, onChange, onFocus }: { value: number; onChange: (v: number) => void; onFocus?: () => void }) {
  return (
    <input
      type="number"
      value={Math.round(value * 10) / 10}
      onFocus={onFocus}
      onChange={(e) => onChange(Number(e.target.value) || 0)}
      className="nxpf-in"
    />
  );
}

/** เรนเดอร์หน้าแรกของ PDF เป็นรูปพื้นหลังด้วย pdfjs-dist — เหมือน access-form-layout-editor.tsx/
 *  kpi-form-layout-editor.tsx ทุกประการ (workerSrc แบบ static path เดียวกัน กัน Turbopack resolve พัง) */
function PdfPageImage({ pdfUrl, widthPx, heightPx }: { pdfUrl: string; widthPx: number; heightPx: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    setError(null);
    (async () => {
      try {
        const pdfjsLib = await import("pdfjs-dist");
        pdfjsLib.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
        const doc = await pdfjsLib.getDocument({ url: pdfUrl }).promise;
        const page = await doc.getPage(1);
        if (cancelled) return;
        const viewport = page.getViewport({ scale: widthPx / page.getViewport({ scale: 1 }).width });
        const canvas = canvasRef.current;
        if (!canvas) return;
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        await page.render({ canvas, canvasContext: ctx, viewport }).promise;
      } catch (e) {
        if (!cancelled) setError((e as Error).message || "แสดงตัวอย่าง PDF ไม่สำเร็จ");
      }
    })();
    return () => { cancelled = true; };
  }, [pdfUrl, widthPx]);
  if (error) {
    return (
      <div className="nxpf-pdferr" role="alert">
        <b>แสดงตัวอย่าง PDF ไม่สำเร็จ</b>
        <span>{error}</span>
      </div>
    );
  }
  return <canvas ref={canvasRef} className="absolute left-0 top-0" style={{ width: widthPx, height: heightPx }} />;
}

const KEY_STEP_PX = 1;

function FieldBox({
  label, selected, rowCount, ghostOffsetsPx, xPx, yPx, widthPx, heightPx, xPt, yPt, fontSizePx, align, onSelect, onDragStart, onMove, onResize, canvasWidthPx, canvasHeightPx,
}: {
  label: string; selected: boolean; rowCount: number; ghostOffsetsPx: number[]; xPx: number; yPx: number; widthPx: number; heightPx: number; xPt: number; yPt: number;
  fontSizePx: number; align: "left" | "center" | "right";
  onSelect: () => void; onDragStart: () => void; onMove: (dx: number, dy: number) => void; onResize: (dw: number, dh: number) => void;
  canvasWidthPx: number; canvasHeightPx: number;
}) {
  const dragRef = useRef<{ mode: "move" | "resize"; startX: number; startY: number } | null>(null);
  const [liveAnnouncement, setLiveAnnouncement] = useState("");

  function onPointerDownBox(e: React.PointerEvent) {
    e.stopPropagation();
    onSelect();
    onDragStart();
    dragRef.current = { mode: "move", startX: e.clientX, startY: e.clientY };
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  }
  function onPointerDownHandle(e: React.PointerEvent) {
    e.stopPropagation();
    onSelect();
    onDragStart();
    dragRef.current = { mode: "resize", startX: e.clientX, startY: e.clientY };
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  }
  function onPointerMove(e: React.PointerEvent) {
    if (!dragRef.current) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    dragRef.current.startX = e.clientX;
    dragRef.current.startY = e.clientY;
    if (dragRef.current.mode === "move") {
      const clampedDx = Math.max(-xPx, Math.min(dx, canvasWidthPx - xPx - widthPx));
      const clampedDy = Math.max(-yPx, Math.min(dy, canvasHeightPx - yPx - heightPx));
      onMove(clampedDx, clampedDy);
    } else {
      onResize(dx, dy);
    }
  }
  function onPointerUp() { dragRef.current = null; }

  function onKeyDown(e: React.KeyboardEvent) {
    const deltas: Record<string, [number, number]> = {
      ArrowUp: [0, -KEY_STEP_PX], ArrowDown: [0, KEY_STEP_PX], ArrowLeft: [-KEY_STEP_PX, 0], ArrowRight: [KEY_STEP_PX, 0],
    };
    const d = deltas[e.key];
    if (!d) return;
    e.preventDefault();
    onDragStart();
    if (e.shiftKey) {
      onResize(d[0], d[1]);
      setLiveAnnouncement(`${label}: ปรับขนาดแล้ว`);
    } else {
      onMove(Math.max(-xPx, Math.min(d[0], canvasWidthPx - xPx - widthPx)), Math.max(-yPx, Math.min(d[1], canvasHeightPx - yPx - heightPx)));
      setLiveAnnouncement(`${label}: ตำแหน่ง x ${Math.round(xPt)}, y ${Math.round(yPt)} pt`);
    }
  }

  const repeating = rowCount > 1;

  return (
    <>
      {/* แถวที่ซ้ำของ checklist — เงาเส้นประ ให้เห็นว่าจะลงตรงเส้นของฟอร์มไหม (ตำแหน่งจาก ghostRowOffsets) */}
      {ghostOffsetsPx.map((o, i) => (
        <i key={i} aria-hidden="true" className={cn("nxpf-ghost", selected && "on")} style={{ left: xPx, top: yPx + o, width: widthPx, height: heightPx }} />
      ))}
      <div
        role="button"
        tabIndex={0}
        aria-pressed={selected}
        aria-label={`ช่อง ${label} — ตำแหน่งปัจจุบัน x ${Math.round(xPt)} y ${Math.round(yPt)} pt${repeating ? ` ซ้ำ ${rowCount} แถว` : ""} — ลูกศรย้าย, Shift+ลูกศรปรับขนาด`}
        onPointerDown={onPointerDownBox}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onFocus={onSelect}
        onKeyDown={onKeyDown}
        style={{ left: xPx, top: yPx, width: widthPx, height: heightPx, touchAction: "none" }}
        className="nxpf-box"
      >
        {selected && <em aria-hidden="true">{label}{repeating && ` × ${rowCount} แถว`}</em>}
        <u aria-hidden="true" style={{ fontSize: fontSizePx, lineHeight: `${fontSizePx}px`, textAlign: align }}>{label}</u>
        <div
          onPointerDown={onPointerDownHandle}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          aria-hidden="true"
          title="ลากเพื่อปรับขนาด"
          style={{ touchAction: "none" }}
          className="nxpf-grip"
        >
          <s />
        </div>
        <span role="status" aria-live="polite" className="sr-only">{liveAnnouncement}</span>
      </div>
    </>
  );
}
