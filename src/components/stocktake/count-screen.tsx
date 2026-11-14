"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "@/components/ui/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Html5Qrcode, Html5QrcodeSupportedFormats } from "html5-qrcode";
import { useConfirm } from "@/components/ui/use-confirm";
import { AssetPicker, type AssetHit } from "@/components/assets/asset-picker";
import { recordScan, confirmLocationUpdate } from "@/lib/actions/stocktake";
import type { StocktakeNotFoundRow } from "@/lib/actions/stocktake";
import { isAtPlace, placeKeyOf, placesLeft, type StocktakePlace } from "@/lib/stocktake/stocktake-view.pure";
import "@/styles/nx-theme.css";
import "./nx-stocktake.css";

/**
 * หน้าเดินนับในธีม nx — แบบ A "เส้นทางเดินนับ" (docs/mockups/stocktake-nx-minimal.html) ออกแบบให้มือถือเป็นหลัก
 * เลือกจุดจากปุ่ม (ที่ตั้งในทะเบียน) แทนการพิมพ์ · "เพิ่งนับ" บอกผลของเครื่องล่าสุด · "ยังไม่นับที่จุดนี้" กดนับได้โดยไม่ต้องสแกน
 * ทุกทาง (สแกน พิมพ์รหัส ค้นจากทะเบียน กดจากรายการของจุด) บรรจบที่ recordScan ตัวเดียว
 */

const FORMATS = [
  Html5QrcodeSupportedFormats.CODE_128,
  Html5QrcodeSupportedFormats.CODE_39,
  Html5QrcodeSupportedFormats.EAN_13,
  Html5QrcodeSupportedFormats.EAN_8,
  Html5QrcodeSupportedFormats.UPC_A,
  Html5QrcodeSupportedFormats.ITF,
  Html5QrcodeSupportedFormats.QR_CODE,
];

export type CountRecentRow = {
  scanId: number;
  label: string;
  result: "matched" | "mismatch" | "unregistered";
  previousLocation: string | null;
  scannedLocation: string;
  confirmed: boolean;
  when: string;
};

/** จำนวนเครื่องของจุดที่แสดงก่อนกด "ดูอีก" */
const PENDING_SHOWN = 8;

