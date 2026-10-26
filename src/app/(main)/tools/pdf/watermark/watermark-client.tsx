"use client";

import { useState } from "react";
import { NameField, PdfLimits, PdfPageCanvas, PdfToolNav, SafeNote, SaveButton, SinglePdfHeader, useSinglePdf } from "@/components/pdf-tools/pdf-parts";
import { addMarks, downloadFile } from "@/lib/pdf-tools/engine";
import { pageNumberText, type MarkOptions, type WmPos, type WmSize } from "@/lib/pdf-tools/watermark.pure";
import { baseName, outputName } from "@/lib/pdf-tools/file-name.pure";

/**
 * ลายน้ำ + เลขหน้า (/tools/pdf/watermark) — ภาพตัวอย่างเป็น HTML ทับภาพหน้าจริง (หน่วย cqi ของกระดาษ)
 * ขนาดและตำแหน่งตอนบันทึกมาจาก watermark.pure.ts ที่ใช้สัดส่วนชุดเดียวกัน · ฟอนต์ Sarabun ทั้งตัวอย่างและไฟล์จริง
 */
const PRESETS = ["สำเนา", "ใช้ภายในเท่านั้น", "ยกเลิก"];
const POS: [WmPos, string][] = [["diag", "กลางเฉียง"], ["corner", "มุมบนขวา"]];
const SIZES: [WmSize, string][] = [["s", "เล็ก"], ["m", "กลาง"], ["l", "ใหญ่"]];
const PREVIEW_MINI = 8; // ภาพย่อด้านล่างแสดงไม่เกินนี้ (ไฟล์ 40 หน้าไม่ต้องวาดทั้งหมด — ทุกหน้าได้แบบเดียวกัน)

const DEFAULTS: MarkOptions = { text: "สำเนา", pos: "diag", size: "l", alpha: 20, num: true, numFmt: "full", numPos: "br", skipFirst: false, header: "" };

function Overlay({ o, index, total }: { o: MarkOptions; index: number; total: number }) {
  const skip = o.skipFirst && index === 0;
  return (
    <span className="nxpdf-wm" aria-hidden="true">
      {o.header.trim() && !skip && <span className="nxpdf-wm-head">{o.header.trim()}</span>}
      {o.text.trim() && <span className={`nxpdf-wm-text ${o.pos} s-${o.size}`} style={{ opacity: o.alpha / 100 }}>{o.text.trim()}</span>}
      {o.num && !skip && <span className={`nxpdf-wm-num ${o.numPos}`}>{pageNumberText(o.numFmt, index + 1, total)}</span>}
    </span>
  );
}

