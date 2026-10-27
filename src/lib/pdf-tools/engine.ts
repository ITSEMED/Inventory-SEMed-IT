/**
 * ตัวทำงานของเครื่องมือ PDF — รันในเบราว์เซอร์เท่านั้น ไฟล์ไม่ขึ้นเซิร์ฟเวอร์ (ไม่มี action ไม่มี fetch ไปที่ไหน)
 * pdf-lib = อ่าน/สร้าง/ตัด/หมุน · pdfjs-dist = วาดภาพหน้า (ภาพย่อ, PDF เป็นรูป) · jszip = รวมหลายไฟล์เป็น .zip
 * ทุกไลบรารี import แบบ dynamic — ไม่เข้า bundle ของหน้าอื่น และไม่ถูกเรียกตอน server render
 * worker ของ pdfjs ใช้ static path /pdf.worker.min.mjs แบบเดียวกับตัวแก้ไขพิกัดฟอร์ม (pdf-layout-parts.tsx)
 */
import { fitImageOnPage, type ImageMargin, type ImageOrient, type ImagePageSize } from "./image-fit.pure";
import { marksForPage, type MarkOptions } from "./watermark.pure";
import { boxToCanvas, boxToPdf, fitContain, type PlacedBox } from "./placement.pure";

export type LoadedPdf = { file: File; bytes: Uint8Array; pageCount: number };
export class PdfToolError extends Error {}

const ENCRYPTED = "ไฟล์นี้ล็อกรหัสผ่านไว้ — ปลดล็อกก่อน (เปิดด้วยโปรแกรมอ่าน PDF แล้วพิมพ์/บันทึกเป็นไฟล์ใหม่) แล้วค่อยวาง";

export async function loadPdf(file: File): Promise<LoadedPdf> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const { PDFDocument } = await import("pdf-lib");
  try {
    const doc = await PDFDocument.load(bytes, { updateMetadata: false });
    return { file, bytes, pageCount: doc.getPageCount() };
  } catch (e) {
    if (/encrypt/i.test((e as Error).message)) throw new PdfToolError(ENCRYPTED);
    throw new PdfToolError("เปิดไฟล์นี้ไม่ได้ — ไฟล์อาจเสียหรือไม่ใช่ PDF");
  }
}

/** หน้าในไฟล์ผลลัพธ์ 1 หน้า: มาจากไฟล์ไหน (index ใน sources) หน้าไหน (เริ่ม 0) หมุนเพิ่มกี่องศา */
export type PagePlan = { src: number; page: number; rotate: number };

export async function buildPdf(sources: readonly LoadedPdf[], plan: readonly PagePlan[]): Promise<Uint8Array> {
  const { PDFDocument, degrees } = await import("pdf-lib");
  const out = await PDFDocument.create();
  const docs = new Map<number, Awaited<ReturnType<typeof PDFDocument.load>>>();
  for (const item of plan) {
    let src = docs.get(item.src);
    if (!src) {
      src = await PDFDocument.load(sources[item.src].bytes, { updateMetadata: false });
      docs.set(item.src, src);
    }
    const [p] = await out.copyPages(src, [item.page]);
    if (item.rotate) p.setRotation(degrees((((p.getRotation().angle + item.rotate) % 360) + 360) % 360));
    out.addPage(p);
  }
  return out.save();
}

/** รูป → PDF หน้าละรูป (A4) · JPG/PNG ฝังตรง ๆ ไม่บีบอัดซ้ำ · ชนิดอื่นที่เบราว์เซอร์เปิดได้ (เช่น WebP) แปลงเป็น JPG ก่อน */
export async function imagesToPdf(files: readonly File[], orient: ImageOrient, margin: ImageMargin, size: ImagePageSize = "fit"): Promise<Uint8Array> {
  const { PDFDocument } = await import("pdf-lib");
  const out = await PDFDocument.create();
  for (const f of files) {
    const bytes = new Uint8Array(await f.arrayBuffer());
    let img;
    try {
      if (f.type === "image/jpeg" || /\.jpe?g$/i.test(f.name)) img = await out.embedJpg(bytes);
      else if (f.type === "image/png" || /\.png$/i.test(f.name)) img = await out.embedPng(bytes);
      else img = await out.embedJpg(await toJpeg(f));
    } catch {
      throw new PdfToolError(`เปิดรูป ${f.name} ไม่ได้ — ใช้ได้เฉพาะ JPG, PNG และ WebP (รูป HEIC จาก iPhone ให้ส่งออกเป็น JPG ก่อน)`);
    }
    const r = fitImageOnPage({ imgW: img.width, imgH: img.height, orient, margin, size });
    out.addPage([r.pageW, r.pageH]).drawImage(img, { x: r.x, y: r.y, width: r.w, height: r.h });
  }
  return out.save();
}

