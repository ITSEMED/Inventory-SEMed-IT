"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";
import { NameField, PdfLimits, PdfToolNav, SafeNote, SaveButton, SinglePdfHeader, useSinglePdf } from "@/components/pdf-tools/pdf-parts";
import { PlacementEditor } from "@/components/pdf-tools/placement-editor";
import { downloadFile, redactPdf } from "@/lib/pdf-tools/engine";
import type { PlacedBox } from "@/lib/pdf-tools/placement.pure";
import { baseName, outputName } from "@/lib/pdf-tools/file-name.pure";

/**
 * ปิดทับข้อมูล (/tools/pdf/redact) — ลากบนหน้าเพื่อวาดกล่องดำ (ตัวแก้ไขเดียวกับหน้าลายเซ็น)
 * ตอนบันทึก หน้าที่มีกล่องถูกแปลงเป็นรูปแล้วทาดำ (redactPdf ใน engine.ts) ข้อความใต้กล่องจึงหายจริง
 * วาดกล่องดำทับอย่างเดียวไม่ปลอดภัย — ข้อความเดิมยังคัดลอก/ค้นหาได้ (spec ระลอก 1 หัวข้อ PDF)
 */
export function RedactClient() {
  const [page, setPage] = useState(0);
  const [boxes, setBoxes] = useState<PlacedBox[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ tone: "ok" | "err" | "busy"; text: string } | null>(null);
  const doc = useSinglePdf((pdf) => {
    setBoxes([]); setPage(0); setSelected(null); setStatus(null);
    setName(`${baseName(pdf.file.name)}-ปิดข้อมูล`);
  });
  const pagesWith = [...new Set(boxes.map((b) => b.page + 1))].sort((a, b) => a - b);

  async function save() {
    if (!doc.pdf) return setStatus({ tone: "err", text: "วางไฟล์ PDF ก่อน" });
    if (boxes.length === 0) return setStatus({ tone: "err", text: "ยังไม่มีกล่องปิดทับ — ลากบนหน้ากระดาษเพื่อวาด" });
    setBusy(true);
    setStatus({ tone: "busy", text: "กำลังปิดทับ…" });
    try {
      const bytes = await redactPdf(doc.pdf, boxes, 200, (d, t) => setStatus({ tone: "busy", text: `กำลังปิดทับหน้าที่ ${d}/${t}…` }));
      downloadFile(bytes, outputName(name, "pdf"));
      setStatus({ tone: "ok", text: `บันทึกแล้ว — ${outputName(name, "pdf")} (ปิดทับ ${boxes.length} จุด ใน ${pagesWith.length} หน้า)` });
    } catch (e) {
      setStatus({ tone: "err", text: (e as Error).message || "บันทึกไม่สำเร็จ" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="nxpdf nx-enter">
      <PdfToolNav current="redact" />
      <div className="nxpdf-work">
        <section className="nxpdf-desk" aria-label="หน้ากระดาษ">
          <SinglePdfHeader state={doc} title="ลากไฟล์ PDF ที่จะปิดข้อมูลมาวางที่นี่" hint="ลากบนหน้ากระดาษเพื่อวาดกล่อง · ลากกล่องเพื่อย้าย มุมขวาล่างเพื่อย่อขยาย" />
          {doc.pdf && (
            <PlacementEditor
              pdf={doc.pdf}
              page={page}
              onPage={setPage}
              boxes={boxes}
              onChange={setBoxes}
              selected={selected}
              onSelect={setSelected}
              draw
              boxLabel={(b) => `กล่องปิดทับ ${b.id}`}
              renderBox={() => null}
            />
          )}
        </section>
        <aside className="nxpdf-side" aria-label="ผลลัพธ์">
          <div className="nxpdf-out">
            <p className="k">ปิดทับ</p>
            <p className="v">{boxes.length}<small>จุด</small></p>
            <p className="d">{!doc.pdf ? "ยังไม่มีไฟล์" : pagesWith.length ? `ใน ${pagesWith.length} หน้า (หน้า ${pagesWith.join(", ")})` : "ยังไม่มีกล่อง"}</p>
          </div>
          <div className="nx-banner nxpdf-warn">
            <span>หน้าที่มีกล่อง{pagesWith.length ? ` (หน้า ${pagesWith.join(", ")})` : ""} จะถูกแปลงเป็นรูป — ข้อความใต้กล่องถูกลบออกจริง คัดลอกหรือค้นหาไม่ได้ และค้นหาข้อความอื่นในหน้านั้นไม่ได้ด้วย · หน้าอื่นคงเดิม</span>
          </div>
          {selected != null && boxes.some((b) => b.id === selected) && (
            <button type="button" className="nx-chip" onClick={() => { setBoxes((p) => p.filter((b) => b.id !== selected)); setSelected(null); }}><Trash2 aria-hidden="true" />ลบกล่องที่เลือก</button>
          )}
          <NameField id="nxpdf-name" value={name} onChange={setName} ext="pdf" />
          <SaveButton busy={busy} onClick={save} status={status}>ปิดทับแล้วบันทึก PDF</SaveButton>
          <SafeNote />
          <PdfLimits />
        </aside>
      </div>
    </div>
  );
}
