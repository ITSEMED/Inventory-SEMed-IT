"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft, Download, ExternalLink, Printer, RotateCw } from "lucide-react";
import { useInkSaver } from "@/lib/export/use-ink-saver";
import { nxFontVars } from "@/styles/nx-fonts";
import type { FormSignature, FormSpec } from "@/lib/export/form-document";
import "@/styles/nx-theme.css";
import "./nx-document-preview.css";

/** สถานะของช่องลายเซ็นหนึ่งช่อง จากข้อมูลที่เอกสารจะพิมพ์จริง (ไม่ได้อ่านจาก PDF) */
function signatureStatus(s: FormSignature): { kind: "ok" | "sys" | "blank"; label: string; note: string } {
  if (s.mode === "eapproval") return { kind: "sys", label: "รับรองในระบบ", note: s.signedAt ?? "" };
  if (s.signatureImageUrl) return { kind: "ok", label: "มีลายเซ็น", note: "รูปลายเซ็นจะพิมพ์ลงในช่องนี้" };
  return { kind: "blank", label: "ยังว่าง", note: "พิมพ์ออกมาเป็นเส้นให้เซ็นด้วยปากกา" };
}

/**
 * หน้าพิมพ์เอกสารเซ็นได้ทุกใบ (ใบยืม/ใบเบิก/ใบซ่อม/ใบรับแจ้ง/ใบส่งมอบ/RMA/ใบขอสิทธิ์/สัญญา/RCA/ใบเทียบราคา) ใช้ตัวนี้ตัวเดียว
 *
 * generate PDF blob ทันทีตอน mount (และทุกครั้งที่สลับประหยัดหมึก) แล้วฝังด้วย iframe —
 * เห็นเอกสารจริงทันทีที่เปิดหน้า ไม่ต้องกดอะไรก่อน ปุ่มพิมพ์/ดาวน์โหลดใช้ blob ที่มีอยู่แล้วซ้ำ
 *
 * ธีม nx (2569-10-08): ตัวกระดาษ PDF ไม่เปลี่ยน เปลี่ยนเฉพาะกรอบรอบเอกสาร
 * - ซ่อนแถบเครื่องมือของตัวอ่าน PDF ในเบราว์เซอร์ (#toolbar=0&navpanes=0 — Chrome/Edge รองรับ) เพราะปุ่มซ้ำกับแถบของแอป
 * - จอแคบ (≤700px) ไม่ฝัง PDF เพราะเบราว์เซอร์มือถือส่วนใหญ่ไม่วาด PDF ใน iframe — ให้ปุ่ม "เปิดเอกสารเต็มจอ" แทน
 * - แผงข้าง: เกี่ยวกับเอกสารนี้ + สถานะช่องลายเซ็นทีละช่อง (จาก spec.signatures)
 */
