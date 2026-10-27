"use client";

import { useEffect, useRef, useState } from "react";
import { Trash2 } from "lucide-react";
import { FileDrop, NameField, PdfLimits, PdfToolNav, SafeNote, SaveButton, SizeWarning, fmtBytes, moveItem, useHandedOffFiles, useReorder } from "@/components/pdf-tools/pdf-parts";
import { downloadFile, imagesToPdf } from "@/lib/pdf-tools/engine";
import { fitImageOnPage, type ImageMargin, type ImageOrient, type ImagePageSize } from "@/lib/pdf-tools/image-fit.pure";
import { isImageFile } from "@/lib/pdf-tools/guess.pure";
import { baseName, outputName } from "@/lib/pdf-tools/file-name.pure";

/**
 * รูปเป็น PDF (/tools/pdf/images) — รูป 1 รูป = 1 หน้า (พอดีรูป หรือ A4) · ตัวอย่างวางรูปด้วยสูตรเดียวกับตอนบันทึก (image-fit.pure.ts)
 * รูปแสดงจาก blob: URL ของไฟล์ในเครื่อง (CSP img-src มี blob: แล้ว) และคืนหน่วยความจำเมื่อเอารูปออก
 */
type Img = { id: number; file: File; url: string; w: number; h: number };

const SIZES: [ImagePageSize, string][] = [["fit", "พอดีรูป"], ["a4", "A4"]];
const ORIENTS: [ImageOrient, string][] = [["auto", "ตามรูป"], ["port", "ตั้ง"], ["land", "นอน"]];
const MARGINS: [ImageMargin, string][] = [["none", "ไม่มี"], ["s", "แคบ"], ["m", "ปกติ"]];

