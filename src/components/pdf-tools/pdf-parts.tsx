"use client";

import "@/styles/nx-theme.css";
import "./nx-pdf-tools.css";
import { useEffect, useRef, useState, type DragEvent, type KeyboardEvent, type ReactNode } from "react";
import Link from "@/components/ui/link";
import { Combine, Download, EyeOff, FileImage, Images, LayoutGrid, Lock, PenLine, Scissors, Stamp } from "lucide-react";
import { PDF_TOOLS, PDF_WARN_BYTES, pdfToolHref, type PdfToolKey } from "@/lib/pdf-tools/tools";
import { loadPdf, renderThumb, pageSize, type LoadedPdf } from "@/lib/pdf-tools/engine";
import { takeHandedOffFiles } from "@/lib/pdf-tools/handoff";

/**
 * ชิ้นส่วนร่วมของเครื่องมือ PDF (/tools/pdf/*) — ธีม nx แบบ A "โต๊ะจัดเอกสาร" (docs/mockups/pdf-tools-nx-minimal.html)
 * ทุกหน้าทำงานในเบราว์เซอร์ล้วน (src/lib/pdf-tools/engine.ts) ไฟล์ไม่ขึ้นเซิร์ฟเวอร์ — ข้อความ <SafeNote> บอกผู้ใช้ทุกหน้า
 */

export const PDF_TOOL_ICONS: Record<PdfToolKey, typeof Combine> = { merge: Combine, images: Images, "to-image": FileImage, organize: LayoutGrid, split: Scissors, watermark: Stamp, sign: PenLine, redact: EyeOff };

/** แถบบนหน้าเครื่องมือ: กลับหน้ารวม + เครื่องมือในกลุ่มเดียวกัน (ครบทุกตัวยาวเกินไป) */
export function PdfToolNav({ current }: { current: PdfToolKey }) {
  const group = PDF_TOOLS.find((t) => t.key === current)?.group;
  return (
    <nav className="nxpdf-nav" aria-label="เครื่องมือ PDF">
      <Link href="/tools/pdf">← เครื่องมือ PDF ทั้งหมด</Link>
      {PDF_TOOLS.filter((t) => t.group === group).map((t) => {
        const Icon = PDF_TOOL_ICONS[t.key];
        return (
          <Link key={t.key} href={pdfToolHref(t.key)} aria-current={t.key === current ? "page" : undefined}>
            <Icon aria-hidden="true" />
            {t.name}
          </Link>
        );
      })}
    </nav>
  );
}

export function SafeNote() {
  return (
    <p className="nxpdf-safe">
      <Lock aria-hidden="true" />
      ไฟล์อยู่ในเบราว์เซอร์นี้เท่านั้น ไม่ถูกส่งขึ้นเซิร์ฟเวอร์
    </p>
  );
}

export function PdfLimits() {
  return (
    <ul className="nxpdf-limits">
      <li>PDF ที่ล็อกรหัสผ่านเปิดไม่ได้ — ปลดล็อกก่อนแล้วค่อยวาง</li>
      <li>ไฟล์รวมเกินราว 150 MB เครื่องอาจช้าหรือค้าง</li>
      <li>เครื่องมือนี้ไม่บีบอัดไฟล์</li>
    </ul>
  );
}

export const fmtBytes = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toLocaleString("th-TH", { maximumFractionDigits: 1 })} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/** เตือนเมื่อไฟล์รวมใหญ่เกิน — คืน null ถ้ายังไม่เกิน */
export function SizeWarning({ bytes }: { bytes: number }) {
  if (bytes < PDF_WARN_BYTES) return null;
  return <div className="nx-banner nxpdf-warn"><span>ไฟล์รวม {fmtBytes(bytes)} — เกินราว 150 MB เครื่องอาจช้าหรือค้างตอนบันทึก</span></div>;
}

/** พื้นที่วางไฟล์ (ลากวาง + ปุ่มเลือกไฟล์) — compact = แถบเล็กหลังมีไฟล์แล้ว */
export function FileDrop({ accept, multiple, onFiles, title, sub, compact = false }: { accept: string; multiple: boolean; onFiles: (files: File[]) => void; title: string; sub?: string; compact?: boolean }) {
  const [over, setOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  function drop(e: DragEvent) {
    e.preventDefault();
    setOver(false);
    const files = [...e.dataTransfer.files];
    if (files.length) onFiles(files);
  }
  return (
    <section
      className={["nxpdf-drop", over ? "over" : "", compact ? "compact" : ""].filter(Boolean).join(" ")}
      aria-label="วางไฟล์"
      onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); setOver(true); } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false); }}
      onDrop={drop}
    >
      <div className="nxpdf-stack" aria-hidden="true"><i /><i /><i /></div>
      <p className="big">{title}</p>
      {sub && <p className="sub">{sub}</p>}
      <label className="nxpdf-pick">
        เลือกไฟล์จากเครื่อง
        <input
          ref={inputRef}
          type="file"
          accept={accept}
          multiple={multiple}
          hidden
          onChange={(e) => {
            const files = [...(e.target.files ?? [])];
            e.target.value = "";
            if (files.length) onFiles(files);
          }}
        />
      </label>
      {!compact && <SafeNote />}
    </section>
  );
}

