"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { toast } from "sonner";
import { Upload, Trash2, Plus, Save, X, Loader2, Undo2, ZoomIn, ZoomOut, ArrowUp, ArrowDown, ArrowLeft, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import {
  getKpiFormTemplateData, uploadKpiFormTemplate, deleteKpiFormTemplate, saveKpiFieldPlacements,
  type KpiFormTemplateData, type KpiFieldPlacementInput,
} from "@/lib/actions/kpi-form-templates";
import { useConfirm } from "@/components/ui/use-confirm";

const CANVAS_WIDTH_PX = 700;
const ZOOM_MIN = 0.5;
const ZOOM_MAX = 3;
const ZOOM_STEP = 0.25;

const GROUP_LABEL: Record<string, string> = {
  header: "หัวใบ", row: "แถวข้อมูลรายเดือน (มกราคม)", total: "แถวรวม/เฉลี่ย", signature: "บล็อกลงชื่อ",
};

/**
 * ตัวแก้ไขตำแหน่งช่องข้อมูลบนแม่แบบ FM-MR-16-1 — ลากวางกล่องข้อความทับรูปหน้ากระดาษจริง เหมือนตัวแก้ไข
 * ของฟอร์ม FM-IT-01/09/10 (access-form-layout-editor.tsx) ทุกประการ แต่มี 2 อย่างที่ต่างออกไป:
 *
 *  1. ใบเดียวใช้ได้ทุก KPI — ไม่มีแท็บสลับฟอร์มเหมือนฝั่งนั้น (FM-IT มี 3 ฟอร์มคนละหน้าตา)
 *  2. ช่องที่เป็นกลุ่ม "row" ซ้ำ 12 ครั้งตามเดือน — วางแค่ตำแหน่งแถวมกราคม (rowCount=1 = แค่แถวเดียว
 *     ยังไม่ซ้ำ) แล้วตั้ง rowCount=12 + rowHeight (ระยะห่างแต่ละแถว หน่วย pt) ในแผงคุณสมบัติ ระบบจะ
 *     คำนวณตำแหน่งเดือนถัดๆ ไปเองตอนพิมพ์จริง (ดู kpi-form-render.ts) — ไม่ต้องลากวางทีละ 12 กล่อง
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
  const canvasRef = useRef<HTMLDivElement>(null);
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
    if (prev) setPlacements(prev);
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
    const ok = await confirm({ title: "ลบแม่แบบฟอร์มนี้?", description: "ตำแหน่งช่องที่วางไว้ทั้งหมดจะหายไปด้วย", tone: "destructive" });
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

  // ขยับด้วยปุ่ม — ทางเลือกของคนที่ใช้มือถือ/จอสัมผัส: กล่องบนผังเป็นขนาดจริงของช่องบนกระดาษ (สูงแค่ ~10–20px
  // ที่ซูม 100%) ใช้นิ้วลากให้แม่นไม่ได้ และขยายกล่องไม่ได้เพราะจะทับช่องข้าง ๆ จนผังผิดจากของจริง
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

  if (loadError) {
    return (
      <div className="space-y-3 rounded-xl border border-dashed border-destructive/40 p-6 text-center">
        <p className="text-sm font-medium text-destructive">โหลดข้อมูลไม่สำเร็จ</p>
        <p className="text-xs text-muted-foreground">{loadError}</p>
        <Button size="sm" variant="outline" onClick={load}>ลองใหม่</Button>
      </div>
    );
  }

  if (data === undefined) return <p className="text-sm text-muted-foreground">กำลังโหลด…</p>;

  if (data === null) {
    return (
      <div className="space-y-3 rounded-xl border border-dashed border-border p-6 text-center">
        <p className="text-sm text-foreground">ยังไม่มีแม่แบบ PDF สำหรับ FM-MR-16-1</p>
        <p className="text-xs text-muted-foreground">อัปโหลดไฟล์ PDF ต้นฉบับว่างที่ QMR อนุมัติแล้ว — ระบบจะพิมพ์โดยวางค่าทับไฟล์นี้ตรง ๆ แทนการวาดฟอร์มขึ้นใหม่</p>
        <label className="mx-auto inline-flex w-fit cursor-pointer items-center gap-2 rounded-xl border border-input bg-card/60 px-4 py-2 text-sm font-medium text-foreground hover:bg-muted/30 aria-disabled:pointer-events-none aria-disabled:opacity-50" aria-disabled={uploading}>
          {uploading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Upload className="h-4 w-4" aria-hidden />}
          เลือกไฟล์ PDF
          <input type="file" accept="application/pdf" className="hidden" disabled={uploading} onChange={handleUpload} />
        </label>
      </div>
    );
  }

  const canvasWidthPx = CANVAS_WIDTH_PX * zoom;
  const scale = canvasWidthPx / data.pageWidth;
  const canvasHeightPx = data.pageHeight * scale;
  const unplaced = data.fieldRegistry.filter((f) => !placements[f.key]);
  const placed = data.fieldRegistry.filter((f) => placements[f.key]);
  const selectedGroup = selected ? data.fieldRegistry.find((f) => f.key === selected)?.group : null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          ลากกล่องเพื่อย้าย · ลากมุมล่างขวาเพื่อปรับขนาด (หรือโฟกัสกล่องแล้วใช้ลูกศร · Shift+ลูกศรปรับขนาด) · พิกัดหน่วย pt ของ PDF จริง
          {dirty && <span className="ml-2 font-medium text-warm">· มีการแก้ไขที่ยังไม่ได้บันทึก</span>}
        </p>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 sm:gap-2">
          <label className="tap-target inline-flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground aria-disabled:pointer-events-none aria-disabled:opacity-50" aria-disabled={uploading}>
            {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Upload className="h-3.5 w-3.5" aria-hidden />} อัปโหลดใหม่
            <input type="file" accept="application/pdf" className="hidden" disabled={uploading} onChange={handleUpload} />
          </label>
          <button type="button" onClick={handleDeleteTemplate} className="tap-target text-xs text-muted-foreground hover:text-destructive">ลบแม่แบบ</button>
          <Button size="sm" variant="outline" onClick={undo} disabled={!canUndo} title="เลิกทำ (Ctrl/Cmd+Z)"><Undo2 className="h-3.5 w-3.5" /> เลิกทำ</Button>
          <Button size="sm" onClick={handleSave} loading={saving}><Save className="h-3.5 w-3.5" /> บันทึกตำแหน่ง</Button>
        </div>
      </div>

      <div className="flex items-center gap-1.5">
        <Button size="icon" variant="outline" onClick={() => setZoom((z) => Math.max(ZOOM_MIN, +(z - ZOOM_STEP).toFixed(2)))} disabled={zoom <= ZOOM_MIN} aria-label="ซูมออก">
          <ZoomOut className="h-3.5 w-3.5" />
        </Button>
        <button type="button" onClick={() => setZoom(1)} className="w-14 rounded-lg border border-border px-2 py-1 text-center text-xs text-muted-foreground hover:text-foreground max-sm:h-11" title="รีเซ็ตเป็น 100%">
          {Math.round(zoom * 100)}%
        </button>
        <Button size="icon" variant="outline" onClick={() => setZoom((z) => Math.min(ZOOM_MAX, +(z + ZOOM_STEP).toFixed(2)))} disabled={zoom >= ZOOM_MAX} aria-label="ซูมเข้า">
          <ZoomIn className="h-3.5 w-3.5" />
        </Button>
      </div>

      <div
        className="flex flex-wrap gap-4"
        onKeyDownCapture={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") { e.preventDefault(); undo(); }
        }}
      >
        <div className="max-h-[75dvh] max-w-full overflow-auto rounded-lg border border-border">
          <div ref={canvasRef} className="relative shrink-0 bg-card shadow-sm" style={{ width: canvasWidthPx, height: canvasHeightPx }}>
            {data.pdfUrl && <PdfPageImage pdfUrl={data.pdfUrl} widthPx={canvasWidthPx} heightPx={canvasHeightPx} />}
            {placed.map((f) => {
              const p = placements[f.key];
              return (
                <FieldBox
                  key={f.key}
                  label={f.label}
                  selected={selected === f.key}
                  repeating={p.rowCount > 1}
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

        <div className="min-w-[220px] flex-1 space-y-3">
          {/* เลือกช่องที่วางแล้วจากรายการ — แทนการจิ้มกล่องเล็ก ๆ บนผัง (บนมือถือแทบกดไม่โดน) */}
          {placed.length > 0 && (
            <label className="block space-y-1">
              <span className="text-xs font-medium text-muted-foreground">ช่องที่วางแล้ว ({placed.length})</span>
              <Select value={selected ?? ""} onChange={(e) => setSelected(e.target.value || null)}>
                <option value="">— เลือกช่องเพื่อแก้ไข —</option>
                {placed.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
              </Select>
            </label>
          )}

          {selected && placements[selected] && (
            <div className="space-y-3 rounded-xl border border-primary/30 bg-primary/[0.04] p-3">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-foreground">{data.fieldRegistry.find((f) => f.key === selected)?.label}</p>
                <button type="button" onClick={() => setSelected(null)} aria-label="ปิด" className="tap-target text-muted-foreground hover:text-foreground"><X className="h-3.5 w-3.5" /></button>
              </div>

              <div className="space-y-1">
                <p className="text-2xs font-medium uppercase tracking-wide text-muted-foreground">ตำแหน่ง</p>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <label className="space-y-1"><span className="text-muted-foreground">X (pt)</span><NumInput value={placements[selected].x} onFocus={pushHistory} onChange={(v) => updateFieldClamped(selected, "x", v)} /></label>
                  <label className="space-y-1"><span className="text-muted-foreground">Y (pt)</span><NumInput value={placements[selected].y} onFocus={pushHistory} onChange={(v) => updateFieldClamped(selected, "y", v)} /></label>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <span className="mr-1 text-2xs text-muted-foreground">ขยับทีละ 1pt</span>
                  {([
                    { icon: ArrowLeft, label: "ขยับซ้าย", dx: -1, dy: 0 },
                    { icon: ArrowUp, label: "ขยับขึ้น", dx: 0, dy: -1 },
                    { icon: ArrowDown, label: "ขยับลง", dx: 0, dy: 1 },
                    { icon: ArrowRight, label: "ขยับขวา", dx: 1, dy: 0 },
                  ] as const).map(({ icon: Icon, label, dx, dy }) => (
                    <Button key={label} type="button" size="icon" variant="outline" aria-label={label} title={label}
                      className="shrink-0 max-sm:size-11" onClick={() => nudge(selected, dx, dy)}>
                      <Icon className="h-3.5 w-3.5" />
                    </Button>
                  ))}
                </div>
              </div>

              <div className="space-y-1">
                <p className="text-2xs font-medium uppercase tracking-wide text-muted-foreground">ขนาด</p>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <label className="space-y-1"><span className="text-muted-foreground">กว้าง (pt)</span><NumInput value={placements[selected].width} onFocus={pushHistory} onChange={(v) => updateFieldClamped(selected, "width", v)} /></label>
                  <label className="space-y-1"><span className="text-muted-foreground">สูง (pt)</span><NumInput value={placements[selected].height} onFocus={pushHistory} onChange={(v) => updateFieldClamped(selected, "height", v)} /></label>
                </div>
              </div>

              <div className="space-y-1">
                <p className="text-2xs font-medium uppercase tracking-wide text-muted-foreground">ตัวอักษร</p>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <label className="space-y-1"><span className="text-muted-foreground">ขนาด</span><NumInput value={placements[selected].fontSize} onFocus={pushHistory} onChange={(v) => updateFieldClamped(selected, "fontSize", v)} /></label>
                  <label className="space-y-1">
                    <span className="text-muted-foreground">จัดแนว</span>
                    <Select value={placements[selected].align} onChange={(e) => { pushHistory(); updateField(selected, { align: e.target.value as KpiFieldPlacementInput["align"] }); }}>
                      <option value="left">ซ้าย</option>
                      <option value="center">กลาง</option>
                      <option value="right">ขวา</option>
                    </Select>
                  </label>
                </div>
              </div>

              {/* เฉพาะช่องกลุ่ม "row" เท่านั้นที่ซ้ำได้ — วางแค่ตำแหน่งแถวมกราคมแล้วตั้งจำนวนแถว+ระยะห่างตรงนี้
                  ระบบคำนวณตำแหน่งเดือนถัดไปเองตอนพิมพ์ (kpi-form-render.ts) ไม่ต้องลากวางทีละ 12 กล่อง */}
              {selectedGroup === "row" && (
                <div className="space-y-1 rounded-lg border border-primary/20 bg-primary/[0.03] p-2">
                  <p className="text-2xs font-medium uppercase tracking-wide text-muted-foreground">แถวซ้ำ (12 เดือน)</p>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <label className="space-y-1"><span className="text-muted-foreground">จำนวนแถว</span><NumInput value={placements[selected].rowCount} onFocus={pushHistory} onChange={(v) => updateFieldClamped(selected, "rowCount", v)} /></label>
                    <label className="space-y-1"><span className="text-muted-foreground">ระยะห่างแถว (pt)</span><NumInput value={placements[selected].rowHeight} onFocus={pushHistory} onChange={(v) => updateFieldClamped(selected, "rowHeight", v)} /></label>
                  </div>
                  <p className="text-2xs text-muted-foreground">1 = แถวเดียว (ยังไม่ซ้ำ) · 12 = ซ้ำครบทุกเดือน</p>
                </div>
              )}

              <button type="button" onClick={() => removeField(selected)} className="tap-target flex items-center gap-1 text-xs text-destructive hover:underline"><Trash2 className="h-3 w-3" /> เอาช่องนี้ออกจากฟอร์ม</button>
            </div>
          )}

          {data.fieldRegistry.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-muted-foreground">ช่องที่ยังไม่ได้วาง ({unplaced.length})</p>
              {data.fieldRegistry.length > 6 && (
                <input
                  value={search} onChange={(e) => setSearch(e.target.value)}
                  placeholder="ค้นหาช่อง…" spellCheck={false} autoComplete="off"
                  className="w-full rounded-lg border border-input bg-background/60 px-2.5 py-1.5 text-xs max-sm:h-11"
                />
              )}
              {unplaced.length === 0 ? (
                <p className="text-2xs text-muted-foreground">วางครบทุกช่องแล้ว</p>
              ) : (
                ["header", "row", "total", "signature"].map((group) => (
                  <UnplacedGroup
                    key={group}
                    group={group}
                    items={unplaced.filter((f) => f.group === group && f.label.toLowerCase().includes(search.trim().toLowerCase()))}
                    onAdd={addField}
                  />
                ))
              )}
            </div>
          )}
        </div>
      </div>
      {dialog}
    </div>
  );
}

