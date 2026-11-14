"use client";

import { Select } from "@/components/ui/select";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "@/components/ui/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { confirmLocationUpdate } from "@/lib/actions/stocktake";
import type { StocktakeMismatchRow, StocktakeNotFoundRow } from "@/lib/actions/stocktake";
import { isAtPlace, type StocktakePlace } from "@/lib/stocktake/stocktake-view.pure";
import { downloadXlsxSingle } from "@/lib/export/xlsx";
import { StocktakeBar, StocktakeProgressCard, type StocktakeTotals, type StocktakeView } from "./stocktake-progress";
import { useCloseSession } from "./close-session-button";
import "@/styles/nx-theme.css";
import "./nx-stocktake.css";

/**
 * หน้ารอบตรวจนับในธีม nx — แบบ A "เส้นทางเดินนับ" (docs/mockups/stocktake-nx-minimal.html)
 * ซ้าย = จุดที่ต้องไป (ที่ตั้งในทะเบียน) กดแล้วตารางขวาเหลือเครื่องของจุดนั้น · ช่องตัวเลขในการ์ดความคืบหน้าใช้แทนแท็บ
 * ตัวเลขของจุดมาจาก buildPlaces (lib/stocktake/stocktake-view.pure.ts) ห้ามนับเองในไฟล์นี้
 */

type MismatchRow = StocktakeMismatchRow & { scannedBy: string | null };
type UnregRow = { scanId: number; rawCode: string; scannedLocation: string; when: string; scannedBy: string | null };

const PER_PAGE = 20;
/** จำนวนจุดที่แสดงก่อนกด "ดูทั้งหมด" (จอแคบเหลือ 5 ด้วย CSS) */
const PLACES_SHOWN = 12;

