"use client";

import { useState } from "react";
import { NameField, PdfLimits, PdfPageCanvas, PdfToolNav, SafeNote, SaveButton, SinglePdfHeader, fmtBytes, useSinglePdf } from "@/components/pdf-tools/pdf-parts";
import { downloadFile, pageToImage, zipFiles } from "@/lib/pdf-tools/engine";
import { compressPageList, parsePageRange } from "@/lib/pdf-tools/page-range.pure";
import { baseName, outputName, pageFileName } from "@/lib/pdf-tools/file-name.pure";

/** PDF เป็นรูป (/tools/pdf/to-image) — วาดทีละหน้าด้วย pdfjs ที่ความละเอียดที่เลือก · หลายรูปรวมเป็น .zip · ช่องหน้าว่าง = ทุกหน้า */
type Fmt = "jpg" | "png";
const DPIS: [number, string][] = [[150, "150 dpi · ส่งแชต"], [300, "300 dpi · พิมพ์"]];
// ขนาดโดยประมาณต่อหน้า A4 — บอกผู้ใช้ก่อนกด (ค่าจริงขึ้นกับเนื้อหาในหน้า)
const EST_BYTES: Record<Fmt, Record<number, number>> = { jpg: { 150: 260e3, 300: 900e3 }, png: { 150: 800e3, 300: 2.7e6 } };

export function ToImageClient() {
  const [fmt, setFmt] = useState<Fmt>("jpg");
  const [dpi, setDpi] = useState(150);
  const [range, setRange] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ tone: "ok" | "err" | "busy"; text: string } | null>(null);
  const doc = useSinglePdf((pdf) => { setName(baseName(pdf.file.name)); setRange(""); setStatus(null); });
  const total = doc.pdf?.pageCount ?? 0;
  const all = range.trim() === "";
  const r = all ? ({ ok: true, pages: Array.from({ length: total }, (_, i) => i + 1) } as const) : parsePageRange(range, Math.max(1, total));
  const picked = r.ok ? r.pages : [];
  const many = picked.length > 1;

  // คิดจากค่าล่าสุดใน setState · ช่องว่าง (= ทุกหน้า) แตะหน้าแรก = เริ่มเลือกเฉพาะหน้านั้น
  function toggle(n: number) {
    setRange((prev) => {
      const cur = prev.trim() ? parsePageRange(prev, Math.max(1, total)) : null;
      const next = new Set(cur?.ok ? cur.pages : []);
      if (next.has(n)) next.delete(n); else next.add(n);
      return compressPageList([...next]);
    });
  }

  async function save() {
    if (!doc.pdf) return setStatus({ tone: "err", text: "วางไฟล์ PDF ก่อน" });
    if (!r.ok) return setStatus({ tone: "err", text: `แก้ช่วงหน้าก่อน — ${r.error}` });
    setBusy(true);
    try {
      const files = [];
      for (const [i, n] of picked.entries()) {
        setStatus({ tone: "busy", text: `กำลังแปลงหน้า ${n} (${i + 1}/${picked.length})…` });
        files.push({ name: pageFileName(name, n, total, fmt), data: await pageToImage(doc.pdf, n - 1, dpi, fmt) });
      }
      if (many) {
        downloadFile(await zipFiles(files), outputName(name, "zip"), "application/zip");
        setStatus({ tone: "ok", text: `บันทึกแล้ว — ${outputName(name, "zip")} (${files.length} รูป)` });
      } else {
        downloadFile(files[0].data, files[0].name);
        setStatus({ tone: "ok", text: `บันทึกแล้ว — ${files[0].name}` });
      }
    } catch (e) {
      setStatus({ tone: "err", text: (e as Error).message || "แปลงไม่สำเร็จ" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="nxpdf nx-enter">
      <PdfToolNav current="to-image" />
      <div className="nxpdf-work">
        <section className="nxpdf-desk" aria-label="หน้ากระดาษ">
          <SinglePdfHeader state={doc} title="ลากไฟล์ PDF ที่จะแปลงเป็นรูปมาวางที่นี่" hint="แตะหน้าเพื่อเลือก · ไม่เลือก = ทุกหน้า" />
          {doc.pdf && (
            <ol className="nxpdf-pages">
              {Array.from({ length: total }, (_, i) => {
                const on = picked.includes(i + 1);
                return (
                  <li key={i} className={`nxpdf-pg${on ? " sel" : " dim"}`}>
                    <button type="button" className="nxpdf-sheet real" aria-pressed={on} onClick={() => toggle(i + 1)} aria-label={`หน้า ${i + 1}`}>
                      <PdfPageCanvas src={doc.pdf!} page={i} />
                      <span className="nxpdf-check" aria-hidden="true" />
                    </button>
                    <span className="nxpdf-cap"><span>{on ? pageFileName(name, i + 1, total, fmt) : ""}</span><b>{i + 1}</b></span>
                  </li>
                );
              })}
            </ol>
          )}
        </section>
        <aside className="nxpdf-side" aria-label="ผลลัพธ์">
          <div className="nxpdf-out">
            <p className="k">ได้รูป</p>
            <p className="v">{r.ok ? picked.length : "—"}<small>{many ? "รูป ใน .zip" : "รูป"}</small></p>
            <p className="d">{!doc.pdf ? "ยังไม่มีไฟล์" : r.ok ? `ราว ${fmtBytes(EST_BYTES[fmt][dpi] * picked.length)} · ${dpi} dpi` : "แก้ช่วงหน้าก่อน"}</p>
          </div>
          <div className="nxpdf-f">
            <span id="nxpdf-fm">ชนิดไฟล์</span>
            <div className="nxpdf-opts" role="group" aria-labelledby="nxpdf-fm">
              <button type="button" className="nxpdf-opt" aria-pressed={fmt === "jpg"} onClick={() => setFmt("jpg")}>JPG (ไฟล์เล็ก)</button>
              <button type="button" className="nxpdf-opt" aria-pressed={fmt === "png"} onClick={() => setFmt("png")}>PNG (คมกว่า)</button>
            </div>
          </div>
          <div className="nxpdf-f">
            <span id="nxpdf-dp">ความละเอียด</span>
            <div className="nxpdf-opts" role="group" aria-labelledby="nxpdf-dp">
              {DPIS.map(([k, l]) => <button key={k} type="button" className="nxpdf-opt" aria-pressed={dpi === k} onClick={() => setDpi(k)}>{l}</button>)}
            </div>
          </div>
          <label className="nxpdf-f" htmlFor="nxpdf-range">
            <span>หน้าที่ต้องการ</span>
            <input id="nxpdf-range" className="nxpdf-in" value={range} placeholder="ทุกหน้า" onChange={(e) => setRange(e.target.value)} inputMode="numeric" aria-invalid={!r.ok} aria-describedby="nxpdf-range-m" />
            <span id="nxpdf-range-m" className={r.ok ? "nxpdf-hint" : "nxpdf-err"}>{r.ok ? "เว้นว่าง = ทุกหน้า · เช่น 1,3" : r.error}</span>
          </label>
          <NameField id="nxpdf-name" value={name} onChange={setName} ext={many ? "zip" : fmt} />
          <SaveButton busy={busy} onClick={save} status={status}>{many ? "แปลงแล้วบันทึก .zip" : "แปลงแล้วบันทึกรูป"}</SaveButton>
          <SafeNote />
          <PdfLimits />
        </aside>
      </div>
    </div>
  );
}
