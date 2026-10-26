"use client";

import { useState } from "react";
import { NameField, PdfLimits, PdfPageCanvas, PdfToolNav, SafeNote, SaveButton, SinglePdfHeader, useSinglePdf } from "@/components/pdf-tools/pdf-parts";
import { buildPdf, downloadFile, zipFiles } from "@/lib/pdf-tools/engine";
import { compressPageList, parsePageRange } from "@/lib/pdf-tools/page-range.pure";
import { baseName, outputName, pageFileName } from "@/lib/pdf-tools/file-name.pure";

/** แยก / ดึงหน้า (/tools/pdf/split) — พิมพ์ช่วงหน้าหรือแตะหน้าเพื่อเลือก · หรือแยกทุกหน้าเป็นไฟล์ละหน้าใน .zip */
export function SplitClient() {
  const [mode, setMode] = useState<"one" | "each">("one");
  const [range, setRange] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ tone: "ok" | "err" | "busy"; text: string } | null>(null);
  const doc = useSinglePdf((pdf) => {
    setRange("1");
    setName(`${baseName(pdf.file.name)}-แยก`);
    setStatus(null);
  });
  const total = doc.pdf?.pageCount ?? 0;
  const each = mode === "each";
  const r = parsePageRange(range, Math.max(1, total));
  const picked = new Set(r.ok ? r.pages : []);

  // คิดจากค่าล่าสุดใน setState (แตะหลายหน้าติดกันก่อน React วาดใหม่ต้องไม่ทับกัน)
  function toggle(n: number) {
    if (each) return;
    setRange((prev) => {
      const cur = parsePageRange(prev, Math.max(1, total));
      const next = new Set(cur.ok ? cur.pages : []);
      if (next.has(n)) next.delete(n); else next.add(n);
      return compressPageList([...next]);
    });
  }

  async function save() {
    if (!doc.pdf) return setStatus({ tone: "err", text: "วางไฟล์ PDF ก่อน" });
    if (!each && !r.ok) return setStatus({ tone: "err", text: `แก้ช่วงหน้าก่อน — ${r.error}` });
    setBusy(true);
    try {
      if (each) {
        const files = [];
        for (let p = 0; p < total; p++) {
          setStatus({ tone: "busy", text: `กำลังแยกหน้า ${p + 1}/${total}…` });
          files.push({ name: pageFileName(name, p + 1, total, "pdf"), data: await buildPdf([doc.pdf], [{ src: 0, page: p, rotate: 0 }]) });
        }
        downloadFile(await zipFiles(files), outputName(name, "zip"), "application/zip");
        setStatus({ tone: "ok", text: `บันทึกแล้ว — ${outputName(name, "zip")} (${total} ไฟล์)` });
      } else {
        setStatus({ tone: "busy", text: "กำลังทำไฟล์…" });
        const bytes = await buildPdf([doc.pdf], (r.ok ? r.pages : []).map((n) => ({ src: 0, page: n - 1, rotate: 0 })));
        downloadFile(bytes, outputName(name, "pdf"));
        setStatus({ tone: "ok", text: `บันทึกแล้ว — ${outputName(name, "pdf")} (${picked.size} หน้า)` });
      }
    } catch (e) {
      setStatus({ tone: "err", text: (e as Error).message || "บันทึกไม่สำเร็จ" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="nxpdf nx-enter">
      <PdfToolNav current="split" />
      <div className="nxpdf-work">
        <section className="nxpdf-desk" aria-label="หน้ากระดาษ">
          <SinglePdfHeader state={doc} title="ลากไฟล์ PDF ที่จะแยกมาวางที่นี่" hint={each ? undefined : "แตะหน้าเพื่อเพิ่ม/เอาออกจากช่วง"} />
          {doc.pdf && (
            <ol className="nxpdf-pages">
              {Array.from({ length: total }, (_, i) => {
                const on = each || picked.has(i + 1);
                return (
                  <li key={i} className={`nxpdf-pg${on ? " sel" : r.ok ? " dim" : ""}`}>
                    <button type="button" className="nxpdf-sheet real" aria-pressed={on} onClick={() => toggle(i + 1)} aria-label={`หน้า ${i + 1}`}>
                      <PdfPageCanvas src={doc.pdf!} page={i} />
                      <span className="nxpdf-check" aria-hidden="true" />
                    </button>
                    <span className="nxpdf-cap"><span /><b>{i + 1}</b></span>
                  </li>
                );
              })}
            </ol>
          )}
        </section>
        <aside className="nxpdf-side" aria-label="ผลลัพธ์">
          <div className="nxpdf-out">
            <p className="k">{each ? "ได้ไฟล์ละหน้า" : "ได้ไฟล์เดียว"}</p>
            <p className="v">{each ? total : r.ok ? picked.size : "—"}<small>{each ? "ไฟล์ ใน .zip" : "หน้า"}</small></p>
            <p className="d">{!doc.pdf ? "ยังไม่มีไฟล์" : each ? `ชื่อไฟล์ต่อท้ายด้วยเลขหน้า เช่น …-p${String(1).padStart(Math.max(2, String(total).length), "0")}.pdf` : r.ok ? `หน้า ${compressPageList(r.pages)}` : "แก้ช่วงหน้าก่อน"}</p>
          </div>
          <div className="nxpdf-f">
            <span id="nxpdf-md">ต้องการ</span>
            <div className="nxpdf-opts" role="group" aria-labelledby="nxpdf-md">
              <button type="button" className="nxpdf-opt" aria-pressed={!each} onClick={() => setMode("one")}>เฉพาะหน้าที่เลือก</button>
              <button type="button" className="nxpdf-opt" aria-pressed={each} onClick={() => setMode("each")}>แยกทุกหน้า</button>
            </div>
          </div>
          {!each && (
            <label className="nxpdf-f" htmlFor="nxpdf-range">
              <span>หน้าที่ต้องการ</span>
              <input id="nxpdf-range" className="nxpdf-in" value={range} onChange={(e) => setRange(e.target.value)} inputMode="numeric" aria-invalid={!!doc.pdf && !r.ok} aria-describedby="nxpdf-range-m" />
              <span id="nxpdf-range-m" className={doc.pdf && !r.ok ? "nxpdf-err" : "nxpdf-hint"}>{doc.pdf && !r.ok ? r.error : "เช่น 1-3,5 · ใช้ขีดสำหรับช่วง จุลภาคคั่นหลายช่วง"}</span>
            </label>
          )}
          <NameField id="nxpdf-name" value={name} onChange={setName} ext={each ? "zip" : "pdf"} />
          <SaveButton busy={busy} onClick={save} status={status}>{each ? "แยกแล้วบันทึก .zip" : "บันทึกหน้าที่เลือก"}</SaveButton>
          <SafeNote />
          <PdfLimits />
        </aside>
      </div>
    </div>
  );
}