export function StocktakeRoundView({
  sessionId, title, meta, sessionOpen, note, totals, places, notFound, mismatch, unregistered, initialView,
}: {
  sessionId: number;
  title: string;
  meta: string;
  sessionOpen: boolean;
  note?: string;
  totals: StocktakeTotals;
  /** null = รอบที่ปิดก่อนมีการเก็บจุดไว้ในภาพนิ่ง — ไม่แสดงแผงจุด */
  places: StocktakePlace[] | null;
  notFound: StocktakeNotFoundRow[];
  mismatch: MismatchRow[];
  unregistered: UnregRow[];
  initialView: StocktakeView;
}) {
  const router = useRouter();
  const [view, setView] = useState<StocktakeView>(initialView);
  /** undefined = ไม่กรองจุด · null = กลุ่มที่ทะเบียนยังไม่ระบุที่ตั้ง */
  const [place, setPlace] = useState<string | null | undefined>(undefined);
  const [query, setQuery] = useState("");
  const [site, setSite] = useState("");
  const [category, setCategory] = useState("");
  const [page, setPage] = useState(1);
  const [allPlaces, setAllPlaces] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmingId, setConfirmingId] = useState<number | null>(null);
  const [, startRefresh] = useTransition();
  const menuRef = useRef<HTMLDivElement>(null);
  const closer = useCloseSession(sessionId, Math.max(totals.expected - totals.counted, 0));

  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: PointerEvent) => { if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setMenuOpen(false); };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("pointerdown", onDown); document.removeEventListener("keydown", onKey); };
  }, [menuOpen]);

  const pendingLabel = sessionOpen ? "ยังไม่นับ" : "หาไม่เจอ";
  const siteOptions = useMemo(() => [...new Set(notFound.map((r) => r.siteLabel ?? "ไม่ระบุ"))].sort((a, b) => a.localeCompare(b, "th")), [notFound]);
  const categoryOptions = useMemo(() => [...new Set(notFound.map((r) => r.categoryLabel ?? "ไม่ระบุ"))].sort((a, b) => a.localeCompare(b, "th")), [notFound]);
  const placeLabel = place === undefined ? null : places?.find((p) => p.key === place)?.label ?? place ?? "";

  const q = query.trim().toLowerCase();
  const pendingRows = useMemo(() => notFound.filter((r) =>
    (place === undefined || isAtPlace(r.location, place)) &&
    (!site || (r.siteLabel ?? "ไม่ระบุ") === site) &&
    (!category || (r.categoryLabel ?? "ไม่ระบุ") === category) &&
    (!q || `${r.assetIdStr} ${r.deviceName ?? ""} ${r.categoryLabel ?? ""} ${r.siteLabel ?? ""} ${r.location ?? ""}`.toLowerCase().includes(q)),
  ), [notFound, place, site, category, q]);
  const mismatchRows = useMemo(() => mismatch.filter((r) =>
    !q || `${r.assetIdStr} ${r.deviceName ?? ""} ${r.previousLocation ?? ""} ${r.scannedLocation}`.toLowerCase().includes(q),
  ), [mismatch, q]);
  const unregRows = useMemo(() => unregistered.filter((r) => !q || `${r.rawCode} ${r.scannedLocation}`.toLowerCase().includes(q)), [unregistered, q]);

  const total = view === "pending" ? pendingRows.length : view === "mismatch" ? mismatchRows.length : unregRows.length;
  const pages = Math.max(1, Math.ceil(total / PER_PAGE));
  const current = Math.min(page, pages);
  const from = (current - 1) * PER_PAGE;
  const listTitle = view === "pending" ? pendingLabel : view === "mismatch" ? "ตำแหน่งไม่ตรง" : "ไม่มีในระบบ";

  function pickView(v: StocktakeView) { setView(v); setPlace(undefined); setPage(1); }
  function pickPlace(key: string | null) { setPlace((cur) => (cur === key ? undefined : key)); setView("pending"); setPage(1); }

  async function confirmRow(scanId: number) {
    setConfirmingId(scanId);
    const res = await confirmLocationUpdate({ scanId });
    setConfirmingId(null);
    if (!res.ok) { toast.error(res.error ?? "ปรับตำแหน่งไม่สำเร็จ"); return; }
    toast.success("ปรับตำแหน่งในทะเบียนแล้ว");
    startRefresh(() => router.refresh());
  }

  function exportRows() {
    setMenuOpen(false);
    const rows = view === "pending"
      ? pendingRows.map((r) => ({ "รหัส": r.assetIdStr, "อุปกรณ์": r.deviceName ?? "", "หมวด": r.categoryLabel ?? "", "ที่ตั้งในทะเบียน": r.location ?? "", "สาขา": r.siteLabel ?? "" }))
      : view === "mismatch"
        ? mismatchRows.map((r) => ({ "รหัส": r.assetIdStr, "อุปกรณ์": r.deviceName ?? "", "ทะเบียนบันทึกไว้": r.previousLocation ?? "", "เจอจริงที่": r.scannedLocation, "ผู้นับ": r.scannedBy ?? "", "สถานะ": r.confirmed ? "ปรับทะเบียนแล้ว" : "รอยืนยันย้าย" }))
        : unregRows.map((r) => ({ "รหัสที่สแกน": r.rawCode, "เจอที่": r.scannedLocation, "เมื่อ": r.when, "ผู้สแกน": r.scannedBy ?? "" }));
    if (rows.length === 0) { toast.error("ไม่มีรายการให้ส่งออกตามตัวกรองนี้"); return; }
    downloadXlsxSingle(`ตรวจนับ-${listTitle}`, listTitle, rows);
  }

  const emptyText: Record<StocktakeView, [string, string]> = {
    pending: [sessionOpen ? "นับครบทุกเครื่องแล้ว" : "ไม่มีเครื่องที่หาไม่เจอ", "ไม่มีอุปกรณ์ตามตัวกรองนี้"],
    mismatch: ["ยังไม่มีตำแหน่งที่ต่างจากทะเบียน", "เครื่องที่นับเจอคนละที่กับทะเบียนจะมาอยู่ที่นี่ รอยืนยันย้าย"],
    unreg: ["ยังไม่มีรหัสที่สแกนแล้วไม่พบในระบบ", "รหัสที่สแกนได้แต่ไม่มีในทะเบียนจะมาอยู่ที่นี่"],
  };

  return (
    <div className="nxst">
      {closer.dialog}
      <div className="nxst-page nx-enter">
        <header className="nxst-head">
          <div>
            <Link className="nxst-back" href="/stocktake">← รอบทั้งหมด</Link>
            <h1>{title}</h1>
            <p>{meta}</p>
          </div>
          <div className="nxst-acts">
            {sessionOpen && <Link className="nxst-btn solid" href={`/stocktake/${sessionId}/count`}>{totals.counted > 0 ? "นับต่อ" : "เริ่มนับ"}</Link>}
            <div className="nxst-menu" ref={menuRef}>
              <button type="button" className="nxst-btn ic" aria-label="เพิ่มเติม" aria-haspopup="menu" aria-expanded={menuOpen} onClick={() => setMenuOpen((v) => !v)}>⋯</button>
              {menuOpen && (
                <div className="nxst-pop" role="menu">
                  <button type="button" role="menuitem" onClick={exportRows}>ส่งออก Excel<small>รายการที่กรองอยู่ตอนนี้</small></button>
                  {sessionOpen && (
                    <button type="button" role="menuitem" disabled={closer.pending} onClick={() => { setMenuOpen(false); closer.run(); }}>
                      ปิดรอบ
                      <small>{totals.expected - totals.counted > 0 ? `ยังเหลือ ${(totals.expected - totals.counted).toLocaleString()} เครื่อง จะถูกบันทึกว่า "หาไม่เจอ"` : "นับครบแล้ว บันทึกเป็นการตรวจประจำปี"}</small>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </header>

        <StocktakeProgressCard title="ความคืบหน้า" open={sessionOpen} totals={totals} note={note} pendingLabel={pendingLabel} view={place === undefined ? view : null} onView={pickView} />

        <div className="nxst-split" style={places ? undefined : { gridTemplateColumns: "minmax(0, 1fr)" }}>
          {places && (
            <section className={`nx-card nxst-places${allPlaces ? "" : " short"}`}>
              <div className="nxst-ph">
                <h2>จุดที่ต้องไป</h2>
                <span>ตามที่ตั้งในทะเบียน · กดเพื่อดูเครื่องของจุดนั้น</span>
              </div>
              {(allPlaces ? places : places.slice(0, PLACES_SHOWN)).map((p) => {
                const left = p.expected - p.counted;
                return (
                  <button key={p.key ?? "\u0000"} type="button" className={`nxst-place${left === 0 ? " done" : ""}`} aria-pressed={place === p.key} onClick={() => pickPlace(p.key)}>
                    <b>
                      {p.label}
                      {p.key === null && sessionOpen && <small>นับเจอที่ไหน ระบบจะถามก่อนบันทึกที่ตั้งนั้น</small>}
                    </b>
                    <span className="n">{left === 0 ? `ครบ ${p.expected.toLocaleString()}` : `เหลือ ${left.toLocaleString()} / ${p.expected.toLocaleString()}`}</span>
                    <StocktakeBar counted={p.counted} mismatch={p.mismatch} expected={p.expected} />
                  </button>
                );
              })}
              {places.length > 5 && (
                <button type="button" className="nxst-more" data-all={places.length > PLACES_SHOWN} aria-expanded={allPlaces} onClick={() => setAllPlaces((v) => !v)}>
                  {allPlaces ? "ย่อรายการ" : `ดูทั้ง ${places.length.toLocaleString()} จุด`}
                </button>
              )}
            </section>
          )}

          <section className="nx-card nxst-list">
            <div className="nxst-lh">
              <div className="nxst-lt">
                <h2>{listTitle}<small>{total.toLocaleString()} รายการ</small></h2>
                {place !== undefined && (
                  <span className="nxst-tag">{placeLabel}<button type="button" aria-label="เลิกกรองจุดนี้" onClick={() => { setPlace(undefined); setPage(1); }}>×</button></span>
                )}
              </div>
              <div className="nxst-tools">
                <input className="nxst-in" type="search" value={query} onChange={(e) => { setQuery(e.target.value); setPage(1); }} placeholder={view === "unreg" ? "ค้นหารหัส ที่พบ" : "ค้นหารหัส ชื่อ หมวด ที่ตั้ง"} aria-label="ค้นหา" />
                {view === "pending" && (
                  <>
                    <Select className="nxst-in" value={site} onChange={(e) => { setSite(e.target.value); setPage(1); }} aria-label="สาขา">
                      <option value="">ทุกสาขา</option>
                      {siteOptions.map((s) => <option key={s} value={s}>{s}</option>)}
                    </Select>
                    <Select className="nxst-in" value={category} onChange={(e) => { setCategory(e.target.value); setPage(1); }} aria-label="หมวด">
                      <option value="">ทุกหมวด</option>
                      {categoryOptions.map((c) => <option key={c} value={c}>{c}</option>)}
                    </Select>
                  </>
                )}
                {sessionOpen && view === "pending" && typeof place === "string" && (
                  <Link className="nxst-btn" href={`/stocktake/${sessionId}/count?at=${encodeURIComponent(place)}`}>นับที่จุดนี้</Link>
                )}
              </div>
            </div>

            {total === 0 ? (
              <div style={{ padding: "0 22px 16px" }}>
                <div className="nxst-empty"><b>{emptyText[view][0]}</b>{emptyText[view][1]}</div>
              </div>
            ) : (
              <>
                <table className="nxst-tbl">
                  {view === "pending" && (
                    <>
                      <thead><tr><th>รหัส</th><th>อุปกรณ์</th><th>ที่ตั้งในทะเบียน</th><th>สาขา</th></tr></thead>
                      <tbody>
                        {pendingRows.slice(from, from + PER_PAGE).map((r) => (
                          <tr key={r.assetId}>
                            <td><Link className="nxst-id" href={`/assets/item/${r.assetIdStr}`} translate="no">{r.assetIdStr}</Link></td>
                            <td className="c2">{r.deviceName ?? "ไม่มีชื่อเครื่อง"}<div className="mu">{r.categoryLabel ?? "ไม่ระบุหมวด"}</div></td>
                            <td className="c2 mu">{r.location?.trim() || "ยังไม่ระบุ"}</td>
                            <td className="c2 mu">{r.siteLabel ?? "ไม่ระบุสาขา"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </>
                  )}
                  {view === "mismatch" && (
                    <>
                      <thead><tr><th>รหัส</th><th>ทะเบียนบันทึกไว้</th><th>เจอจริงที่</th><th>ผู้นับ</th><th><span className="nx-sr">สถานะ</span></th></tr></thead>
                      <tbody>
                        {mismatchRows.slice(from, from + PER_PAGE).map((r) => (
                          <tr key={r.scanId}>
                            <td><Link className="nxst-id" href={`/assets/item/${r.assetIdStr}`} translate="no">{r.assetIdStr}</Link>{r.deviceName && <div className="mu">{r.deviceName}</div>}</td>
                            <td className="c2 mu">{r.previousLocation || "ยังไม่ระบุ"}</td>
                            <td className="c2">{r.scannedLocation}</td>
                            <td className="c2 mu">{r.scannedBy ?? "ไม่ทราบผู้นับ"}</td>
                            <td className="act">
                              {r.confirmed
                                ? <span className="nxst-st ok">ปรับทะเบียนแล้ว</span>
                                : sessionOpen
                                  ? <button type="button" className="nxst-btn sm" disabled={confirmingId === r.scanId} onClick={() => confirmRow(r.scanId)}>{confirmingId === r.scanId ? "กำลังปรับ…" : "ยืนยันย้าย"}</button>
                                  : <span className="nxst-st mm">ไม่ได้ปรับทะเบียน</span>}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </>
                  )}
                  {view === "unreg" && (
                    <>
                      <thead><tr><th>รหัสที่สแกน</th><th>เจอที่</th><th>เมื่อ</th><th>ผู้สแกน</th></tr></thead>
                      <tbody>
                        {unregRows.slice(from, from + PER_PAGE).map((r) => (
                          <tr key={r.scanId}>
                            <td><span className="nxst-id" translate="no">{r.rawCode}</span></td>
                            <td className="c2">{r.scannedLocation || "ไม่ได้ระบุ"}</td>
                            <td className="c2 mu">{r.when}</td>
                            <td className="c2 mu">{r.scannedBy ?? "ไม่ทราบผู้สแกน"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </>
                  )}
                </table>
                <div className="nxst-pager">
                  <span>{(from + 1).toLocaleString()}–{Math.min(from + PER_PAGE, total).toLocaleString()} จาก {total.toLocaleString()}</span>
                  <div>
                    <button type="button" className="nxst-btn sm" disabled={current === 1} onClick={() => setPage(current - 1)}>ก่อนหน้า</button>
                    <button type="button" className="nxst-btn sm" disabled={current === pages} onClick={() => setPage(current + 1)}>ถัดไป</button>
                  </div>
                </div>
              </>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