// ── ลายน้ำ · เลขหน้า · หัวกระดาษ ──
// ฟอนต์ไทยตัวเดียวกับที่ทั้งระบบฝังลง PDF (pdf-overlay.ts) — ดึงจาก /fonts ครั้งเดียวต่อแท็บ
// Sarabun ไม่มีกลีฟ checkbox/checkmark (CLAUDE.md โมดูลขอสิทธิ์) — ลายน้ำที่ผู้ใช้พิมพ์เองที่มีอักขระพวกนั้นจะขึ้นเป็นกล่อง
const fontCache = new Map<string, Promise<Uint8Array>>();
function fontBytes(file: "Sarabun-Regular.ttf" | "Sarabun-SemiBold.ttf"): Promise<Uint8Array> {
  let f = fontCache.get(file);
  if (!f) {
    f = fetch(`/fonts/${file}`).then(async (r) => {
      if (!r.ok) throw new PdfToolError("โหลดฟอนต์ภาษาไทยไม่สำเร็จ — ลองรีเฟรชหน้าแล้วกดใหม่");
      return new Uint8Array(await r.arrayBuffer());
    });
    f.catch(() => fontCache.delete(file));
    fontCache.set(file, f);
  }
  return f;
}

export async function addMarks(src: LoadedPdf, opts: MarkOptions): Promise<Uint8Array> {
  const { PDFDocument, rgb, degrees } = await import("pdf-lib");
  const { default: fontkit } = await import("@pdf-lib/fontkit");
  const doc = await PDFDocument.load(src.bytes, { updateMetadata: false });
  doc.registerFontkit(fontkit);
  const [bold, regular] = await Promise.all([
    doc.embedFont(await fontBytes("Sarabun-SemiBold.ttf"), { subset: true }),
    doc.embedFont(await fontBytes("Sarabun-Regular.ttf"), { subset: true }),
  ]);
  const red = rgb(0.702, 0.176, 0.176); // #b32d2d — สีเดียวกับภาพตัวอย่าง
  const ink = rgb(0.227, 0.251, 0.286); // #3a4049
  const pages = doc.getPages();
  pages.forEach((page, index) => {
    const marks = marksForPage(opts, { pageW: page.getWidth(), pageH: page.getHeight(), rotation: page.getRotation().angle, index, total: pages.length }, (t, s, kind) =>
      (kind === "watermark" ? bold : regular).widthOfTextAtSize(t, s),
    );
    for (const m of marks) {
      const font = m.kind === "watermark" ? bold : regular;
      if (m.box) {
        page.drawRectangle({ x: m.box.x, y: m.box.y, width: m.box.w, height: m.box.h, borderColor: red, borderWidth: m.size * 0.12, borderOpacity: opts.alpha / 100, rotate: degrees(m.angle) });
      }
      page.drawText(m.text, {
        x: m.x, y: m.y, size: m.size, font,
        color: m.kind === "watermark" ? red : ink,
        opacity: m.kind === "watermark" ? opts.alpha / 100 : 1,
        rotate: degrees(m.angle),
      });
    }
  });
  return doc.save();
}

// ── ลายเซ็น / ตรา ──
/** รูปที่วาง 1 ชิ้น: กล่อง (% ของหน้าที่เห็น) + รูป PNG/JPG — รูปเดียวกันใช้หลายกล่องได้ (ฝังครั้งเดียว) */
export type StampItem = { box: PlacedBox; image: Uint8Array; type: "png" | "jpg"; imgW: number; imgH: number };

