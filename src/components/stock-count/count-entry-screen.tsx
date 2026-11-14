"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import Link from "@/components/ui/link";
import { toast } from "sonner";
import { Html5Qrcode, Html5QrcodeSupportedFormats } from "html5-qrcode";
import { ArrowLeft, Loader2, ScanLine } from "lucide-react";
import { recordCount, resolveScan } from "@/lib/actions/stock-count";
import { validateCountedQty } from "@/lib/actions/stock-count.pure";
import "@/styles/nx-theme.css";
import "@/components/stock/nx-stock.css";
import "./nx-stock-count.css";

const FORMATS = [
  Html5QrcodeSupportedFormats.CODE_128,
  Html5QrcodeSupportedFormats.CODE_39,
  Html5QrcodeSupportedFormats.EAN_13,
  Html5QrcodeSupportedFormats.EAN_8,
  Html5QrcodeSupportedFormats.UPC_A,
  Html5QrcodeSupportedFormats.ITF,
  Html5QrcodeSupportedFormats.QR_CODE,
];

export type EntryItem = { stockItemId: number; name: string; unit: string; location: string | null; systemOnHand: number; countedQty: number | null };

/**
 * หน้าเดินนับ /stock/count/[sessionId]/entry (ธีม nx) — แบบ A docs/mockups/stock-count-nx-minimal.html
 * สแกนกล้อง / พิมพ์รหัสเอง / เลือกจากรายการ → กรอกจำนวน (ค่าเริ่มต้น = ยอดระบบ) เห็นส่วนต่างก่อนบันทึก
 * ความคืบหน้าเริ่มจากค่าที่ server ส่งมา แล้วนับต่อในเครื่องโดยไม่ refresh หน้า (refresh แล้วกล้องเริ่มใหม่)
 */
