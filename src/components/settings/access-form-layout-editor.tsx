"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { toast } from "sonner";
import { Upload, Trash2, Plus, Save, X, Loader2, Undo2, ZoomIn, ZoomOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import {
  getAccessFormTemplateData, uploadAccessFormTemplate, deleteAccessFormTemplate, saveFieldPlacements,
  type AccessFormTemplateData, type FieldPlacementInput,
} from "@/lib/actions/access-form-templates";
import type { AccessFormCode } from "@/lib/access-form-fields";
import { useConfirm } from "@/components/ui/use-confirm";

const CANVAS_WIDTH_PX = 700; // ความกว้างพื้นที่แสดงผลที่ zoom 100% — คำนวณ scale (px ต่อ pt) จากค่านี้กับ pageWidth จริง
const ZOOM_MIN = 0.5;
const ZOOM_MAX = 3;
const ZOOM_STEP = 0.25;

/**
 * ตัวแก้ไขตำแหน่งช่องข้อมูลบนแม่แบบฟอร์ม PDF ต้นฉบับ — ลากวางกล่องข้อความทับรูปหน้ากระดาษจริง
 * (แนว Crystal Reports ตามที่ผู้ใช้ขอ) พิกัดที่เก็บเป็นหน่วย pt ของ PDF จริงเสมอ (ไม่ใช่ px จอ) —
 * แปลงไป-กลับด้วย `scale` ที่นี่ที่เดียว กัน editor คนละเครื่อง/จอคนละขนาดวางตำแหน่งเพี้ยนกัน
 */
const FORM_CODE_TABS: { key: AccessFormCode; label: string }[] = [
  { key: "FM-IT-01", label: "FM-IT-01 · ขอสิทธิ์" },
  { key: "FM-IT-09", label: "FM-IT-09 · แก้ไขสิทธิ์" },
  { key: "FM-IT-10", label: "FM-IT-10 · ยกเลิกสิทธิ์" },
];

/** ตัวสลับฟอร์ม + ตัวแก้ไข รวมไว้ในที่เดียว — เตือนก่อนสลับฟอร์มถ้ายังมีตำแหน่งที่ลากไว้แต่ยังไม่กดบันทึก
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
    setFormCode(next);
  }

  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">
        อัปโหลดไฟล์ PDF ต้นฉบับที่สแกน/อนุมัติแล้วจริง แล้วลากวางกล่องข้อมูลทับตำแหน่งที่ต้องการ — ตอนพิมพ์
        ระบบจะวางค่าจริงทับไฟล์นี้ตรง ๆ (แนว Crystal Reports) เอกสารที่ได้จึงเหมือนต้นฉบับ 100%
        ยังไม่ได้อัปโหลด/วางตำแหน่งไว้ = ระบบใช้ฟอร์มที่วาดขึ้นเองแบบเดิมแทนโดยอัตโนมัติ
      </p>
      <div className="flex gap-2">
        {FORM_CODE_TABS.map((ft) => (
          <button
            key={ft.key} type="button" onClick={() => switchTo(ft.key)}
            className={`rounded-full border px-3 py-1 text-xs font-medium ${formCode === ft.key ? "border-primary/40 bg-primary/10 text-foreground" : "border-border text-muted-foreground"}`}
          >
            {ft.label}
          </button>
        ))}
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
  // ซูมเฉพาะพื้นที่ PDF — แยกจากซูมทั้งหน้าเบราว์เซอร์ (ผู้ใช้ขอ 2569-08-26 เพราะกล่องเล็กเกินจะวาง
  // ตำแหน่งให้แม่นด้วยการซูมทั้งหน้า) เปลี่ยนแค่ scale ที่คำนวณด้านล่าง ไม่ต้องแก้ FieldBox/PdfPageImage เลย
  const [zoom, setZoom] = useState(1);
  const canvasRef = useRef<HTMLDivElement>(null);
  const { confirm, dialog } = useConfirm();

  // ประวัติแก้ไข (Ctrl/Cmd+Z) — เก็บสแนปช็อตก่อนเริ่มลาก/ปรับขนาด/เพิ่ม/ลบ/แก้ตัวเลขแต่ละครั้ง (ไม่ใช่ทุก
  // pixel ที่ขยับ ไม่งั้น undo หนึ่งครั้งจะขยับแค่ 1px) วางข้อมูลผิดบนเอกสารทางการแล้วแก้คืนได้ทันทีโดยไม่ต้อง
  // วัดจากต้นฉบับใหม่ทั้งหมด
  const undoStackRef = useRef<Record<string, FieldPlacementInput>[]>([]);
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

  // แก้ไขตำแหน่งช่องแล้วยังไม่ได้กด "บันทึกตำแหน่ง" — เตือนก่อนออกจากหน้า/สลับฟอร์ม กันลากทิ้งเปล่า ๆ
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
      // ไม่มี catch เดิมทำให้ error ใด ๆ (session หลุด, Supabase ล่ม ฯลฯ) ทำให้ค้างที่ "กำลังโหลด…" ตลอดไป
      // แบบไม่มี error ให้เห็นเลย — อาการ "อัปโหลดแล้วโหลดค้าง" ที่เจอจริงบน prod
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
    const ok = await confirm({ title: "ลบแม่แบบฟอร์มนี้?", description: "ตำแหน่งช่องที่วางไว้ทั้งหมดจะหายไปด้วย", tone: "destructive" });
    if (!ok) return;
    const r = await deleteAccessFormTemplate(formCode);
    if (r.ok) { toast.success("ลบแล้ว"); load(); } else toast.error(r.error ?? "ลบไม่สำเร็จ");
  }

  function addField(key: string) {
    pushHistory();
    // กระจายตำแหน่งเริ่มต้นของช่องใหม่ตามจำนวนช่องที่วางไปแล้ว กันวางซ้อนทับช่องแรกเป๊ะ ๆ จนมองไม่เห็น
    // (คนละช่องซ้อนกันสนิทที่ (40,40) เดิม — เจอเป็นบั๊กจริงตอนเพิ่มช่องที่สอง) วนกลับทุก 10 ช่องกันหลุดจอ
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
  /** แก้ผ่านช่องตัวเลขในแผงคุณสมบัติ — คลิกที่ช่องแล้วเก็บประวัติไว้ก่อนเริ่มพิมพ์ครั้งเดียว (ไม่ใช่ทุกตัวอักษร)
   *  และไม่ยอมให้ค่าติดลบหรือเกินขอบหน้ากระดาษ — กันพิมพ์ผิดแล้วช่องหลุดออกนอกเอกสารแบบมองไม่เห็น */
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

  async function handleSave() {
    setSaving(true);
    const r = await saveFieldPlacements(formCode, Object.values(placements));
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
        <p className="text-sm text-foreground">ยังไม่มีแม่แบบ PDF สำหรับ {formLabel}</p>
        <p className="text-xs text-muted-foreground">อัปโหลดไฟล์ PDF ต้นฉบับที่สแกน/อนุมัติแล้วจริง — ระบบจะพิมพ์โดยวางค่าทับไฟล์นี้ตรง ๆ แทนการวาดฟอร์มขึ้นใหม่</p>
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

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          ลากกล่องเพื่อย้าย · ลากมุมล่างขวาเพื่อปรับขนาด (หรือโฟกัสกล่องแล้วใช้ลูกศร · Shift+ลูกศรปรับขนาด) · พิกัดหน่วย pt ของ PDF จริง
          {dirty && <span className="ml-2 font-medium text-warm">· มีการแก้ไขที่ยังไม่ได้บันทึก</span>}
        </p>
        <div className="flex items-center gap-2">
          <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground aria-disabled:pointer-events-none aria-disabled:opacity-50" aria-disabled={uploading}>
            {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Upload className="h-3.5 w-3.5" aria-hidden />} อัปโหลดใหม่
            <input type="file" accept="application/pdf" className="hidden" disabled={uploading} onChange={handleUpload} />
          </label>
          <button type="button" onClick={handleDeleteTemplate} className="text-xs text-muted-foreground hover:text-destructive">ลบแม่แบบ</button>
          <Button size="sm" variant="outline" onClick={undo} disabled={!canUndo} title="เลิกทำ (Ctrl/Cmd+Z)"><Undo2 className="h-3.5 w-3.5" /> เลิกทำ</Button>
          <Button size="sm" onClick={handleSave} loading={saving}><Save className="h-3.5 w-3.5" /> บันทึกตำแหน่ง</Button>
        </div>
      </div>

      {/* ซูมเฉพาะพื้นที่ PDF — ไม่กระทบขนาดตัวอักษร/เลย์เอาต์ของแผงคุณสมบัติข้างๆ เลย */}
      <div className="flex items-center gap-1.5">
        <Button size="icon" variant="outline" onClick={() => setZoom((z) => Math.max(ZOOM_MIN, +(z - ZOOM_STEP).toFixed(2)))} disabled={zoom <= ZOOM_MIN} aria-label="ซูมออก">
          <ZoomOut className="h-3.5 w-3.5" />
        </Button>
        <button type="button" onClick={() => setZoom(1)} className="w-14 rounded-lg border border-border px-2 py-1 text-center text-xs text-muted-foreground hover:text-foreground" title="รีเซ็ตเป็น 100%">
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
        {/* กรอบนี้เท่านั้นที่ scroll ตอนซูมเข้า — เดิมผู้ใช้ต้องซูมทั้งหน้าเบราว์เซอร์ทำให้แผงคุณสมบัติ/
            ปุ่มต่างๆ ข้างๆ ใหญ่ตามไปด้วยจนวางตำแหน่งไม่ถนัด (2569-08-26) */}
        <div className="max-h-[75dvh] max-w-full overflow-auto rounded-lg border border-border">
          <div
            ref={canvasRef}
            className="relative shrink-0 bg-card shadow-sm"
            style={{ width: canvasWidthPx, height: canvasHeightPx }}
          >
            {data.pdfUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <PdfPageImage pdfUrl={data.pdfUrl} widthPx={canvasWidthPx} heightPx={canvasHeightPx} />
            )}
            {placed.map((f) => {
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
          </div>
        </div>

        <div className="min-w-[220px] flex-1 space-y-3">
          {selected && placements[selected] && (
            <div className="space-y-3 rounded-xl border border-primary/30 bg-primary/[0.04] p-3">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-foreground">{data.fieldRegistry.find((f) => f.key === selected)?.label}</p>
                <button type="button" onClick={() => setSelected(null)} aria-label="ปิด" className="text-muted-foreground hover:text-foreground"><X className="h-3.5 w-3.5" /></button>
              </div>

              <div className="space-y-1">
                <p className="text-2xs font-medium uppercase tracking-wide text-muted-foreground">ตำแหน่ง</p>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <label className="space-y-1"><span className="text-muted-foreground">X (pt)</span><NumInput value={placements[selected].x} onFocus={pushHistory} onChange={(v) => updateFieldClamped(selected, "x", v)} /></label>
                  <label className="space-y-1"><span className="text-muted-foreground">Y (pt)</span><NumInput value={placements[selected].y} onFocus={pushHistory} onChange={(v) => updateFieldClamped(selected, "y", v)} /></label>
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
                    <Select value={placements[selected].align} onChange={(e) => { pushHistory(); updateField(selected, { align: e.target.value as FieldPlacementInput["align"] }); }}>
                      <option value="left">ซ้าย</option>
                      <option value="center">กลาง</option>
                      <option value="right">ขวา</option>
                    </Select>
                  </label>
                </div>
              </div>

              <button type="button" onClick={() => removeField(selected)} className="flex items-center gap-1 text-xs text-destructive hover:underline"><Trash2 className="h-3 w-3" /> เอาช่องนี้ออกจากฟอร์ม</button>
            </div>
          )}

          {data.fieldRegistry.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-muted-foreground">ช่องที่ยังไม่ได้วาง ({unplaced.length})</p>
              {data.fieldRegistry.length > 6 && (
                <input
                  value={search} onChange={(e) => setSearch(e.target.value)}
                  placeholder="ค้นหาช่อง…" spellCheck={false} autoComplete="off"
                  className="w-full rounded-lg border border-input bg-background/60 px-2.5 py-1.5 text-xs"
                />
              )}
              {unplaced.length === 0 ? (
                <p className="text-2xs text-muted-foreground">วางครบทุกช่องแล้ว</p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {unplaced
                    .filter((f) => f.label.toLowerCase().includes(search.trim().toLowerCase()))
                    .map((f) => (
                      <button key={f.key} type="button" onClick={() => addField(f.key)} className="inline-flex items-center gap-1 rounded-full border border-dashed border-border px-2.5 py-1 text-xs text-muted-foreground hover:border-primary/40 hover:text-foreground">
                        <Plus className="h-3 w-3" /> {f.label}
                      </button>
                    ))}
                </div>
              )}
            </div>
          )}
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
      // border-input (3.06:1) ไม่ใช่ border-border (1.92:1) — border-border เป็นเส้นตกแต่งเท่านั้น
      // ไม่ผ่าน WCAG 1.4.11 สำหรับกรอบ input จริง (กฎเดียวกับ input/select อื่นทั้งแอป)
      className="w-full rounded-lg border border-input bg-background/60 px-2 py-1 text-xs"
    />
  );
}

/**
 * เรนเดอร์หน้าแรกของ PDF เป็นรูปพื้นหลังด้วย pdfjs-dist (ฝั่งเบราว์เซอร์เท่านั้น)
 *
 * workerSrc ชี้ไปที่ /pdf.worker.min.mjs (ไฟล์ static ใน public/ ก๊อปมาจาก node_modules ตรง ๆ)
 * แทน `new URL("pdfjs-dist/...", import.meta.url)` — แพตเทิร์นเดิมพึ่ง bundler resolve เป็น worker
 * script ให้เอง ซึ่ง Turbopack (ดีฟอลต์ของโปรเจกต์นี้) resolve ต่างจาก webpack และเคยพังเงียบ ๆ บน prod
 * มาแล้วกับ react-pdf (ดูคอมเมนต์ CSP ใน next.config.ts) — ใช้ path คงที่ตัดปัญหานี้ทั้งหมด เหมือนที่
 * ฟอนต์ไทยของทั้งระบบก็ก๊อปไว้ที่ public/fonts/ ไม่พึ่ง bundler เช่นกัน
 *
 * มี try/catch ครอบทั้งก้อนเสมอ — ถ้าไม่มีตรงนี้ ความล้มเหลวจากขั้นตอนไหนก็ตาม (โหลด worker ไม่ได้,
 * CSP บล็อก, ไฟล์ PDF เสีย) จะทำให้ canvas ว่างเปล่าค้างอยู่แบบนั้นตลอดไปโดยไม่มี error ให้เห็นเลย
 * (อาการ "โหลดค้าง" ที่ผู้ใช้เจอจริงบน prod)
 */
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

/** กล่องช่องข้อมูลหนึ่งช่อง — ลากย้ายจากตัวกล่อง / ลากมุมล่างขวาเพื่อปรับขนาด (pointer events ล้วน ไม่พึ่งไลบรารี) */
/** ก้าวการเลื่อน/ปรับขนาดด้วยคีย์บอร์ด (px จอ) — เข้าถึงได้แม้ไม่ใช้เมาส์ (โฟกัสกล่องแล้วกดลูกศร) */
const KEY_STEP_PX = 1;

function FieldBox({
  label, selected, xPx, yPx, widthPx, heightPx, xPt, yPt, fontSizePx, align, onSelect, onDragStart, onMove, onResize, canvasWidthPx, canvasHeightPx,
}: {
  label: string; selected: boolean; xPx: number; yPx: number; widthPx: number; heightPx: number; xPt: number; yPt: number;
  fontSizePx: number; align: "left" | "center" | "right";
  onSelect: () => void; onDragStart: () => void; onMove: (dx: number, dy: number) => void; onResize: (dw: number, dh: number) => void;
  canvasWidthPx: number; canvasHeightPx: number;
}) {
  const dragRef = useRef<{ mode: "move" | "resize"; startX: number; startY: number } | null>(null);
  // ประกาศตำแหน่งปัจจุบันให้ screen reader เฉพาะตอนขยับด้วยคีย์บอร์ด — ไม่ประกาศทุก pixel ตอนลากด้วยเมาส์
  // (จะรัวเกินไป และคนลากด้วยเมาส์เห็นตำแหน่งบนจออยู่แล้ว) คนละกรณีกับ aria-label ที่อัปเดตตามตำแหน่งจริง
  // เสมอ ใช้ตอน refocus กลับมาที่ช่องนี้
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

  // คีย์บอร์ด: ลูกศร = ย้าย · Shift+ลูกศร = ปรับขนาด (สลับโหมดเดียวกับเมาส์ ไม่ต้องมีคีย์ชุดใหม่ให้จำ)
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
      className={`absolute cursor-move select-none overflow-hidden rounded-sm border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 ${selected ? "border-primary bg-primary/15 text-primary" : "border-primary/50 bg-primary/[0.08] text-primary/80 hover:bg-primary/15"}`}
    >
      {/* ป้ายชื่อช่องลอยเหนือกล่อง ไม่ทับข้อความตัวอย่างด้านล่าง — ย้ายออกมาข้างนอกตอนเพิ่ม preview ข้อความจริง */}
      <span className="absolute -top-4 left-0 max-w-full truncate rounded-sm bg-card px-1 text-2xs leading-tight text-muted-foreground">{label}</span>
      {/* ตัวอย่างข้อความที่ขนาด/ตำแหน่งบรรทัดจำลองตามสูตรที่ access-form-render.ts ใช้จริงตอนพิมพ์
          (baseline อยู่ต่ำจากขอบบนกล่อง = fontSize) — เอาไว้เช็คว่าที่ลากไว้ "ตรง" จริงไหมก่อนสั่งพิมพ์จริง
          เป็นแค่ค่าประมาณ (ฟอนต์เบราว์เซอร์คนละตัวกับ Sarabun ที่ใช้พิมพ์จริง) ไม่ใช่ pixel-perfect */}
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