export async function stampImages(src: LoadedPdf, items: readonly StampItem[]): Promise<Uint8Array> {
  const { PDFDocument, degrees } = await import("pdf-lib");
  const doc = await PDFDocument.load(src.bytes, { updateMetadata: false });
  const embedded = new Map<Uint8Array, Awaited<ReturnType<typeof doc.embedPng>>>();
  const pages = doc.getPages();
  for (const it of items) {
    const page = pages[it.box.page];
    if (!page) continue;
    let img = embedded.get(it.image);
    if (!img) {
      img = it.type === "png" ? await doc.embedPng(it.image) : await doc.embedJpg(it.image);
      embedded.set(it.image, img);
    }
    // ย่อรูปให้พอดีกล่องแบบไม่ยืด คิดในแกนของกล่อง (ก่อนหมุน) แล้ววางที่มุมล่างซ้ายที่เลื่อนตามแกนที่หมุน
    const r = boxToPdf(it.box, page.getWidth(), page.getHeight(), page.getRotation().angle);
    const f = fitContain(it.imgW, it.imgH, { x: 0, y: 0, w: r.w, h: r.h });
    const rad = (r.angle * Math.PI) / 180;
    page.drawImage(img, {
      x: r.x + f.x * Math.cos(rad) - f.y * Math.sin(rad),
      y: r.y + f.x * Math.sin(rad) + f.y * Math.cos(rad),
      width: f.w,
      height: f.h,
      rotate: degrees(r.angle),
    });
  }
  return doc.save();
}

// ── ปิดทับข้อมูล ──
/**
 * หน้าที่มีกล่อง: วาดเป็นรูปที่ dpi แล้วทาดำ แล้วใส่รูปแทนหน้าเดิม — ข้อความใต้กล่องหายจริง (ไม่ใช่แค่ถูกบัง)
 * หน้าที่ไม่มีกล่องคัดลอกไปตามเดิม (ข้อความยังค้นหาได้) · หน้าที่แปลงแล้วขนาดเท่าหน้าที่เห็นเดิม ไม่มี /Rotate
 */
export async function redactPdf(src: LoadedPdf, boxes: readonly PlacedBox[], dpi = 200, onPage?: (done: number, total: number) => void): Promise<Uint8Array> {
  const { PDFDocument } = await import("pdf-lib");
  const doc = await PDFDocument.load(src.bytes, { updateMetadata: false });
  const out = await PDFDocument.create();
  const pagesWith = [...new Set(boxes.map((b) => b.page))];
  let done = 0;
  for (let i = 0; i < src.pageCount; i++) {
    const mine = boxes.filter((b) => b.page === i);
    if (mine.length === 0) {
      const [p] = await out.copyPages(doc, [i]);
      out.addPage(p);
      continue;
    }
    const p = await (await jsDoc(src)).getPage(i + 1);
    const vp1 = p.getViewport({ scale: 1 });
    const vp = p.getViewport({ scale: dpi / 72 });
    const c = document.createElement("canvas");
    c.width = Math.round(vp.width);
    c.height = Math.round(vp.height);
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, c.width, c.height);
    await p.render({ canvas: c, canvasContext: ctx, viewport: vp }).promise;
    ctx.fillStyle = "#000000";
    for (const b of mine) {
      const r = boxToCanvas(b, c.width, c.height);
      ctx.fillRect(Math.floor(r.x), Math.floor(r.y), Math.ceil(r.w) + 1, Math.ceil(r.h) + 1);
    }
    const blob = await new Promise<Blob | null>((res) => c.toBlob(res, "image/jpeg", 0.92));
    c.width = c.height = 0;
    if (!blob) throw new PdfToolError(`แปลงหน้า ${i + 1} ไม่สำเร็จ — หน้าอาจใหญ่เกินไป`);
    const img = await out.embedJpg(new Uint8Array(await blob.arrayBuffer()));
    out.addPage([vp1.width, vp1.height]).drawImage(img, { x: 0, y: 0, width: vp1.width, height: vp1.height });
    onPage?.(++done, pagesWith.length);
  }
  return out.save();
}