/** ไฟล์ที่ผู้ใช้วางไว้ในหน้ารวมแล้วกดมาหน้านี้ — รับครั้งเดียวตอนเปิดหน้า */
export function useHandedOffFiles(onFiles: (files: File[]) => void) {
  const cb = useRef(onFiles);
  cb.current = onFiles;
  useEffect(() => {
    const files = takeHandedOffFiles();
    if (files.length) cb.current(files);
  }, []);
}

export function NameField({ id, value, onChange, ext }: { id: string; value: string; onChange: (v: string) => void; ext: string }) {
  return (
    <label className="nxpdf-f" htmlFor={id}>
      <span>ชื่อไฟล์</span>
      <span className="nxpdf-name">
        <input id={id} className="nxpdf-in" value={value} maxLength={120} onChange={(e) => onChange(e.target.value)} />
        <i>.{ext}</i>
      </span>
    </label>
  );
}

/** ปุ่มสีทึบปุ่มเดียวของหน้า (DESIGN.md §15) — เปิดไว้เสมอ ตรวจเงื่อนไขตอนกดแล้วบอกผลใต้ปุ่ม (DESIGN.md §7) */
export function SaveButton({ busy, onClick, children, status }: { busy: boolean; onClick: () => void; children: ReactNode; status: { tone: "ok" | "err" | "busy"; text: string } | null }) {
  return (
    <>
      <button type="button" className="nxpdf-save" onClick={onClick} disabled={busy} aria-busy={busy}>
        <Download aria-hidden="true" />
        {busy ? "กำลังทำ…" : children}
      </button>
      <p className={status?.tone === "err" ? "nxpdf-err" : status?.tone === "busy" ? "nxpdf-busy" : "nxpdf-toast"} role="status" aria-live="polite">{status?.text ?? ""}</p>
    </>
  );
}

/** ส่วนบนของหน้าไฟล์เดียว: ยังไม่มีไฟล์ = พื้นที่วาง · มีแล้ว = ชื่อไฟล์ + ปุ่มเปลี่ยนไฟล์ · error/note ใต้นั้น */
export function SinglePdfHeader({ state, title, hint }: { state: ReturnType<typeof useSinglePdf>; title: string; hint?: string }) {
  return (
    <>
      {state.pdf ? (
        <div className="nxpdf-dh">
          <h2>{state.pdf.file.name} · {state.pdf.pageCount} หน้า</h2>
          <span className="nxpdf-add">
            {hint && <span className="nxpdf-hint">{hint}</span>}
            <button type="button" className="nx-chip" onClick={state.clear}>เปลี่ยนไฟล์</button>
          </span>
        </div>
      ) : (
        <FileDrop accept="application/pdf" multiple={false} onFiles={state.load} title={state.loading ? "กำลังเปิดไฟล์…" : title} sub="วางได้ทีละ 1 ไฟล์" />
      )}
      {state.error && <FileError name={state.error.name} message={state.error.message} />}
      {state.note && <p className="nxpdf-hint" role="status">{state.note}</p>}
    </>
  );
}

export function FileError({ name, message }: { name: string; message: string }) {
  return (
    <p className="nxpdf-err-row" role="alert"><span><b>{name}</b> — {message}</span></p>
  );
}

/**
 * ภาพย่อหน้า PDF — วาดด้วย pdfjs เมื่อเลื่อนมาใกล้จอ (ไฟล์ 40 หน้าไม่วาดพร้อมกันทั้งหมด)
 * หมุนด้วย CSS (ไม่วาดใหม่) — หน้าที่หมุน 90/270 สลับสัดส่วนกระดาษ แล้ววางภาพเดิมหมุนอยู่กลางกรอบ
 */