export function CountEntryScreen({ sessionId, sessionOpen, categoryName, items }: { sessionId: number; sessionOpen: boolean; categoryName: string; items: EntryItem[] }) {
  const [mode, setMode] = useState<"scan" | "list">("scan");
  const [selected, setSelected] = useState<EntryItem | null>(null);
  const [qty, setQty] = useState("");
  const [manual, setManual] = useState("");
  const [manualError, setManualError] = useState<string | null>(null);
  const [listQuery, setListQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  // จำนวนที่นับล่าสุดของแต่ละรายการ — เริ่มจากของ server แล้วทับด้วยที่เพิ่งบันทึกในหน้านี้
  const [countedOf, setCountedOf] = useState<Map<number, number>>(() => new Map(items.filter((i) => i.countedQty != null).map((i) => [i.stockItemId, i.countedQty as number])));
  const busyRef = useRef(false);
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const [cameraStatus, setCameraStatus] = useState<"idle" | "starting" | "scanning" | "error">("idle");

  const countedTotal = items.filter((i) => countedOf.has(i.stockItemId)).length;
  const varianceTotal = items.filter((i) => countedOf.has(i.stockItemId) && countedOf.get(i.stockItemId) !== i.systemOnHand).length;

  function pick(item: EntryItem) {
    setSelected(item);
    setQty(String(item.systemOnHand));
    setSaveError(null);
  }

  async function handleIdentified(rawCode: string) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const { stockItemId } = await resolveScan(rawCode);
      if (!stockItemId) {
        toast.error(`ไม่พบรายการนี้ในระบบ ("${rawCode}")`);
        return;
      }
      const found = items.find((i) => i.stockItemId === stockItemId);
      if (!found) {
        toast.error("รายการนี้อยู่กลุ่มอื่น ไม่ใช่กลุ่มที่กำลังนับ");
        return;
      }
      pick(found);
    } finally {
      setBusy(false);
      setTimeout(() => { busyRef.current = false; }, 400);
    }
  }

  // กล้อง — เปิดเฉพาะตอนอยู่โหมด scan, รอบยังไม่ปิด, และยังไม่ได้เลือกรายการค้างอยู่ (พักกล้องตอนกรอกจำนวน)
  useEffect(() => {
    if (mode !== "scan" || !sessionOpen || selected) return;
    let cancelled = false;
    const el = "stock-count-reader";
    const scanner = new Html5Qrcode(el, { formatsToSupport: FORMATS, verbose: false });
    scannerRef.current = scanner;
    setCameraStatus("starting");
    scanner
      .start(
        { facingMode: "environment" },
        { fps: 10, qrbox: { width: 260, height: 160 } },
        (decoded) => { if (!cancelled) handleIdentified(decoded); },
        () => {}
      )
      .then(() => { if (!cancelled) setCameraStatus("scanning"); })
      .catch(() => { if (!cancelled) setCameraStatus("error"); });

    return () => {
      cancelled = true;
      scanner.stop().then(() => scanner.clear()).catch(() => {});
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, sessionOpen, selected]);

  const qtyNumber = Number(qty);
  const qtyProblem = qty.trim() === "" ? "กรอกจำนวนที่นับได้" : validateCountedQty(qtyNumber);

  async function submitCount() {
    if (!selected) return;
    if (qtyProblem) { setSaveError(qtyProblem); return; }
    setSubmitting(true);
    const res = await recordCount({ sessionId, stockItemId: selected.stockItemId, countedQty: qtyNumber, method: mode });
    setSubmitting(false);
    if (!res.ok) {
      setSaveError(res.error ?? "บันทึกไม่สำเร็จ");
      return;
    }
    const diff = qtyNumber - selected.systemOnHand;
    setCountedOf((m) => new Map(m).set(selected.stockItemId, qtyNumber));
    toast.success(diff === 0 ? `นับแล้ว: ${selected.name} ตรงระบบ` : `นับแล้ว: ${selected.name} ต่างจากระบบ ${diff > 0 ? "+" : ""}${diff}`);
    setSelected(null);
    setQty("");
    setManual("");
    setListQuery("");
  }

  function searchManual() {
    const v = manual.trim();
    if (!v) { setManualError("พิมพ์รหัสก่อนค้นหา"); return; }
    setManualError(null);
    setManual("");
    void handleIdentified(v);
  }

  const head = (
    <header>
      <Link className="nxsk-back" href={`/stock/count/${sessionId}`}><ArrowLeft aria-hidden="true" />ใบนับของรอบ</Link>
      <h1>เดินนับ · {categoryName}</h1>
    </header>
  );
  const progress = (
    <div className="nxct-prog nxct-progbox">
      <span>นับแล้ว <b>{countedTotal.toLocaleString()}</b> จาก {items.length.toLocaleString()} รายการ · มีส่วนต่าง {varianceTotal.toLocaleString()}</span>
      <i style={{ "--p": `${items.length ? (countedTotal / items.length) * 100 : 0}%` } as CSSProperties} />
    </div>
  );

  if (!sessionOpen) {
    return (
      <div className="nxsk nxct"><div className="nxct-walk">
        {head}{progress}
        <div className="nxsk-empty"><b>รอบนี้ปิดไปแล้ว นับเพิ่มไม่ได้</b>ดูผลของรอบได้ที่ใบนับ</div>
      </div></div>
    );
  }

  if (selected) {
    const diff = qtyProblem ? null : qtyNumber - selected.systemOnHand;
    const prev = countedOf.get(selected.stockItemId);
    const step = (d: number) => { setQty(String(Math.max(0, (Number.isFinite(qtyNumber) ? Math.trunc(qtyNumber) : 0) + d))); setSaveError(null); };
    return (
      <div className="nxsk nxct"><div className="nxct-walk">
        {head}{progress}
        <div className="nxct-one">
          <div>
            <h2>{selected.name}</h2>
            <p>{selected.location ? `${selected.location} · ` : ""}ยอดในระบบ <b style={{ color: "var(--nx-text)", fontWeight: 600 }}>{selected.systemOnHand.toLocaleString()} {selected.unit}</b>{prev != null ? ` · นับไปแล้ว ${prev.toLocaleString()} (นับซ้ำได้)` : ""}</p>
          </div>
          <div>
            <label htmlFor="nxct-qty" style={{ display: "block", fontSize: 14, color: "var(--nx-soft)", marginBottom: 8 }}>จำนวนที่นับได้จริง ({selected.unit})</label>
            <div className="nxct-step">
              <button type="button" className="nxsk-btn" aria-label="ลด 1" onClick={() => step(-1)} disabled={submitting}>−</button>
              <input id="nxct-qty" type="text" inputMode="numeric" autoFocus value={qty} aria-invalid={qtyProblem ? true : undefined}
                onChange={(e) => { setQty(e.target.value); setSaveError(null); }} onKeyDown={(e) => { if (e.key === "Enter") void submitCount(); }} />
              <button type="button" className="nxsk-btn" aria-label="เพิ่ม 1" onClick={() => step(1)} disabled={submitting}>+</button>
            </div>
          </div>
          {diff == null
            ? <div className="nxct-verdict" role="status" style={{ "--c": "var(--nx-crit)" } as CSSProperties}>{qtyProblem}</div>
            : <div className="nxct-verdict" role="status" style={{ "--c": diff === 0 ? "var(--nx-ok)" : diff > 0 ? "var(--nx-info)" : "var(--nx-crit)" } as CSSProperties}>
                {diff === 0 ? "ตรงกับยอดในระบบ" : diff > 0 ? `เกินจากระบบ +${diff.toLocaleString()} ${selected.unit}` : `ขาดจากระบบ −${Math.abs(diff).toLocaleString()} ${selected.unit}`}
              </div>}
          {saveError && diff != null && <p className="nxct-err" role="alert">{saveError}</p>}
          <div className="nxct-two">
            <button type="button" className="nxsk-btn" onClick={() => { setSelected(null); setQty(""); }} disabled={submitting}>ยกเลิก</button>
            <button type="button" className="nxsk-btn solid" disabled={submitting} onClick={submitCount}>
              {submitting && <Loader2 className="animate-spin" aria-hidden="true" />}{submitting ? "กำลังบันทึก…" : "บันทึก แล้วนับรายการถัดไป"}
            </button>
          </div>
        </div>
      </div></div>
    );
  }

  const q = listQuery.trim().toLowerCase();
  // ทุกรายการของกลุ่ม ยังไม่นับอยู่บน (เดิมตัดที่ 8 รายการแรก ทำให้หาของที่เหลือไม่เจอถ้าไม่พิมพ์ค้น)
  const listMatches = items
    .filter((i) => !q || i.name.toLowerCase().includes(q))
    .sort((a, b) => Number(countedOf.has(a.stockItemId)) - Number(countedOf.has(b.stockItemId)) || a.name.localeCompare(b.name, "th"));

  return (
    <div className="nxsk nxct"><div className="nxct-walk">
      {head}{progress}
      <div className="nx-seg" role="group" aria-label="วิธีเลือกรายการ">
        <button type="button" aria-pressed={mode === "scan"} onClick={() => setMode("scan")}>สแกนบาร์โค้ด</button>
        <button type="button" aria-pressed={mode === "list"} onClick={() => setMode("list")}>เลือกจากรายการ</button>
      </div>

      {mode === "scan" ? (
        <>
          <div className="nxct-camera"><div id="stock-count-reader" /></div>
          <div className={cameraStatus === "error" ? "nxct-camnote bad" : "nxct-camnote"} role="status">
            {cameraStatus === "starting" && <><Loader2 className="animate-spin" aria-hidden="true" />กำลังเปิดกล้อง…</>}
            {cameraStatus === "scanning" && !busy && <><ScanLine aria-hidden="true" />เล็งบาร์โค้ดของสินค้า</>}
            {busy && <><Loader2 className="animate-spin" aria-hidden="true" />กำลังค้นหา…</>}
            {cameraStatus === "error" && "เปิดกล้องไม่ได้ — พิมพ์รหัสด้านล่าง หรือสลับไปเลือกจากรายการ"}
          </div>
          <div>
            <div className="nxct-code">
              <input type="text" className="nxsk-in" value={manual} placeholder="หรือพิมพ์รหัส / บาร์โค้ดเอง" aria-label="พิมพ์รหัสหรือบาร์โค้ด" aria-invalid={manualError ? true : undefined}
                onChange={(e) => { setManual(e.target.value); setManualError(null); }}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); searchManual(); } }} />
              <button type="button" className="nxsk-btn" onClick={searchManual} disabled={busy}>ค้นหา</button>
            </div>
            {manualError && <p className="nxct-err" role="alert" style={{ marginTop: 6 }}>{manualError}</p>}
          </div>
        </>
      ) : (
        <>
          <input type="search" className="nxsk-in nxct-search" value={listQuery} onChange={(e) => setListQuery(e.target.value)} placeholder="ค้นชื่อสินค้า" aria-label="ค้นชื่อสินค้า" />
          {listMatches.length === 0 ? <div className="nxsk-empty"><b>ไม่พบรายการ</b>ลองพิมพ์คำอื่น</div> : (
            <div className="nxct-pick">
              {listMatches.map((i) => {
                const done = countedOf.get(i.stockItemId);
                return (
                  <button key={i.stockItemId} type="button" onClick={() => pick(i)}>
                    <b>{i.name}</b>
                    <small>{i.location ? `${i.location} · ` : ""}ระบบ {i.systemOnHand.toLocaleString()} {i.unit}{done != null ? ` · นับได้ ${done.toLocaleString()}` : ""}</small>
                    <span className={`nxsk-st ${done != null ? "ok" : "none"}`}>{done != null ? "นับแล้ว" : "ยังไม่นับ"}</span>
                  </button>
                );
              })}
            </div>
          )}
        </>
      )}
    </div></div>
  );
}