export function CountScreen({
  sessionId, sessionOpen, title, initialPlace, counted, expected, places, pending, recent,
}: {
  sessionId: number;
  sessionOpen: boolean;
  title: string;
  /** จุดที่เลือกมาจากหน้ารอบ (?at=) */
  initialPlace: string;
  counted: number;
  expected: number;
  places: StocktakePlace[];
  /** เครื่องที่ยังไม่นับทั้งรอบ — กรองตามจุดที่กำลังนับในหน้านี้ */
  pending: StocktakeNotFoundRow[];
  recent: CountRecentRow[];
}) {
  const router = useRouter();
  const { confirm, dialog } = useConfirm();
  const [, startRefresh] = useTransition();
  const [mode, setMode] = useState<"scan" | "list">("scan");
  const [here, setHere] = useState(initialPlace);
  const [hereError, setHereError] = useState<string | null>(null);
  const [manual, setManual] = useState("");
  const [manualError, setManualError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [confirmingId, setConfirmingId] = useState<number | null>(null);
  const [tally, setTally] = useState({ matched: 0, mismatch: 0, unregistered: 0 });
  const busyRef = useRef(false);
  const hereInput = useRef<HTMLInputElement>(null);
  const [cameraStatus, setCameraStatus] = useState<"starting" | "scanning" | "error">("starting");

  // จุดที่เลือกครั้งล่าสุดใช้ซ้ำกับเครื่องถัดไปในจุดเดียวกัน — เก็บใน ref เพราะ effect กล้องด้านล่าง
  // (deps แค่ mode/sessionOpen) ปิด closure ของ handleResolved ไว้ตอนสร้าง scanner ครั้งเดียว
  // ถ้าอ่านจาก state ตรง ๆ จะได้ค่าเก่าค้างตลอด
  const hereRef = useRef(here);
  useEffect(() => { hereRef.current = here; }, [here]);

  const refresh = () => startRefresh(() => router.refresh());

  async function handleResolved(rawCode: string, method: "scan" | "list") {
    if (busyRef.current) return;
    const loc = hereRef.current.trim();
    if (!loc) {
      setHereError("เลือกหรือพิมพ์จุดที่กำลังนับก่อน เช่น อาคาร/ชั้น หรือชื่อห้อง");
      hereInput.current?.focus();
      return;
    }
    busyRef.current = true;
    setBusy(true);
    try {
      const res = await recordScan({ sessionId, rawCode, method, scannedLocation: loc });
      if (!res.ok) {
        toast.error(res.error ?? "บันทึกไม่สำเร็จ");
        return;
      }
      if (res.result === "unregistered") {
        setTally((t) => ({ ...t, unregistered: t.unregistered + 1 }));
        toast.error(`ไม่พบอุปกรณ์สำหรับรหัส "${rawCode}"`, { description: "บันทึกไว้ในรายการ \"ไม่มีในระบบ\" แล้ว" });
        refresh();
        return;
      }
      if (res.result === "matched") {
        setTally((t) => ({ ...t, matched: t.matched + 1 }));
        toast.success(`นับแล้ว: ${res.assetLabel}`);
        refresh();
        return;
      }
      // ตำแหน่งไม่ตรง (รวมเครื่องที่ทะเบียนยังไม่มีที่ตั้ง) — ถามก่อนย้ายเสมอ ไม่ปรับเงียบ ๆ (ผู้ใช้ยืนยัน 2569-10-07)
      setTally((t) => ({ ...t, mismatch: t.mismatch + 1 }));
      const ok = await confirm({
        title: `ตำแหน่งไม่ตรงกับทะเบียน — ${res.assetLabel}`,
        description: (
          <span>
            ทะเบียนบันทึกไว้ว่า <b className="text-foreground">{res.previousLocation || "(ยังไม่เคยระบุ)"}</b>
            {" "}แต่ตอนนี้เจอที่ <b className="text-foreground">{loc}</b> — ปรับที่ตั้งในทะเบียนให้ตรงกับที่เจอจริงไหม?
          </span>
        ),
        confirmLabel: "ยืนยันย้าย",
        cancelLabel: "ไม่ย้าย (นับไว้ก่อน)",
      });
      if (ok && res.scanId != null) {
        const upd = await confirmLocationUpdate({ scanId: res.scanId });
        if (!upd.ok) toast.error(upd.error ?? "ปรับตำแหน่งไม่สำเร็จ");
        else toast.success("ปรับตำแหน่งในทะเบียนแล้ว");
      }
      refresh();
    } finally {
      setBusy(false);
      setTimeout(() => { busyRef.current = false; }, 400);
    }
  }

  // กล้อง — เปิดเฉพาะตอนอยู่โหมด scan และรอบยังไม่ปิด
  useEffect(() => {
    if (mode !== "scan" || !sessionOpen) return;
    let cancelled = false;
    const scanner = new Html5Qrcode("stocktake-reader", { formatsToSupport: FORMATS, verbose: false });
    scanner
      .start(
        { facingMode: "environment" },
        { fps: 10, qrbox: { width: 260, height: 160 } },
        (decoded) => { if (!cancelled) handleResolved(decoded, "scan"); },
        () => {}
      )
      .then(() => {
        // สลับโหมด/ออกจากหน้าไปแล้วระหว่างที่กล้องยังเปิดไม่เสร็จ — ปิดกล้องตรงนี้ ไม่งั้นกล้องค้างเปิด
        if (cancelled) { scanner.stop().then(() => scanner.clear()).catch(() => {}); return; }
        setCameraStatus("scanning");
      })
      .catch(() => { if (!cancelled) setCameraStatus("error"); });

    return () => {
      cancelled = true;
      // stop() โยน error แบบ synchronous เมื่อกล้องไม่ได้ทำงานอยู่ (เปิดกล้องไม่ได้ หรือยังเปิดไม่เสร็จ) — ไม่ใช่ promise ที่ reject
      // ถ้าไม่ดักตรงนี้ cleanup จะล้มและทั้งหน้ากลายเป็นหน้าข้อผิดพลาดตอนสลับไป "ค้นจากทะเบียน" (เจอบน production 2569-10-07)
      try {
        if (scanner.isScanning) scanner.stop().then(() => scanner.clear()).catch(() => {});
        else scanner.clear();
      } catch { /* กล้องยังไม่เริ่ม ไม่มีอะไรให้ปิด */ }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, sessionOpen]);

  function submitManual() {
    const v = manual.trim();
    if (!v) { setManualError("พิมพ์รหัสก่อนกดนับ"); return; }
    setManualError(null);
    setManual("");
    handleResolved(v, "scan");
  }

  async function confirmRow(scanId: number) {
    setConfirmingId(scanId);
    const res = await confirmLocationUpdate({ scanId });
    setConfirmingId(null);
    if (!res.ok) { toast.error(res.error ?? "ปรับตำแหน่งไม่สำเร็จ"); return; }
    toast.success("ปรับตำแหน่งในทะเบียนแล้ว");
    refresh();
  }

  const hereKey = placeKeyOf(here);
  const suggestions = useMemo(() => placesLeft(places).slice(0, 8), [places]);
  const herePlace = hereKey ? places.find((p) => p.key === hereKey) : undefined;
  const pendingHere = useMemo(() => (hereKey ? pending.filter((r) => isAtPlace(r.location, hereKey)) : []), [pending, hereKey]);

  if (!sessionOpen) {
    return (
      <div className="nxst">
        <div className="nxst-walk nx-enter">
          <div className="nxst-wtop"><Link className="nxst-back" href={`/stocktake/${sessionId}`}>← {title}</Link></div>
          <section className="nx-card nxst-closed" style={{ gridColumn: "1 / -1" }}>
            <b>รอบนี้ปิดไปแล้ว</b>
            <span className="nx-meta">นับเพิ่มไม่ได้ ดูผลนับได้ที่หน้ารอบ</span>
          </section>
        </div>
      </div>
    );
  }

  return (
    <div className="nxst">
      {dialog}
      <div className="nxst-walk">
        <div className="nxst-wtop">
          <Link className="nxst-back" href={`/stocktake/${sessionId}`}>← {title}</Link>
          <span className="n">นับแล้ว {counted.toLocaleString()} / {expected.toLocaleString()}</span>
        </div>

        <div className="nxst-col">
          <section className="nx-card nxst-here">
            <label htmlFor="stocktake-here">กำลังนับที่</label>
            <input
              id="stocktake-here"
              ref={hereInput}
              className="nxst-in"
              value={here}
              onChange={(e) => { setHere(e.target.value); setHereError(null); setShowAll(false); }}
              placeholder="เช่น อาคาร 115 ชั้น 4 หรือ ห้องจ่ายยา"
              aria-invalid={hereError != null}
              aria-describedby={hereError ? "stocktake-here-err" : undefined}
            />
            {hereError && <p id="stocktake-here-err" className="nxst-err" role="alert">{hereError}</p>}
            {suggestions.length > 0 && (
              <div className="nxst-sug" role="group" aria-label="จุดที่ยังเหลือ">
                {suggestions.map((p) => (
                  <button key={p.label} type="button" aria-pressed={hereKey === p.key} onClick={() => { setHere(p.label); setHereError(null); setShowAll(false); }}>
                    {p.label} · เหลือ {(p.expected - p.counted).toLocaleString()}
                  </button>
                ))}
              </div>
            )}
          </section>

          <div className="nxst-tally" aria-label="ที่นับในครั้งนี้">
            <div><b>{tally.matched}</b><span style={{ ["--c" as string]: "var(--nx-ok)" }}>ตรงทะเบียน</span></div>
            <div><b>{tally.mismatch}</b><span style={{ ["--c" as string]: "var(--nx-warn)" }}>ตำแหน่งต่าง</span></div>
            <div><b>{tally.unregistered}</b><span style={{ ["--c" as string]: "var(--nx-crit)" }}>ไม่มีในระบบ</span></div>
          </div>

          <div className="nx-seg nxst-wseg" role="group" aria-label="วิธีนับ">
            <button type="button" aria-pressed={mode === "scan"} onClick={() => { if (mode !== "scan") setCameraStatus("starting"); setMode("scan"); }}>สแกน</button>
            <button type="button" aria-pressed={mode === "list"} onClick={() => setMode("list")}>ค้นจากทะเบียน</button>
          </div>

          {mode === "scan" ? (
            <>
              {/* เปิดกล้องไม่ได้ (เครื่องไม่มีกล้อง/ไม่อนุญาต) = ซ่อนกรอบกล้อง ให้ช่องพิมพ์รหัสขึ้นมาอยู่ในจอแรก — กล่อง reader ต้องยังอยู่ให้ cleanup ล้างได้ */}
              <div className="nxst-cam" hidden={cameraStatus === "error"}><div id="stocktake-reader" className="nxst-reader" /></div>
              <p className={`nxst-camst${cameraStatus === "error" ? " err" : ""}`} role="status">
                {busy ? "กำลังบันทึก…"
                  : cameraStatus === "starting" ? "กำลังเปิดกล้อง…"
                  : cameraStatus === "scanning" ? "เล็งสติ๊กเกอร์อุปกรณ์"
                  : "เปิดกล้องไม่ได้ — พิมพ์รหัส หรือสลับไปค้นจากทะเบียนแทน"}
              </p>
              <div>
                <div className="nxst-manual">
                  <input
                    className="nxst-in"
                    value={manual}
                    onChange={(e) => { setManual(e.target.value); setManualError(null); }}
                    placeholder="หรือพิมพ์รหัสเอง เช่น 11001002"
                    aria-label="พิมพ์รหัสอุปกรณ์"
                    aria-invalid={manualError != null}
                    aria-describedby={manualError ? "stocktake-manual-err" : undefined}
                    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); submitManual(); } }}
                  />
                  {/* คู่กับ Enter เสมอ — คีย์บอร์ดมือถือบางตัว (โดยเฉพาะ Android) ไม่ยิง keydown "Enter" จากปุ่ม Go/Done */}
                  <button type="button" className="nxst-btn solid" disabled={busy} onClick={submitManual}>นับ</button>
                </div>
                {manualError && <p id="stocktake-manual-err" className="nxst-err" role="alert">{manualError}</p>}
              </div>
            </>
          ) : (
            <div className="nxst-legacy">
              <AssetPicker placeholder="ค้นชื่อ รหัส หรือ S/N ทั้งทะเบียน" minQueryLength={2} onPick={(asset: AssetHit) => handleResolved(asset.assetId, "list")} />
            </div>
          )}
        </div>

        <div className="nxst-col">
          <section className="nx-card nxst-feed">
            <h2>เพิ่งนับ</h2>
            {recent.length === 0 ? (
              <div style={{ padding: "0 20px 14px" }}>
                <div className="nxst-empty"><b>ยังไม่ได้นับเครื่องไหน</b>เครื่องที่เพิ่งนับจะขึ้นที่นี่ พร้อมผลว่าตรงทะเบียนหรือไม่</div>
              </div>
            ) : recent.map((r) => (
              <div key={r.scanId} className="nxst-frow">
                <b translate="no">{r.label}</b>
                <small>
                  {r.when} · {r.result === "mismatch" ? `ทะเบียน: ${r.previousLocation || "ยังไม่ระบุ"} → เจอที่ ${r.scannedLocation}` : r.result === "unregistered" ? `สแกนได้แต่ไม่มีในทะเบียน · ${r.scannedLocation}` : r.scannedLocation}
                </small>
                {r.result === "matched" ? <span className="nxst-st ok">ตรงทะเบียน</span>
                  : r.result === "unregistered" ? <span className="nxst-st un">ไม่มีในระบบ</span>
                  : r.confirmed ? <span className="nxst-st ok">ปรับทะเบียนแล้ว</span>
                  : <button type="button" className="nxst-btn sm" disabled={confirmingId === r.scanId} onClick={() => confirmRow(r.scanId)}>{confirmingId === r.scanId ? "กำลังปรับ…" : "ยืนยันย้าย"}</button>}
              </div>
            ))}
          </section>

          <section className="nx-card nxst-feed">
            <h2>ยังไม่นับที่จุดนี้{pendingHere.length > 0 ? ` · ${pendingHere.length.toLocaleString()} เครื่อง` : ""}</h2>
            {!hereKey ? (
              <div style={{ padding: "0 20px 14px" }}>
                <div className="nxst-empty"><b>เลือกจุดที่กำลังนับก่อน</b>เลือกแล้วเครื่องที่ทะเบียนบอกว่าอยู่จุดนั้นจะขึ้นที่นี่ กดนับได้เลยโดยไม่ต้องสแกน</div>
              </div>
            ) : pendingHere.length === 0 ? (
              <div style={{ padding: "0 20px 14px" }}>
                <div className="nxst-empty">
                  <b>{herePlace ? "จุดนี้นับครบแล้ว" : "ทะเบียนไม่มีเครื่องที่จุดนี้"}</b>
                  {herePlace ? "ไปจุดถัดไปได้เลย" : "สแกนได้ตามปกติ ระบบจะถามก่อนย้ายที่ตั้งให้"}
                </div>
              </div>
            ) : (
              <>
                {(showAll ? pendingHere : pendingHere.slice(0, PENDING_SHOWN)).map((r) => (
                  <div key={r.assetId} className="nxst-frow">
                    <b><span translate="no">{r.assetIdStr}</span>{r.deviceName ? ` · ${r.deviceName}` : ""}</b>
                    <small>{r.categoryLabel ?? "ไม่ระบุหมวด"}</small>
                    <button type="button" className="nxst-btn sm" disabled={busy} aria-label={`นับ ${r.assetIdStr}`} onClick={() => handleResolved(r.assetIdStr, "list")}>นับ</button>
                  </div>
                ))}
                {pendingHere.length > PENDING_SHOWN && (
                  <button type="button" className="nxst-more" style={{ display: "flex" }} aria-expanded={showAll} onClick={() => setShowAll((v) => !v)}>
                    {showAll ? "ย่อรายการ" : `ดูอีก ${(pendingHere.length - PENDING_SHOWN).toLocaleString()} เครื่อง`}
                  </button>
                )}
              </>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