/** กลุ่มช่องที่ยังไม่ได้วาง แยกตาม group (header/row/total/signature) — คืน null ถ้ากลุ่มนั้นว่าง */
function UnplacedGroup({ group, items, onAdd }: { group: string; items: { key: string; label: string }[]; onAdd: (key: string) => void }) {
  if (items.length === 0) return null;
  return (
    <div className="space-y-1">
      <p className="text-2xs text-muted-foreground">{GROUP_LABEL[group]}</p>
      <div className="flex flex-wrap gap-1.5">
        {items.map((f) => (
          <button key={f.key} type="button" onClick={() => onAdd(f.key)} className="inline-flex items-center gap-1 rounded-full border border-dashed border-border px-2.5 py-1 text-xs text-muted-foreground hover:border-primary/40 hover:text-foreground max-sm:min-h-11 max-sm:px-3.5">
            <Plus className="h-3 w-3" /> {f.label}
          </button>
        ))}
      </div>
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
      className="w-full rounded-lg border border-input bg-background/60 px-2 py-1 text-xs max-sm:h-11"
    />
  );
}

/** เรนเดอร์หน้าแรกของ PDF เป็นรูปพื้นหลังด้วย pdfjs-dist — เหมือน access-form-layout-editor.tsx ทุกประการ
 *  (workerSrc แบบ static path เดียวกัน กัน Turbopack resolve พัง ดูคอมเมนต์เต็มในไฟล์ต้นแบบ) */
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
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-muted/20 p-4 text-center">
        <p className="text-xs font-medium text-destructive">แสดงตัวอย่าง PDF ไม่สำเร็จ</p>
        <p className="text-2xs text-muted-foreground">{error}</p>
      </div>
    );
  }
  return <canvas ref={canvasRef} className="absolute left-0 top-0" style={{ width: widthPx, height: heightPx }} />;
}