export function DocumentPreview({
  spec, filename, title, subtitle, backFallback = "/dashboard",
}: {
  spec: FormSpec; filename: string; title: string; subtitle?: string; backFallback?: string;
}) {
  const router = useRouter();
  const [inkSaver, setInkSaver] = useInkSaver();
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const blobRef = useRef<Blob | null>(null);
  const specRef = useRef(spec);
  specRef.current = spec;

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    (async () => {
      try {
        const { generateFormPdf } = await import("@/lib/export/form-document");
        const blob = await generateFormPdf({ ...specRef.current, inkSaver });
        if (cancelled) return;
        blobRef.current = blob;
        setBlobUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return URL.createObjectURL(blob);
        });
      } catch (e) {
        if (!cancelled) setError((e as Error).message || "สร้างเอกสารไม่สำเร็จ");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [inkSaver, attempt]);

  // revoke blob URL ตัวสุดท้ายตอนออกจากหน้า กัน memory leak
  useEffect(() => {
    const url = blobUrl;
    return () => { if (url) URL.revokeObjectURL(url); };
  }, [blobUrl]);

  async function handlePrint() {
    if (!blobRef.current) return;
    const { printPdfBlob } = await import("@/lib/export/csv");
    printPdfBlob(blobRef.current);
  }

  const fileName = filename.endsWith(".pdf") ? filename : `${filename}.pdf`;
  function handleDownload() {
    if (!blobRef.current) return;
    const url = URL.createObjectURL(blobRef.current);
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
  }
  function goBack() {
    // ย้อนใน history ถ้ามี ไม่งั้นไปหน้าต้นทางของเอกสาร (เหมือน BackButton เดิม)
    if (window.history.length > 1) router.back();
    else router.push(backFallback);
  }

  const ready = !!blobUrl && !loading && !error;
  const signatures = spec.signatures ?? [];
  const filled = signatures.filter((s) => signatureStatus(s).kind !== "blank").length;

  return (
    <div className={`px-4 pb-6 pt-16 md:p-6 ${nxFontVars}`}>
      <div className="nasx">
        <div className="nxdp nx-enter">
          <header className="nxdp-bar">
            <div className="nxdp-ttl">
              <button type="button" className="nxdp-back" onClick={goBack}><ChevronLeft aria-hidden="true" />กลับ</button>
              <h1>{title}</h1>
              <p>{subtitle ? <code>{subtitle}</code> : null}{subtitle ? " · " : ""}{spec.orientation === "landscape" ? "A4 แนวนอน" : "A4 แนวตั้ง"}</p>
            </div>
            <div className="nxdp-acts">
              <div className="nx-seg" role="group" aria-label="โหมดสีของ PDF">
                <button type="button" aria-pressed={!inkSaver} onClick={() => setInkSaver(false)}>สี</button>
                <button type="button" aria-pressed={inkSaver} onClick={() => setInkSaver(true)}>ประหยัดหมึก</button>
              </div>
              <button type="button" className="nxdp-btn" onClick={handlePrint} disabled={!ready}><Printer aria-hidden="true" />พิมพ์</button>
              <button type="button" className="nxdp-btn solid" onClick={handleDownload} disabled={!ready}><Download aria-hidden="true" />ดาวน์โหลด PDF</button>
            </div>
          </header>

          <div className="nxdp-body">
            <div>
              <section className="nxdp-stage" aria-label="ตัวอย่างเอกสาร">
                {loading && <div className="nxdp-state" role="status"><span className="nxdp-spin" aria-hidden="true" /><b>กำลังสร้างเอกสาร…</b>ใช้เวลาไม่กี่วินาที</div>}
                {error && (
                  <div className="nxdp-state" role="alert">
                    <b>สร้างเอกสารไม่สำเร็จ</b>{error}
                    <button type="button" className="nxdp-btn" onClick={() => setAttempt((n) => n + 1)}><RotateCw aria-hidden="true" />ลองใหม่</button>
                  </div>
                )}
                {ready && <iframe src={`${blobUrl}#toolbar=0&navpanes=0`} title={title} />}
              </section>
              <section className="nxdp-mob" aria-label="เอกสาร">
                <p>{loading ? "กำลังสร้างเอกสาร…" : error ? `สร้างเอกสารไม่สำเร็จ — ${error}` : "เอกสารพร้อมแล้ว · จอขนาดนี้ไม่แสดง PDF ในหน้า เปิดเต็มจอหรือดาวน์โหลดเพื่อดู"}</p>
                {error
                  ? <button type="button" className="nxdp-btn" onClick={() => setAttempt((n) => n + 1)}><RotateCw aria-hidden="true" />ลองใหม่</button>
                  : <a className="nxdp-btn solid" href={ready ? blobUrl ?? undefined : undefined} target="_blank" rel="noopener noreferrer" aria-disabled={!ready}><ExternalLink aria-hidden="true" />เปิดเอกสารเต็มจอ</a>}
              </section>
            </div>

            <aside className="nxdp-side">
              <section className="nxdp-card" aria-label="เกี่ยวกับเอกสารนี้">
                <div className="nxdp-ch"><h2>เกี่ยวกับเอกสารนี้</h2></div>
                <dl className="nxdp-facts">
                  <div><dt>เอกสาร</dt><dd>{spec.title}</dd></div>
                  {spec.formCode && <div><dt>เลขที่เอกสาร</dt><dd>{spec.formCode}</dd></div>}
                  {spec.date && <div><dt>ลงวันที่</dt><dd>{spec.date}</dd></div>}
                  <div><dt>ชื่อไฟล์</dt><dd>{fileName}</dd></div>
                </dl>
              </section>

              {signatures.length > 0 && (
                <section className="nxdp-card" aria-label="ลายเซ็นในเอกสาร">
                  <div className="nxdp-ch"><h2>ลายเซ็นในเอกสาร</h2><span>ครบแล้ว {filled} จาก {signatures.length} ช่อง</span></div>
                  {signatures.map((s, i) => {
                    const st = signatureStatus(s);
                    return (
                      <div className={`nxdp-sig ${st.kind}`} key={`${s.role}-${i}`}>
                        <span>{[s.role, s.nameValue].filter(Boolean).join(" · ")}</span>
                        <b>{st.label}</b>
                        {st.note && <small>{st.note}</small>}
                      </div>
                    );
                  })}
                  <p className="nxdp-note">ช่องที่ยังว่างจะพิมพ์ออกมาเป็นเส้นให้เซ็นด้วยปากกา</p>
                </section>
              )}
            </aside>
          </div>
        </div>
      </div>
    </div>
  );
}