export function WatermarkClient() {
  const [o, setO] = useState<MarkOptions>(DEFAULTS);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ tone: "ok" | "err" | "busy"; text: string } | null>(null);
  const doc = useSinglePdf((pdf) => { setName(`${baseName(pdf.file.name)}-${o.text.trim() || "เลขหน้า"}`); setStatus(null); });
  const set = <K extends keyof MarkOptions>(k: K, v: MarkOptions[K]) => setO((prev) => ({ ...prev, [k]: v }));
  const total = doc.pdf?.pageCount ?? 0;
  const summary = [o.text.trim() && `ลายน้ำ "${o.text.trim()}"`, o.num && "เลขหน้า", o.header.trim() && "หัวกระดาษ"].filter(Boolean).join(" · ");

  async function save() {
    if (!doc.pdf) return setStatus({ tone: "err", text: "วางไฟล์ PDF ก่อน" });
    if (!summary) return setStatus({ tone: "err", text: "ยังไม่ได้เลือกว่าจะใส่อะไร — พิมพ์ลายน้ำ เปิดเลขหน้า หรือใส่หัวกระดาษ" });
    setBusy(true);
    setStatus({ tone: "busy", text: `กำลังใส่ ${total} หน้า…` });
    try {
      downloadFile(await addMarks(doc.pdf, o), outputName(name, "pdf"));
      setStatus({ tone: "ok", text: `บันทึกแล้ว — ${outputName(name, "pdf")} (${total} หน้า)` });
    } catch (e) {
      setStatus({ tone: "err", text: (e as Error).message || "บันทึกไม่สำเร็จ" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="nxpdf nx-enter">
      <PdfToolNav current="watermark" />
      <div className="nxpdf-work">
        <section className="nxpdf-desk" aria-label="ตัวอย่าง">
          <SinglePdfHeader state={doc} title="ลากไฟล์ PDF ที่จะใส่ลายน้ำมาวางที่นี่" hint="ตัวอย่างหน้าแรก — ทุกหน้าได้แบบเดียวกัน" />
          {doc.pdf && (
            <>
              <div className="nxpdf-big">
                <span className="nxpdf-sheet nxpdf-bigsheet real" role="img" aria-label={`ตัวอย่างหน้า 1 — ${summary || "ยังไม่ได้ใส่อะไร"}`}>
                  <PdfPageCanvas src={doc.pdf} page={0} />
                  <Overlay o={o} index={0} total={total} />
                </span>
              </div>
              <ol className="nxpdf-pages nxpdf-mini">
                {Array.from({ length: Math.min(total, PREVIEW_MINI) }, (_, i) => (
                  <li key={i} className="nxpdf-pg">
                    <span className="nxpdf-sheet nxpdf-static real" role="img" aria-label={`หน้า ${i + 1}`}>
                      <PdfPageCanvas src={doc.pdf!} page={i} />
                      <Overlay o={o} index={i} total={total} />
                    </span>
                    <span className="nxpdf-cap"><span /><b>{i + 1}</b></span>
                  </li>
                ))}
              </ol>
              {total > PREVIEW_MINI && <p className="nxpdf-hint">แสดง {PREVIEW_MINI} หน้าแรก — อีก {total - PREVIEW_MINI} หน้าได้แบบเดียวกัน</p>}
            </>
          )}
        </section>
        <aside className="nxpdf-side" aria-label="ตั้งค่าและบันทึก">
          <div className="nxpdf-out">
            <p className="k">ใส่ทุกหน้า</p>
            <p className="v">{total}<small>หน้า</small></p>
            <p className="d">{summary || "ยังไม่ได้ใส่อะไร"}</p>
          </div>
          <div className="nxpdf-f">
            <span id="nxpdf-wm-l">ลายน้ำ</span>
            <div className="nxpdf-opts" role="group" aria-label="ลายน้ำสำเร็จรูป">
              {PRESETS.map((t) => <button key={t} type="button" className="nxpdf-opt" aria-pressed={o.text === t} onClick={() => set("text", t)}>{t}</button>)}
            </div>
            <input className="nxpdf-in" value={o.text} maxLength={40} onChange={(e) => set("text", e.target.value)} placeholder="หรือพิมพ์เอง — เว้นว่าง = ไม่ใส่ลายน้ำ" aria-labelledby="nxpdf-wm-l" />
          </div>
          <div className="nxpdf-f">
            <span id="nxpdf-wp">ตำแหน่ง · ขนาด</span>
            <div className="nxpdf-opts" role="group" aria-labelledby="nxpdf-wp">
              {POS.map(([k, l]) => <button key={k} type="button" className="nxpdf-opt" aria-pressed={o.pos === k} onClick={() => set("pos", k)}>{l}</button>)}
              {SIZES.map(([k, l]) => <button key={k} type="button" className="nxpdf-opt" aria-pressed={o.size === k} onClick={() => set("size", k)}>{l}</button>)}
            </div>
          </div>
          <label className="nxpdf-f" htmlFor="nxpdf-alpha">
            <span>ความเข้ม {o.alpha}%</span>
            <input id="nxpdf-alpha" type="range" className="nxpdf-range" min={5} max={60} step={5} value={o.alpha} onChange={(e) => set("alpha", Number(e.target.value))} />
          </label>
          <div className="nxpdf-f">
            <span id="nxpdf-nm">เลขหน้า</span>
            <div className="nxpdf-opts" role="group" aria-labelledby="nxpdf-nm">
              <button type="button" className="nxpdf-opt" aria-pressed={o.num} onClick={() => set("num", !o.num)}>{o.num ? "ใส่เลขหน้า" : "ไม่ใส่"}</button>
              {o.num && (
                <>
                  <button type="button" className="nxpdf-opt" aria-pressed={o.numFmt === "full"} onClick={() => set("numFmt", "full")}>{`หน้า 1/${total || "N"}`}</button>
                  <button type="button" className="nxpdf-opt" aria-pressed={o.numFmt === "n"} onClick={() => set("numFmt", "n")}>1</button>
                  <button type="button" className="nxpdf-opt" aria-pressed={o.numPos === "bc"} onClick={() => set("numPos", "bc")}>ล่างกลาง</button>
                  <button type="button" className="nxpdf-opt" aria-pressed={o.numPos === "br"} onClick={() => set("numPos", "br")}>ล่างขวา</button>
                </>
              )}
              <button type="button" className="nxpdf-opt" aria-pressed={o.skipFirst} onClick={() => set("skipFirst", !o.skipFirst)}>ข้ามหน้าแรก</button>
            </div>
            <p className="nxpdf-hint">ข้ามหน้าแรก = หน้าปกไม่มีเลขหน้าและหัวกระดาษ (ลายน้ำยังใส่)</p>
          </div>
          <label className="nxpdf-f" htmlFor="nxpdf-head">
            <span>หัวกระดาษ (ถ้ามี)</span>
            <input id="nxpdf-head" className="nxpdf-in" value={o.header} maxLength={80} onChange={(e) => set("header", e.target.value)} placeholder="เช่น เลขที่ใบขอซื้อ PR2569-0142" />
          </label>
          <NameField id="nxpdf-name" value={name} onChange={setName} ext="pdf" />
          <SaveButton busy={busy} onClick={save} status={status}>ใส่แล้วบันทึก PDF</SaveButton>
          <SafeNote />
          <PdfLimits />
        </aside>
      </div>
    </div>
  );
}
