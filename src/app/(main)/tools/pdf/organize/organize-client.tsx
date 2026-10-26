"use client";

import { useState } from "react";
import { RotateCw, Trash2 } from "lucide-react";
import { NameField, PdfLimits, PdfPageCanvas, PdfToolNav, SafeNote, SaveButton, SinglePdfHeader, moveItem, useReorder, useSinglePdf } from "@/components/pdf-tools/pdf-parts";
import { buildPdf, downloadFile } from "@/lib/pdf-tools/engine";
import { baseName, outputName } from "@/lib/pdf-tools/file-name.pure";

/** จัดหน้า (/tools/pdf/organize) — แตะเพื่อเลือกหลายหน้า · ลากหรือ Alt+ลูกศรเพื่อสลับ · หมุน/ลบทีละหน้าหรือทั้งชุดที่เลือก */
type Pg = { id: number; page: number; rot: number };

export function OrganizeClient() {
  const [pages, setPages] = useState<Pg[]>([]);
  const [sel, setSel] = useState<Set<number>>(new Set());
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ tone: "ok" | "err" | "busy"; text: string } | null>(null);
  const doc = useSinglePdf((pdf) => {
    setPages(Array.from({ length: pdf.pageCount }, (_, i) => ({ id: i + 1, page: i, rot: 0 })));
    setSel(new Set());
    setName(`${baseName(pdf.file.name)}-จัดหน้า`);
    setStatus(null);
  });
  const { itemProps, overIndex } = useReorder(pages.length, (f, t) => setPages((prev) => moveItem(prev, f, t)));

  const toggle = (id: number) => setSel((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const rotate = (ids: Set<number>) => setPages((prev) => prev.map((p) => (ids.has(p.id) ? { ...p, rot: (p.rot + 90) % 360 } : p)));
  const remove = (ids: Set<number>) => { setPages((prev) => prev.filter((p) => !ids.has(p.id))); setSel(new Set()); };

  const total = doc.pdf?.pageCount ?? 0;
  const removed = total - pages.length;
  const rotated = pages.filter((p) => p.rot).length;
  // สลับลำดับ = มีหน้าที่มาก่อนหน้าเดิมที่เลขน้อยกว่า (นับถูกแม้มีการลบหน้า)
  const moved = pages.some((p, i) => i > 0 && pages[i - 1].page > p.page);
  const summary = !doc.pdf ? "ยังไม่มีไฟล์" : [removed && `ลบ ${removed} หน้า`, rotated && `หมุน ${rotated} หน้า`, moved && "สลับลำดับแล้ว"].filter(Boolean).join(" · ") || "ยังไม่ได้แก้อะไร";

  async function save() {
    if (!doc.pdf) return setStatus({ tone: "err", text: "วางไฟล์ PDF ก่อน" });
    if (pages.length === 0) return setStatus({ tone: "err", text: "ลบจนไม่เหลือหน้าแล้ว — เหลืออย่างน้อย 1 หน้า" });
    setBusy(true);
    setStatus({ tone: "busy", text: "กำลังจัดหน้า…" });
    try {
      const bytes = await buildPdf([doc.pdf], pages.map((p) => ({ src: 0, page: p.page, rotate: p.rot })));
      downloadFile(bytes, outputName(name, "pdf"));
      setStatus({ tone: "ok", text: `บันทึกแล้ว — ${outputName(name, "pdf")} (${pages.length} หน้า)` });
    } catch (e) {
      setStatus({ tone: "err", text: (e as Error).message || "บันทึกไม่สำเร็จ" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="nxpdf nx-enter">
      <PdfToolNav current="organize" />
      <div className="nxpdf-work">
        <section className="nxpdf-desk" aria-label="หน้ากระดาษ">
          <SinglePdfHeader state={doc} title="ลากไฟล์ PDF ที่จะจัดหน้ามาวางที่นี่" hint="แตะเพื่อเลือกหลายหน้า · ลากหรือ Alt + ลูกศรเพื่อสลับ" />
          {doc.pdf && sel.size > 0 && (
            <div className="nxpdf-selbar" role="toolbar" aria-label="หน้าที่เลือก">
              <span>เลือก {sel.size} หน้า</span>
              <button type="button" onClick={() => rotate(sel)}>หมุน 90°</button>
              <button type="button" onClick={() => remove(sel)}>ลบ</button>
              <button type="button" onClick={() => setSel(new Set())}>ยกเลิกเลือก</button>
            </div>
          )}
          {doc.pdf && (
            <ol className="nxpdf-pages">
              {pages.map((p, i) => (
                <li key={p.id} className={["nxpdf-pg", sel.has(p.id) ? "sel" : "", overIndex === i ? "drop-before" : ""].filter(Boolean).join(" ")} {...itemProps(i)}>
                  <button type="button" className="nxpdf-sheet real" aria-pressed={sel.has(p.id)} onClick={() => toggle(p.id)} aria-label={`หน้า ${i + 1}${p.page !== i ? ` (เดิมหน้า ${p.page + 1})` : ""}${p.rot ? ` หมุน ${p.rot}°` : ""}`}>
                    <PdfPageCanvas src={doc.pdf!} page={p.page} rotate={p.rot} />
                    <span className="nxpdf-check" aria-hidden="true" />
                  </button>
                  <span className="nxpdf-tools">
                    <button type="button" onClick={() => rotate(new Set([p.id]))} aria-label={`หมุนหน้า ${i + 1}`}><RotateCw aria-hidden="true" /></button>
                    <button type="button" onClick={() => remove(new Set([p.id]))} aria-label={`ลบหน้า ${i + 1}`}><Trash2 aria-hidden="true" /></button>
                  </span>
                  <span className="nxpdf-cap"><span>{[p.page !== i && `เดิมหน้า ${p.page + 1}`, p.rot && `${p.rot}°`].filter(Boolean).join(" · ")}</span><b>{i + 1}</b></span>
                </li>
              ))}
            </ol>
          )}
        </section>
        <aside className="nxpdf-side" aria-label="ผลลัพธ์">
          <div className="nxpdf-out">
            <p className="k">ไฟล์ที่จะได้</p>
            <p className="v">{pages.length}<small>หน้า</small></p>
            <p className="d">{doc.pdf ? `เดิม ${total} หน้า · ${summary}` : summary}</p>
          </div>
          <NameField id="nxpdf-name" value={name} onChange={setName} ext="pdf" />
          <SaveButton busy={busy} onClick={save} status={status}>บันทึก PDF ที่จัดแล้ว</SaveButton>
          <SafeNote />
          <PdfLimits />
        </aside>
      </div>
    </div>
  );
}
