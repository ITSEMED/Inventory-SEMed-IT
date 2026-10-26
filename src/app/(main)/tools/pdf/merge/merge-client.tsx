"use client";

import { useRef, useState } from "react";
import { ArrowDown, ArrowUp, X } from "lucide-react";
import { FileDrop, NameField, PdfLimits, PdfPageCanvas, PdfToolNav, SafeNote, SaveButton, SizeWarning, fmtBytes, moveItem, useHandedOffFiles, useReorder } from "@/components/pdf-tools/pdf-parts";
import { buildPdf, downloadFile, loadPdf, type LoadedPdf } from "@/lib/pdf-tools/engine";
import { isPdfFile } from "@/lib/pdf-tools/guess.pure";
import { baseName, outputName } from "@/lib/pdf-tools/file-name.pure";

/** รวมไฟล์ (/tools/pdf/merge) — เรียงไฟล์ด้วยปุ่มขึ้น/ลง ลาก หรือ Alt+ลูกศร แล้วรวมตามลำดับนั้น */
type Item = { id: number; file: File; pdf?: LoadedPdf; error?: string };

export function MergeClient() {
  const [items, setItems] = useState<Item[]>([]);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ tone: "ok" | "err" | "busy"; text: string } | null>(null);
  const seq = useRef(0);

  async function addFiles(files: File[]) {
    const pdfs = files.filter(isPdfFile);
    const added = pdfs.map((file) => ({ id: ++seq.current, file }));
    setItems((prev) => [...prev, ...added]);
    if (!name && added[0]) setName(`${baseName(added[0].file.name)}-รวม`);
    setStatus(pdfs.length < files.length ? { tone: "err", text: `ข้ามไฟล์ที่ไม่ใช่ PDF ${files.length - pdfs.length} ไฟล์ — รูปใช้หน้า "รูปเป็น PDF"` } : null);
    for (const it of added) {
      try {
        const pdf = await loadPdf(it.file);
        setItems((prev) => prev.map((x) => (x.id === it.id ? { ...x, pdf } : x)));
      } catch (e) {
        setItems((prev) => prev.map((x) => (x.id === it.id ? { ...x, error: (e as Error).message } : x)));
      }
    }
  }
  useHandedOffFiles(addFiles);

  const ready = items.filter((x) => x.pdf);
  const totalPages = ready.reduce((a, x) => a + x.pdf!.pageCount, 0);
  const totalBytes = items.reduce((a, x) => a + x.file.size, 0);
  const { itemProps, overIndex } = useReorder(items.length, (f, t) => setItems((prev) => moveItem(prev, f, t)));

  async function save() {
    if (ready.length < 2) return setStatus({ tone: "err", text: "วางไฟล์ PDF ที่เปิดได้อย่างน้อย 2 ไฟล์ก่อน" });
    if (items.some((x) => !x.pdf && !x.error)) return setStatus({ tone: "err", text: "รอให้ทุกไฟล์เปิดเสร็จก่อน" });
    setBusy(true);
    setStatus({ tone: "busy", text: `กำลังรวม ${totalPages} หน้า…` });
    try {
      const plan = ready.flatMap((x, src) => Array.from({ length: x.pdf!.pageCount }, (_, page) => ({ src, page, rotate: 0 })));
      const bytes = await buildPdf(ready.map((x) => x.pdf!), plan);
      downloadFile(bytes, outputName(name, "pdf"));
      setStatus({ tone: "ok", text: `บันทึกแล้ว — ${outputName(name, "pdf")} (${totalPages} หน้า)` });
    } catch (e) {
      setStatus({ tone: "err", text: (e as Error).message || "รวมไฟล์ไม่สำเร็จ" });
    } finally {
      setBusy(false);
    }
  }

  // หน้าแรกของแต่ละไฟล์ในไฟล์ผลลัพธ์ (เริ่ม 1) — ไฟล์ที่ยังเปิดไม่เสร็จหรือเปิดไม่ได้ไม่กินเลขหน้า
  const firstPage: number[] = [];
  items.reduce((n, it, i) => { firstPage[i] = n + 1; return n + (it.pdf?.pageCount ?? 0); }, 0);
  return (
    <div className="nxpdf nx-enter">
      <PdfToolNav current="merge" />
      <div className="nxpdf-work">
        <section className="nxpdf-desk" aria-label="ไฟล์ที่จะรวม">
          {items.length === 0 ? (
            <FileDrop accept="application/pdf" multiple onFiles={addFiles} title="ลากไฟล์ PDF ที่จะรวมมาวางที่นี่" sub="วางทีละหลายไฟล์ได้ แล้วเรียงลำดับทีหลัง" />
          ) : (
            <>
              <div className="nxpdf-dh"><h2>ไฟล์ที่จะรวม เรียงตามลำดับนี้</h2><span className="nxpdf-hint">ลาก หรือเลือกแล้วกด Alt + ลูกศร เพื่อเลื่อน</span></div>
              <ol className="nxpdf-files">
                {items.map((it, i) => (
                  <li key={it.id} className={`nxpdf-file${overIndex === i ? " drop-before" : ""}`} data-c={i % 4} {...itemProps(i)}>
                    <i aria-hidden="true" />
                    <span tabIndex={0} aria-label={`${it.file.name} ลำดับที่ ${i + 1}`}>
                      <b>{it.file.name}</b>
                      <small>{it.error ? <span className="nxpdf-err">{it.error}</span> : it.pdf ? `${it.pdf.pageCount} หน้า · ${fmtBytes(it.file.size)}` : "กำลังเปิด…"}</small>
                    </span>
                    <span className="n">{it.pdf ? `หน้า ${firstPage[i]}–${firstPage[i] + it.pdf.pageCount - 1}` : ""}</span>
                    <span className="nxpdf-mv">
                      <button type="button" className="nxpdf-ib" disabled={i === 0} onClick={() => setItems((p) => moveItem(p, i, i - 1))} aria-label={`เลื่อน ${it.file.name} ขึ้น`}><ArrowUp aria-hidden="true" /></button>
                      <button type="button" className="nxpdf-ib" disabled={i === items.length - 1} onClick={() => setItems((p) => moveItem(p, i, i + 1))} aria-label={`เลื่อน ${it.file.name} ลง`}><ArrowDown aria-hidden="true" /></button>
                    </span>
                    <button type="button" className="nxpdf-ib del" onClick={() => setItems((p) => p.filter((x) => x.id !== it.id))} aria-label={`เอา ${it.file.name} ออก`}><X aria-hidden="true" /></button>
                  </li>
                ))}
              </ol>
              <FileDrop compact accept="application/pdf" multiple onFiles={addFiles} title="ลากไฟล์เพิ่มมาวางที่นี่" />
              {ready.length > 0 && (
                <>
                  <h2>หน้าในไฟล์ที่ได้</h2>
                  <ol className="nxpdf-pages">
                    {items.flatMap((it, fi) =>
                      it.pdf
                        ? Array.from({ length: it.pdf.pageCount }, (_, p) => (
                            <li key={`${it.id}-${p}`} className="nxpdf-pg">
                              <span className="nxpdf-sheet real" data-c={fi % 4} role="img" aria-label={`หน้า ${firstPage[fi] + p} จาก ${it.file.name}`}>
                                <PdfPageCanvas src={it.pdf!} page={p} />
                              </span>
                              <span className="nxpdf-cap"><span>{it.file.name}</span><b>{firstPage[fi] + p}</b></span>
                            </li>
                          ))
                        : [],
                    )}
                  </ol>
                </>
              )}
            </>
          )}
        </section>
        <aside className="nxpdf-side" aria-label="ผลลัพธ์">
          <div className="nxpdf-out">
            <p className="k">ได้ไฟล์เดียว</p>
            <p className="v">{totalPages}<small>หน้า</small></p>
            <p className="d">{ready.length ? `จาก ${ready.length} ไฟล์ · ราว ${fmtBytes(totalBytes)}` : "ยังไม่มีไฟล์"}</p>
          </div>
          <SizeWarning bytes={totalBytes} />
          <NameField id="nxpdf-name" value={name} onChange={setName} ext="pdf" />
          <SaveButton busy={busy} onClick={save} status={status}>รวมแล้วบันทึก PDF</SaveButton>
          <SafeNote />
          <PdfLimits />
        </aside>
      </div>
    </div>
  );
}