export function PdfPageCanvas({ src, page, rotate = 0, renderWidth = 260 }: { src: LoadedPdf; page: number; rotate?: number; renderWidth?: number }) {
  const holder = useRef<HTMLSpanElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [visible, setVisible] = useState(false);
  const [drawn, setDrawn] = useState(false);

  useEffect(() => {
    let live = true;
    pageSize(src, page).then((s) => live && setSize(s)).catch(() => live && setSize({ w: 595, h: 842 }));
    return () => { live = false; };
  }, [src, page]);
  useEffect(() => {
    const el = holder.current;
    if (!el) return;
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { setVisible(true); io.disconnect(); } }, { rootMargin: "400px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    if (!visible || !canvasRef.current) return;
    setDrawn(false);
    const job = renderThumb(src, page, canvasRef.current, renderWidth);
    job.done.then(() => setDrawn(true)).catch(() => {});
    return () => job.cancel();
  }, [visible, src, page, renderWidth]);

  const turned = rotate % 180 !== 0;
  const w = size?.w ?? 595;
  const h = size?.h ?? 842;
  const sheetRatio = turned ? `${h} / ${w}` : `${w} / ${h}`;
  return (
    <span ref={holder} className="nxpdf-pgbox" style={{ aspectRatio: sheetRatio }}>
      <span
        className="nxpdf-rot"
        style={turned ? { width: `${(w / h) * 100}%`, height: `${(h / w) * 100}%`, left: "50%", top: "50%", transform: `translate(-50%, -50%) rotate(${rotate}deg)` } : { transform: `rotate(${rotate}deg)` }}
      >
        <canvas ref={canvasRef} aria-hidden="true" />
        {!drawn && <span className="nxpdf-sk" aria-hidden="true" />}
      </span>
    </span>
  );
}

/**
 * จัดลำดับด้วยการลาก + คีย์บอร์ด (Alt + ลูกศรซ้าย/ขวา/ขึ้น/ลง) — ใช้กับแถวไฟล์และตารางหน้า
 * คืน props ที่ใส่ใน <li> แต่ละตัว และ index ที่กำลังจะวางก่อนหน้า (แสดงเส้นสีฟ้า)
 */
export function useReorder(count: number, move: (from: number, to: number) => void) {
  const from = useRef<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const itemProps = (i: number) => ({
    draggable: true,
    onDragStart: (e: DragEvent) => { from.current = i; e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", String(i)); },
    onDragOver: (e: DragEvent) => { if (from.current == null) return; e.preventDefault(); setOver(i); },
    onDrop: (e: DragEvent) => {
      if (from.current == null) return;
      e.preventDefault();
      const f = from.current;
      from.current = null;
      setOver(null);
      if (f !== i) move(f, f < i ? i - 1 : i);
    },
    onDragEnd: () => { from.current = null; setOver(null); },
    onKeyDown: (e: KeyboardEvent) => {
      if (!e.altKey) return;
      const d = e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : 0;
      if (!d || i + d < 0 || i + d >= count) return;
      e.preventDefault();
      move(i, i + d);
      // โฟกัสตามชิ้นที่ย้าย หลัง React วาดลำดับใหม่
      const list = (e.currentTarget as HTMLElement).parentElement;
      requestAnimationFrame(() => (list?.children[i + d]?.querySelector("button, [tabindex]") as HTMLElement | null)?.focus());
    },
  });
  return { itemProps, overIndex: over };
}

/** หน้าที่ทำกับ PDF ไฟล์เดียว (จัดหน้า · แยกหน้า · PDF เป็นรูป) — วางหลายไฟล์ใช้ไฟล์ PDF แรกแล้วบอกผู้ใช้ */
export function useSinglePdf(onLoaded: (pdf: LoadedPdf) => void) {
  const [pdf, setPdf] = useState<LoadedPdf | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<{ name: string; message: string } | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const cb = useRef(onLoaded);
  cb.current = onLoaded;
  async function load(files: File[]) {
    const pdfs = files.filter((f) => f.type === "application/pdf" || /\.pdf$/i.test(f.name));
    setNote(pdfs.length === 0 ? "ไฟล์ที่วางไม่ใช่ PDF" : files.length > 1 ? `หน้านี้ทำทีละไฟล์ — ใช้ ${pdfs[0].name} (จะรวมหลายไฟล์ใช้หน้า "รวมไฟล์")` : null);
    if (!pdfs[0]) return;
    setLoading(true);
    setError(null);
    try {
      const p = await loadPdf(pdfs[0]);
      setPdf(p);
      cb.current(p);
    } catch (e) {
      setError({ name: pdfs[0].name, message: (e as Error).message });
    } finally {
      setLoading(false);
    }
  }
  useHandedOffFiles(load);
  return { pdf, loading, error, note, load, clear: () => setPdf(null) };
}

export function moveItem<T>(list: readonly T[], from: number, to: number): T[] {
  const next = [...list];
  const [m] = next.splice(from, 1);
  next.splice(to, 0, m);
  return next;
}