export function ImagesClient() {
  const [imgs, setImgs] = useState<Img[]>([]);
  const [size, setSize] = useState<ImagePageSize>("fit");
  const [orient, setOrient] = useState<ImageOrient>("auto");
  const [margin, setMargin] = useState<ImageMargin>("s");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ tone: "ok" | "err" | "busy"; text: string } | null>(null);
  const seq = useRef(0);
  const urls = useRef(new Set<string>());

  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);

  async function addFiles(files: File[]) {
    const ok = files.filter(isImageFile);
    const bad: string[] = files.filter((f) => !isImageFile(f)).map((f) => f.name);
    const loaded: Img[] = [];
    for (const file of ok) {
      const url = URL.createObjectURL(file);
      try {
        const el = new Image();
        el.src = url;
        await el.decode();
        urls.current.add(url);
        loaded.push({ id: ++seq.current, file, url, w: el.naturalWidth, h: el.naturalHeight });
      } catch {
        URL.revokeObjectURL(url);
        bad.push(file.name);
      }
    }
    setImgs((prev) => [...prev, ...loaded]);
    if (!name && loaded[0]) setName(baseName(loaded[0].file.name));
    setStatus(bad.length ? { tone: "err", text: `เปิดไม่ได้ ${bad.length} ไฟล์ (${bad.join(", ")}) — ใช้ได้เฉพาะ JPG, PNG, WebP · รูป HEIC จาก iPhone ให้ส่งออกเป็น JPG ก่อน` } : null);
  }
  useHandedOffFiles(addFiles);

  function remove(img: Img) {
    URL.revokeObjectURL(img.url);
    urls.current.delete(img.url);
    setImgs((prev) => prev.filter((x) => x.id !== img.id));
  }

  const { itemProps, overIndex } = useReorder(imgs.length, (f, t) => setImgs((prev) => moveItem(prev, f, t)));
  const totalBytes = imgs.reduce((a, x) => a + x.file.size, 0);

  async function save() {
    if (imgs.length === 0) return setStatus({ tone: "err", text: "วางรูปอย่างน้อย 1 รูปก่อน" });
    setBusy(true);
    setStatus({ tone: "busy", text: `กำลังทำ PDF ${imgs.length} หน้า…` });
    try {
      const bytes = await imagesToPdf(imgs.map((x) => x.file), orient, margin, size);
      downloadFile(bytes, outputName(name, "pdf"));
      setStatus({ tone: "ok", text: `บันทึกแล้ว — ${outputName(name, "pdf")} (${imgs.length} หน้า)` });
    } catch (e) {
      setStatus({ tone: "err", text: (e as Error).message || "ทำ PDF ไม่สำเร็จ" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="nxpdf nx-enter">
      <PdfToolNav current="images" />
      <div className="nxpdf-work">
        <section className="nxpdf-desk" aria-label="รูปที่จะทำเป็น PDF">
          {imgs.length === 0 ? (
            <FileDrop accept="image/jpeg,image/png,image/webp" multiple onFiles={addFiles} title="ลากรูปมาวางที่นี่" sub="JPG, PNG หรือ WebP · รูปจากมือถือได้ · 1 รูป = 1 หน้า" />
          ) : (
            <>
              <div className="nxpdf-dh"><h2>รูป 1 รูป = 1 หน้า เรียงตามลำดับนี้</h2><span className="nxpdf-hint">ลาก หรือเลือกแล้วกด Alt + ลูกศร เพื่อเลื่อน</span></div>
              <ol className="nxpdf-pages">
                {imgs.map((im, i) => {
                  const r = fitImageOnPage({ imgW: im.w, imgH: im.h, orient, margin, size });
                  return (
                    <li key={im.id} className={`nxpdf-pg${overIndex === i ? " drop-before" : ""}`} {...itemProps(i)}>
                      <span className="nxpdf-sheet" tabIndex={0} style={{ aspectRatio: `${r.pageW} / ${r.pageH}` }} aria-label={`หน้า ${i + 1}: ${im.file.name}`}>
                        {/* eslint-disable-next-line @next/next/no-img-element -- รูปจากเครื่องผู้ใช้ (blob:) ไม่ผ่านตัวย่อรูปของ Next */}
                        <img className="nxpdf-img" src={im.url} alt="" style={{ left: `${(r.x / r.pageW) * 100}%`, top: `${(r.y / r.pageH) * 100}%`, width: `${(r.w / r.pageW) * 100}%`, height: `${(r.h / r.pageH) * 100}%` }} />
                      </span>
                      <span className="nxpdf-tools">
                        <button type="button" onClick={() => remove(im)} aria-label={`เอารูป ${im.file.name} ออก`}><Trash2 aria-hidden="true" /></button>
                      </span>
                      <span className="nxpdf-cap"><span>{im.file.name} · {fmtBytes(im.file.size)}</span><b>{i + 1}</b></span>
                    </li>
                  );
                })}
              </ol>
              <FileDrop compact accept="image/jpeg,image/png,image/webp" multiple onFiles={addFiles} title="ลากรูปเพิ่มมาวางที่นี่" />
            </>
          )}
        </section>
        <aside className="nxpdf-side" aria-label="ผลลัพธ์">
          <div className="nxpdf-out">
            <p className="k">ได้ไฟล์เดียว</p>
            <p className="v">{imgs.length}<small>{size === "a4" ? "หน้า A4" : "หน้า"}</small></p>
            <p className="d">{imgs.length ? `ราว ${fmtBytes(totalBytes)} (เท่าขนาดรูปเดิม ไม่บีบอัด)` : "ยังไม่มีรูป"}</p>
          </div>
          <SizeWarning bytes={totalBytes} />
          <div className="nxpdf-f">
            <span id="nxpdf-sz">ขนาดหน้า</span>
            <div className="nxpdf-opts" role="group" aria-labelledby="nxpdf-sz">
              {SIZES.map(([k, l]) => <button key={k} type="button" className="nxpdf-opt" aria-pressed={size === k} onClick={() => setSize(k)}>{l}</button>)}
            </div>
            <p className="nxpdf-hint">{size === "fit" ? "หน้ากระดาษเท่ารูป ไม่มีพื้นที่ว่างเกิน — รูปใหญ่ย่อไม่ให้เกิน A4" : "ทุกหน้าเป็น A4 รูปขยาย/ย่อให้เต็มกรอบ — เหมาะกับพิมพ์หรือส่งเป็นเอกสาร"}</p>
          </div>
          {size === "a4" && <div className="nxpdf-f">
            <span id="nxpdf-or">แนวกระดาษ</span>
            <div className="nxpdf-opts" role="group" aria-labelledby="nxpdf-or">
              {ORIENTS.map(([k, l]) => <button key={k} type="button" className="nxpdf-opt" aria-pressed={orient === k} onClick={() => setOrient(k)}>{l}</button>)}
            </div>
          </div>}
          <div className="nxpdf-f">
            <span id="nxpdf-mg">ขอบกระดาษ</span>
            <div className="nxpdf-opts" role="group" aria-labelledby="nxpdf-mg">
              {MARGINS.map(([k, l]) => <button key={k} type="button" className="nxpdf-opt" aria-pressed={margin === k} onClick={() => setMargin(k)}>{l}</button>)}
            </div>
            <p className="nxpdf-hint">รูปไม่ถูกยืดและไม่ตัดขอบ</p>
          </div>
          <NameField id="nxpdf-name" value={name} onChange={setName} ext="pdf" />
          <SaveButton busy={busy} onClick={save} status={status}>บันทึกเป็น PDF</SaveButton>
          <SafeNote />
          <PdfLimits />
        </aside>
      </div>
    </div>
  );
}
