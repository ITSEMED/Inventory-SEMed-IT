"use client";

import { useEffect, useRef, useState } from "react";
import { Trash2 } from "lucide-react";
import { NameField, PdfLimits, PdfToolNav, SafeNote, SaveButton, SinglePdfHeader, useSinglePdf } from "@/components/pdf-tools/pdf-parts";
import { PlacementEditor } from "@/components/pdf-tools/placement-editor";
import { SignatureCanvas, strokesToDataUrl, type Stroke } from "@/components/repairs/signature-pad";
import { downloadFile, pageSize, stampImages, type StampItem } from "@/lib/pdf-tools/engine";
import { replicateToPages, type PlacedBox } from "@/lib/pdf-tools/placement.pure";
import { baseName, outputName } from "@/lib/pdf-tools/file-name.pure";

/**
 * ลายเซ็น / ตรา (/tools/pdf/sign) — เซ็นบนแผ่นเซ็น (SignatureCanvas ตัวเดียวกับใบซ่อม/ยืมคืน) หรือวางรูปตรา PNG/JPG
 * ลายเซ็นอยู่ในหน่วยความจำของหน้านี้เท่านั้น ไม่ถูกส่งหรือเก็บ · ตัวแก้ไขกล่องใช้ร่วมกับหน้าปิดทับข้อมูล
 * ใช้แค่พื้นที่วาดของแผ่นเซ็น ไม่ใช้ SignaturePad ทั้งตัว — ปุ่มของมันเป็น Tailwind ซึ่งเสียหน้าตาใต้ .nasx (CLAUDE.md ธีม nx)
 */
type Img = { url: string; bytes: Uint8Array; type: "png" | "jpg"; w: number; h: number };
type Kind = "sig" | "stamp";

const SIG_W = 1000;
const SIG_H = 400;

async function dataUrlBytes(url: string) {
  return new Uint8Array(await (await fetch(url)).arrayBuffer());
}