const KEY_STEP_PX = 1;

function FieldBox({
  label, selected, repeating, xPx, yPx, widthPx, heightPx, xPt, yPt, fontSizePx, align, onSelect, onDragStart, onMove, onResize, canvasWidthPx, canvasHeightPx,
}: {
  label: string; selected: boolean; repeating: boolean; xPx: number; yPx: number; widthPx: number; heightPx: number; xPt: number; yPt: number;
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

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`ช่อง ${label} — ตำแหน่งปัจจุบัน x ${Math.round(xPt)} y ${Math.round(yPt)} pt — ลูกศรย้าย, Shift+ลูกศรปรับขนาด`}
      onPointerDown={onPointerDownBox}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onFocus={onSelect}
      onKeyDown={onKeyDown}
      style={{ left: xPx, top: yPx, width: widthPx, height: heightPx, touchAction: "none" }}
      className={`absolute cursor-move select-none overflow-hidden rounded-sm border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 ${selected ? "border-primary bg-primary/15 text-primary" : repeating ? "border-violet/50 bg-violet/[0.08] text-violet/80 hover:bg-violet/15" : "border-primary/50 bg-primary/[0.08] text-primary/80 hover:bg-primary/15"}`}
    >
      <span className="absolute -top-4 left-0 max-w-full truncate rounded-sm bg-card px-1 text-2xs leading-tight text-muted-foreground">
        {label}{repeating && " ×12"}
      </span>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 truncate px-0.5 text-foreground/70"
        style={{ fontSize: fontSizePx, lineHeight: `${fontSizePx}px`, textAlign: align }}
      >
        {label}
      </div>
      <div
        onPointerDown={onPointerDownHandle}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        aria-hidden="true"
        title="ลากเพื่อปรับขนาด"
        style={{ touchAction: "none" }}
        className="absolute -bottom-2.5 -right-2.5 flex h-6 w-6 cursor-nwse-resize items-center justify-center"
      >
        <span className="h-3 w-3 rounded-sm border border-primary bg-card" />
      </div>
      <span role="status" aria-live="polite" className="sr-only">{liveAnnouncement}</span>
    </div>
  );
}