async function toJpeg(f: File): Promise<Uint8Array> {
  const bmp = await createImageBitmap(f);
  const c = document.createElement("canvas");
  c.width = bmp.width;
  c.height = bmp.height;
  c.getContext("2d")!.drawImage(bmp, 0, 0);
  const blob = await new Promise<Blob | null>((res) => c.toBlob(res, "image/jpeg", 0.92));
  if (!blob) throw new Error("แปลงรูปไม่สำเร็จ");
  return new Uint8Array(await blob.arrayBuffer());
}

// ── วาดภาพหน้าด้วย pdfjs ──
type PdfJsDoc = Awaited<ReturnType<typeof import("pdfjs-dist")["getDocument"]>["promise"]>;
const jsDocs = new WeakMap<LoadedPdf, Promise<PdfJsDoc>>();

async function jsDoc(src: LoadedPdf): Promise<PdfJsDoc> {
  let d = jsDocs.get(src);
  if (!d) {
    const pdfjs = await import("pdfjs-dist");
    pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
    // pdfjs ย้าย buffer เข้า worker (ของเดิมใช้ต่อไม่ได้) — ส่งสำเนาไป
    d = pdfjs.getDocument({ data: src.bytes.slice() }).promise;
    jsDocs.set(src, d);
  }
  return d;
}

/** ขนาดหน้า (pt) รวมการหมุนที่ฝังมาในไฟล์ — ใช้ตั้งสัดส่วนของภาพย่อก่อนวาดเสร็จ */
export async function pageSize(src: LoadedPdf, page: number): Promise<{ w: number; h: number }> {
  const vp = (await (await jsDoc(src)).getPage(page + 1)).getViewport({ scale: 1 });
  return { w: vp.width, h: vp.height };
}

/** วาดหน้าลง canvas กว้าง widthPx (ภาพย่อ) — คืนตัวยกเลิกสำหรับ effect cleanup */
export function renderThumb(src: LoadedPdf, page: number, canvas: HTMLCanvasElement, widthPx: number): { done: Promise<void>; cancel: () => void } {
  let task: { cancel: () => void } | null = null;
  let cancelled = false;
  const done = (async () => {
    const p = await (await jsDoc(src)).getPage(page + 1);
    if (cancelled) return;
    const vp = p.getViewport({ scale: widthPx / p.getViewport({ scale: 1 }).width });
    canvas.width = Math.round(vp.width);
    canvas.height = Math.round(vp.height);
    const t = p.render({ canvas, canvasContext: canvas.getContext("2d")!, viewport: vp });
    task = t;
    await t.promise;
  })();
  return { done, cancel: () => { cancelled = true; task?.cancel(); } };
}

/** หน้า → รูป ที่ความละเอียด dpi (PDF เป็นรูป) · JPG มีพื้นขาว (หน้าใส ๆ ไม่กลายเป็นดำ) */
export async function pageToImage(src: LoadedPdf, page: number, dpi: number, format: "jpg" | "png"): Promise<Blob> {
  const p = await (await jsDoc(src)).getPage(page + 1);
  const vp = p.getViewport({ scale: dpi / 72 });
  const c = document.createElement("canvas");
  c.width = Math.round(vp.width);
  c.height = Math.round(vp.height);
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, c.width, c.height);
  await p.render({ canvas: c, canvasContext: ctx, viewport: vp }).promise;
  const blob = await new Promise<Blob | null>((res) => c.toBlob(res, format === "png" ? "image/png" : "image/jpeg", 0.9));
  c.width = c.height = 0; // คืนหน่วยความจำของ canvas ใหญ่ทันที
  if (!blob) throw new PdfToolError("แปลงหน้าเป็นรูปไม่สำเร็จ — หน้าอาจใหญ่เกินไป ลองลดความละเอียด");
  return blob;
}

export async function zipFiles(files: readonly { name: string; data: Blob | Uint8Array }[]): Promise<Blob> {
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  for (const f of files) zip.file(f.name, f.data);
  return zip.generateAsync({ type: "blob" });
}

/** ให้เบราว์เซอร์ดาวน์โหลดไฟล์ — สร้าง blob: URL ชั่วคราวแล้วคืนหน่วยความจำ */
export function downloadFile(data: Blob | Uint8Array, name: string, type = "application/pdf") {
  const blob = data instanceof Blob ? data : new Blob([data as BlobPart], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
