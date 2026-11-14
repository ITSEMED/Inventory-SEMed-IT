"use client";

import { useState } from "react";
import Link from "@/components/ui/link";
import { useRouter } from "next/navigation";
import { FileDrop, PDF_TOOL_ICONS } from "@/components/pdf-tools/pdf-parts";
import { PDF_TOOLS, PDF_TOOL_GROUPS, pdfToolHref, type PdfToolKey } from "@/lib/pdf-tools/tools";
import { guessTool, isPdfFile } from "@/lib/pdf-tools/guess.pure";
import { handOffFiles } from "@/lib/pdf-tools/handoff";

/**
 * หน้ารวม /tools/pdf — พื้นที่วางไฟล์ที่ดูไฟล์แล้วแนะนำเครื่องมือ (guess.pure.ts) + รายการเครื่องมือตามกลุ่ม
 * กด "เปิด…" แล้วไฟล์ที่วางไว้ตามไปหน้าเครื่องมือ (handoff.ts) ไม่ต้องเลือกไฟล์ซ้ำ
 */
export function PdfHubClient() {
  const router = useRouter();
  const [dropped, setDropped] = useState<{ files: File[]; tool: PdfToolKey | null } | null>(null);

  function onFiles(files: File[]) {
    setDropped({ files, tool: guessTool(files) });
  }
  function open(tool: PdfToolKey) {
    if (dropped) handOffFiles(dropped.files);
    router.push(pdfToolHref(tool));
  }

  const pdfs = dropped?.files.filter(isPdfFile).length ?? 0;
  const found = dropped
    ? dropped.tool === "images" ? `เจอรูป ${dropped.files.length} รูป`
      : dropped.tool === "merge" ? `เจอ PDF ${pdfs} ไฟล์`
      : dropped.tool === "organize" ? "เจอ PDF 1 ไฟล์"
      : `เจอไฟล์ ${dropped.files.length} ไฟล์`
    : "";
  const why = dropped?.tool === "images" ? "รูปภาพ — ทำเป็น PDF หน้าละรูป"
    : dropped?.tool === "merge" ? "หลายไฟล์ PDF — น่าจะอยากรวมเป็นไฟล์เดียว"
    : dropped?.tool === "organize" ? "ไฟล์เดียว — จัดหน้า หรือจะดึงบางหน้าออก / แปลงเป็นรูปก็ได้"
    : "มีทั้ง PDF และรูปปนกัน หรือเป็นไฟล์ชนิดที่ไม่รองรับ — เลือกเครื่องมือจากรายการด้านล่าง";

  return (
    <div className="nxpdf nx-enter">
      <FileDrop
        accept="application/pdf,image/jpeg,image/png,image/webp"
        multiple
        onFiles={onFiles}
        title="ลากไฟล์ PDF หรือรูปมาวางที่นี่"
        sub="ระบบดูจากไฟล์ที่วางแล้วพาไปเครื่องมือที่น่าจะใช้ — หรือเลือกเครื่องมือจากรายการด้านล่างเอง"
      />
      {dropped && (
        <div className="nxpdf-guess" role="status" style={{ justifySelf: "center" }}>
          <span><b>{found}</b><small>{why}</small></span>
          {dropped.tool && (
            <span className="nxpdf-opts">
              <button type="button" className="nx-chip" onClick={() => open(dropped.tool!)}>เปิด{PDF_TOOLS.find((t) => t.key === dropped.tool)?.name} →</button>
              {dropped.tool === "organize" && <button type="button" className="nx-chip" onClick={() => open("split")}>แยก / ดึงหน้า →</button>}
            </span>
          )}
        </div>
      )}
      <div className="nxpdf-groups">
        {PDF_TOOL_GROUPS.map((label, gi) => (
          <section key={label} className="nxpdf-desk" aria-labelledby={`nxpdf-g${gi}`}>
            <h2 id={`nxpdf-g${gi}`}>{label}</h2>
            <div className="nxpdf-list">
              {PDF_TOOLS.filter((t) => t.group === gi).map((t) => {
                const Icon = PDF_TOOL_ICONS[t.key];
                return (
                  <Link key={t.key} className="nxpdf-row" href={pdfToolHref(t.key)} onClick={() => dropped && handOffFiles(dropped.files)}>
                    <span className="nxpdf-ico"><Icon aria-hidden="true" /></span>
                    <span><b>{t.name}</b><small>{t.what} · {t.example}</small></span>
                    <span className="go">เปิด →</span>
                  </Link>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