export function SignClient() {
  const [page, setPage] = useState(0);
  const [boxes, setBoxes] = useState<PlacedBox[]>([]);
  const [kinds, setKinds] = useState<Record<number, Kind>>({});
  const [selected, setSelected] = useState<number | null>(null);
  const [sig, setSig] = useState<Img | null>(null);
  const [stamp, setStamp] = useState<Img | null>(null);
  const [pad, setPad] = useState(false);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [allPages, setAllPages] = useState(false);
  const [aspect, setAspect] = useState(595 / 842); // กว้าง/สูง ของหน้าที่เห็น — ใช้ตั้งสัดส่วนกล่องตอนวาง
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ tone: "ok" | "err" | "busy"; text: string } | null>(null);
  const stampInput = useRef<HTMLInputElement>(null);
  const doc = useSinglePdf((pdf) => {
    setBoxes([]); setKinds({}); setPage(0); setSelected(null); setStatus(null);
    setName(`${baseName(pdf.file.name)}-เซ็น`);
  });

  useEffect(() => {
    if (!doc.pdf) return;
    let live = true;
    pageSize(doc.pdf, page).then((s) => live && setAspect(s.w / s.h)).catch(() => {});
    return () => { live = false; };
  }, [doc.pdf, page]);

  /** วางรูปบนหน้าปัจจุบัน กว้าง w% สัดส่วนตามรูป (คิดจากสัดส่วนหน้าที่เห็น) */
  function place(kind: Kind, img: Img, w: number, x: number, y: number) {
    const id = Math.max(0, ...boxes.map((b) => b.id)) + 1;
    const h = Math.min(60, ((w * aspect) / img.w) * img.h);
    setBoxes((prev) => [...prev, { id, page, x, y: Math.min(y, 100 - h), w, h }]);
    setKinds((prev) => ({ ...prev, [id]: kind }));
    setSelected(id);
  }
  async function applyDrawn() {
    const url = strokesToDataUrl(strokes, SIG_W, SIG_H);
    if (!url) return setStatus({ tone: "err", text: "ยังไม่ได้เซ็น — เซ็นในกรอบก่อน" });
    const img: Img = { url, bytes: await dataUrlBytes(url), type: "png", w: SIG_W, h: SIG_H };
    setSig(img);
    setPad(false);
    setStrokes([]);
    if (!Object.values(kinds).includes("sig")) place("sig", img, 28, 58, 78);
  }
  async function onStampFile(files: FileList | null) {
    const f = files?.[0];
    if (!f) return;
    const type = f.type === "image/png" || /\.png$/i.test(f.name) ? "png" : f.type === "image/jpeg" || /\.jpe?g$/i.test(f.name) ? "jpg" : null;
    if (!type) return setStatus({ tone: "err", text: "รูปตราต้องเป็น PNG (พื้นโปร่งใส ดีที่สุด) หรือ JPG" });
    const url = URL.createObjectURL(f);
    try {
      const el = new Image();
      el.src = url;
      await el.decode();
      const img: Img = { url, bytes: new Uint8Array(await f.arrayBuffer()), type, w: el.naturalWidth, h: el.naturalHeight };
      setStamp(img);
      place("stamp", img, 22, 62, 60);
    } catch {
      URL.revokeObjectURL(url);
      setStatus({ tone: "err", text: `เปิดรูป ${f.name} ไม่ได้` });
    }
  }
  const imgOf = (id: number) => (kinds[id] === "stamp" ? stamp : sig);
  const remove = (id: number) => { setBoxes((p) => p.filter((b) => b.id !== id)); setSelected(null); };

  const finalBoxes = doc.pdf && allPages ? replicateToPages(boxes, doc.pdf.pageCount) : boxes;
  const pagesWith = [...new Set(boxes.map((b) => b.page + 1))].sort((a, b) => a - b);

  async function save() {
    if (!doc.pdf) return setStatus({ tone: "err", text: "วางไฟล์ PDF ก่อน" });
    if (boxes.length === 0) return setStatus({ tone: "err", text: "ยังไม่ได้วางลายเซ็นหรือตรา" });
    setBusy(true);
    setStatus({ tone: "busy", text: "กำลังวางลงไฟล์…" });
    try {
      // "ทุกหน้า": กล่องคัดลอกไปทุกหน้า โดยคงชนิดของกล่องต้นทาง (ลายเซ็น/ตรา) ไว้ตามตำแหน่ง
      const kindAt = new Map(boxes.map((b) => [`${b.x}|${b.y}|${b.w}|${b.h}`, kinds[b.id]]));
      const items: StampItem[] = finalBoxes.flatMap((b) => {
        const k = allPages ? kindAt.get(`${b.x}|${b.y}|${b.w}|${b.h}`) : kinds[b.id];
        const img = k === "stamp" ? stamp : sig;
        return img ? [{ box: b, image: img.bytes, type: img.type, imgW: img.w, imgH: img.h }] : [];
      });
      downloadFile(await stampImages(doc.pdf, items), outputName(name, "pdf"));
      setStatus({ tone: "ok", text: `บันทึกแล้ว — ${outputName(name, "pdf")}` });
    } catch (e) {
      setStatus({ tone: "err", text: (e as Error).message || "บันทึกไม่สำเร็จ" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="nxpdf nx-enter">
      <PdfToolNav current="sign" />
      <div className="nxpdf-work">
        <section className="nxpdf-desk" aria-label="หน้ากระดาษ">
          <SinglePdfHeader state={doc} title="ลากไฟล์ PDF ที่จะเซ็นมาวางที่นี่" hint="ลากเพื่อย้าย มุมขวาล่างเพื่อย่อขยาย · เลือกแล้วใช้ลูกศรได้" />
          {doc.pdf && (
            <PlacementEditor
              pdf={doc.pdf}
              page={page}
              onPage={setPage}
              boxes={boxes}
              onChange={setBoxes}
              selected={selected}
              onSelect={setSelected}
              draw={false}
              showOnPage={allPages ? () => true : undefined}
              boxLabel={(b) => (kinds[b.id] === "stamp" ? "ตรา" : "ลายเซ็น")}
              renderBox={(b) => {
                const img = imgOf(b.id);
                // eslint-disable-next-line @next/next/no-img-element -- รูปในหน่วยความจำ (data:/blob:) ไม่ผ่านตัวย่อรูปของ Next
                return img ? <img src={img.url} alt="" /> : null;
              }}
            />
          )}
        </section>
        <aside className="nxpdf-side" aria-label="ลายเซ็นและบันทึก">
          <div className="nxpdf-out">
            <p className="k">วางแล้ว</p>
            <p className="v">{boxes.length}<small>จุด</small></p>
            <p className="d">{!doc.pdf ? "ยังไม่มีไฟล์" : boxes.length === 0 ? "ยังไม่ได้วาง" : allPages ? `ทุกหน้า (${doc.pdf.pageCount} หน้า)` : `หน้า ${pagesWith.join(", ")}`}</p>
          </div>
          <div className="nxpdf-f">
            <span>ลายเซ็น</span>
            {pad ? (
              <>
                <div className="nxpdf-pad"><SignatureCanvas strokes={strokes} onStrokesChange={setStrokes} className="rounded-[14px]" /></div>
                <div className="nxpdf-opts">
                  <button type="button" className="nxpdf-opt" onClick={() => setStrokes((s) => s.slice(0, -1))}>เลิกทำ</button>
                  <button type="button" className="nxpdf-opt" onClick={() => setStrokes([])}>ล้าง</button>
                  <button type="button" className="nxpdf-opt" aria-pressed="true" onClick={applyDrawn}>ใช้ลายเซ็นนี้</button>
                  <button type="button" className="nxpdf-opt" onClick={() => { setPad(false); setStrokes([]); }}>ยกเลิก</button>
                </div>
              </>
            ) : (
              <>
                <div className="nxpdf-opts">
                  <button type="button" className="nxpdf-opt" onClick={() => (sig ? place("sig", sig, 28, 36, 70) : setPad(true))} disabled={!doc.pdf}>+ วางลายเซ็น</button>
                  <button type="button" className="nxpdf-opt" onClick={() => setPad(true)}>{sig ? "เซ็นใหม่" : "เซ็นชื่อ"}</button>
                  <button type="button" className="nxpdf-opt" onClick={() => (stamp ? place("stamp", stamp, 22, 62, 60) : stampInput.current?.click())} disabled={!doc.pdf}>+ วางตรา (รูป PNG/JPG)</button>
                  {stamp && <button type="button" className="nxpdf-opt" onClick={() => stampInput.current?.click()}>เปลี่ยนรูปตรา</button>}
                </div>
                <input ref={stampInput} type="file" accept="image/png,image/jpeg" hidden onChange={(e) => { onStampFile(e.target.files); e.target.value = ""; }} />
                <p className="nxpdf-hint">ลายเซ็นอยู่แค่ในหน้านี้ ไม่ถูกส่งหรือเก็บไว้ในระบบ · ปิดหน้าแล้วหายไป</p>
              </>
            )}
          </div>
          <div className="nxpdf-f">
            <span id="nxpdf-at">วางที่</span>
            <div className="nxpdf-opts" role="group" aria-labelledby="nxpdf-at">
              <button type="button" className="nxpdf-opt" aria-pressed={!allPages} onClick={() => setAllPages(false)}>หน้าที่วางไว้</button>
              <button type="button" className="nxpdf-opt" aria-pressed={allPages} onClick={() => setAllPages(true)}>ทุกหน้า ตำแหน่งเดียวกัน</button>
            </div>
          </div>
          {selected != null && boxes.some((b) => b.id === selected) && (
            <button type="button" className="nx-chip" onClick={() => remove(selected)}><Trash2 aria-hidden="true" />เอากล่องที่เลือกออก</button>
          )}
          <NameField id="nxpdf-name" value={name} onChange={setName} ext="pdf" />
          <SaveButton busy={busy} onClick={save} status={status}>วางแล้วบันทึก PDF</SaveButton>
          <SafeNote />
          <PdfLimits />
        </aside>
      </div>
    </div>
  );
}
