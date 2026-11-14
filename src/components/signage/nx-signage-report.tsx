"use client";

import { Select } from "@/components/ui/select";
import { DatePicker } from "@/components/ui/date-picker";
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import Link from "@/components/ui/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { TH_TIME_ZONE } from "@/lib/utils";
import type { PlayReportData } from "@/lib/signage/play-report-load";
import {
  type CellKind, type MediaRow, type ScreenRow, type Status,
  listDays, mediaReport, screenReport,
  MAX_CUSTOM_DAYS,
} from "@/lib/signage/play-report.pure";
import {
  MEDIA_STATUS, SCREEN_STATUS, dayLabel, durLabel, fullDayLabel, gapText, hours1, mediaPill, nf, rangeLabel, screenPill, weekdayLabel,
} from "@/lib/signage/play-report-format.pure";
import { mediaColors } from "./signage-shared";
import "@/styles/nx-theme.css";
import "./nx-signage.css";
import "./nx-signage-report.css";

// รายงานการออกอากาศ แบบ A "สมุดบันทึก" + ตารางสีรายชั่วโมงของแบบ B ในแผงต่อจอ (docs/mockups/signage-report.src.html)
// สูตรทั้งหมดอยู่ที่ lib/signage/play-report.pure.ts — หน้านี้แค่แสดงผล (PDF/Excel ใช้สูตรเดียวกัน)

type View = "media" | "screen";
type Filter = Status | null;
const PAGE = 20;
const RANGES: [string, string][] = [["7", "7 วัน"], ["14", "14 วัน"], ["m", "เดือนนี้"], ["pm", "เดือนก่อน"]];

const TONE: Record<Status | "all", string> = { all: "var(--nx-soft)", ok: "var(--nx-ok)", part: "var(--nx-warn)", none: "var(--nx-crit)" };
const CELL_TITLE: Record<CellKind, string> = {
  down: "ควรเปิดแต่ไม่ส่งสัญญาณ", closed: "ปิด / ยังไม่ถึงเวลา", idle: "เปิดแต่ขึ้นจอพัก", l1: "เล่นสื่อ <20 นาที", l2: "เล่นสื่อ 20–40 นาที", l3: "เล่นสื่อ >40 นาที", on: "ออนไลน์",
};

type Exporters = {
  xlsx: (a: { view: View; media: MediaRow[]; screens: ScreenRow[] }) => Promise<void>;
  pdf: (a: { view: View; media: MediaRow[]; screens: ScreenRow[] }) => Promise<void>;
  proof: (row: MediaRow) => Promise<void>;
};

export function NxSignageReport({ data, initial, preparedBy }: {
  data: PlayReportData;
  initial: { view: View; filter: Filter; id: string | null };
  preparedBy: string;
}) {
  // ตัวส่งออก — โหลดไลบรารี PDF/Excel ตอนกดเท่านั้น (ไม่ถ่วงการเปิดหน้า) · ใช้สูตรเดียวกับหน้าจอ
  const exporters = useMemo<Exporters>(() => {
    const stamp = () => new Intl.DateTimeFormat("th-TH", { timeZone: TH_TIME_ZONE, dateStyle: "medium", timeStyle: "short" }).format(new Date());
    const siteLabel = data.siteId !== null ? data.sites.find((x) => x.id === data.siteId)?.name ?? "สาขาที่เลือก" : "ทุกสาขา";
    const args = (a: { view: View; media: MediaRow[]; screens: ScreenRow[] }) => ({
      ...a, rangeLabel: rangeLabel(data.range), siteLabel, firstDay: data.firstDay, screenList: data.screens, stats: data.stats, generatedAt: stamp(),
    });
    const fname = (s: string) => s.replace(/[\/:*?"<>|]+/g, " ").trim().slice(0, 80);
    const guard = async (f: () => Promise<void>) => {
      try { await f(); } catch (e) { console.error("signage report export failed", e); toast.error("ส่งออกไม่สำเร็จ: " + (e as Error).message); }
    };
    return {
      xlsx: (a) => guard(async () => {
        const [{ buildSignagePlayXlsx }, { downloadXlsxAoaStyled }] = await Promise.all([import("@/lib/export/signage-play-spec"), import("@/lib/export/xlsx-styled")]);
        await downloadXlsxAoaStyled(`รายงานออกอากาศ_${data.range.from}_${data.range.to}.xlsx`, buildSignagePlayXlsx(args(a)));
      }),
      pdf: (a) => guard(async () => {
        const [{ buildSignagePlaySpec }, { downloadReportPdf }] = await Promise.all([import("@/lib/export/signage-play-spec"), import("@/lib/export/report-document")]);
        await downloadReportPdf(buildSignagePlaySpec(args(a)), `รายงานออกอากาศ_${a.view === "media" ? "ต่อสื่อ" : "ต่อจอ"}_${data.range.from}_${data.range.to}.pdf`);
      }),
      proof: (row) => guard(async () => {
        const [{ buildSignageProofSpec }, { downloadReportPdf }] = await Promise.all([import("@/lib/export/signage-play-spec"), import("@/lib/export/report-document")]);
        await downloadReportPdf(
          buildSignageProofSpec({ row, screens: data.screens, rangeLabel: rangeLabel(data.range), preparedBy, generatedAt: stamp() }),
          `ใบยืนยันการออกอากาศ_${fname(row.name)}_${data.range.from}_${data.range.to}.pdf`,
        );
      }),
    };
  }, [data, preparedBy]);
  const router = useRouter();
  const [view, setView] = useState<View>(initial.view);
  const [filter, setFilter] = useState<Filter>(initial.filter);
  const [sel, setSel] = useState<string | null>(initial.id);
  const [page, setPage] = useState(0);
  const [custom, setCustom] = useState<{ from: string; to: string }>(data.range);
  const [busy, setBusy] = useState<string | null>(null);
  const customOn = !RANGES.some(([k]) => k === data.rangeKey);
  const customDays = Math.round((Date.parse(custom.to) - Date.parse(custom.from)) / 86_400_000) + 1 || 0;

  const nowMs = Date.parse(data.nowISO);
  const mediaRows = useMemo(() => mediaReport({ stats: data.stats, media: data.media, screens: data.screens, range: data.range, dataFrom: data.firstDay }), [data]);
  const screenRows = useMemo(() => screenReport({ stats: data.stats, screens: data.screens, range: data.range, holidays: data.holidays, nowMs, dataFrom: data.firstDay, firstByScreen: data.firstByScreen }), [data, nowMs]);
  const mediaName = useMemo(() => new Map(mediaRows.map((m) => [m.key, m.name])), [mediaRows]);
  const screenName = useMemo(() => new Map(data.screens.map((s) => [s.id, s.name])), [data.screens]);

  // มุมมอง/ตัวกรอง/แถวที่เลือก เก็บใน URL (แชร์ลิงก์ได้) โดยไม่โหลดหน้าใหม่
  useEffect(() => {
    const u = new URL(window.location.href);
    u.searchParams.set("view", view);
    if (filter) u.searchParams.set("f", filter); else u.searchParams.delete("f");
    if (sel) u.searchParams.set("id", sel); else u.searchParams.delete("id");
    window.history.replaceState(window.history.state, "", u);
  }, [view, filter, sel]);

  const go = (patch: Record<string, string | null>) => {
    const u = new URL(window.location.href);
    for (const [k, v] of Object.entries(patch)) { if (v === null) u.searchParams.delete(k); else u.searchParams.set(k, v); }
    u.searchParams.delete("id");
    router.replace(`${u.pathname}?${u.searchParams.toString()}`);
  };

  const noData = data.firstDay === null || data.firstDay > data.range.to;
  const allMedia = mediaRows.filter((r) => r.daysPlanned > 0 || r.plays > 0 || r.seconds > 0);
  const listM = allMedia.filter((r) => !filter || r.status === filter);
  const listS = screenRows.filter((r) => !filter || r.status === filter);
  const list = view === "media" ? listM : listS;
  const pages = Math.max(1, Math.ceil(list.length / PAGE));
  const pg = Math.min(page, pages - 1);
  const curM = view === "media" ? listM.find((r) => r.key === sel) ?? listM[0] ?? null : null;
  const curS = view === "screen" ? listS.find((r) => String(r.id) === sel) ?? listS[0] ?? null : null;

  const plays = allMedia.reduce((a, r) => a + r.plays, 0);
  const secs = allMedia.reduce((a, r) => a + r.seconds, 0);
  const reporting = screenRows.filter((r) => r.status !== "none").length;
  const counts = (rows: { status: Status }[]) => ({ ok: rows.filter((r) => r.status === "ok").length, part: rows.filter((r) => r.status === "part").length, none: rows.filter((r) => r.status === "none").length });
  const cnt = view === "media" ? counts(allMedia) : counts(screenRows);
  const labels = view === "media" ? MEDIA_STATUS : SCREEN_STATUS;

  const run = async (k: string, f: () => Promise<void>) => { setBusy(k); try { await f(); } finally { setBusy(null); } };
  const exportArgs = { view, media: view === "media" ? listM : allMedia, screens: view === "screen" ? listS : screenRows };

  return (
    <div className="nxsn nxsrp nx-enter">
      <section className="nxsn-card nxsn-top" aria-label="สรุป">
        <div>
          <div className="nx-k"><Link href="/signage" className="nxsrp-crumb">จอประชาสัมพันธ์</Link> › รายงานการออกอากาศ</div>
          {view === "media"
            ? <div className="nxsn-num">{nf.format(plays)}<small> ครั้งที่เล่นจบ · {durLabel(secs)}</small></div>
            : <div className="nxsn-num">{reporting}<small> / {screenRows.length} จอที่ส่งยอดเข้ามา</small></div>}
          <div className="nxsn-sub">
            {view === "media"
              ? `${allMedia.length} สื่อ บน ${data.screens.length} จอ`
              : `ออนไลน์เฉลี่ย ${hours1(avg(screenRows.map((r) => r.onlineSecPerDay)))} ชม./วัน ต่อจอ`}
          </div>
        </div>
        <div className="nxsn-acts">
          <button type="button" className="nx-chip" disabled={!exporters || busy !== null || noData} onClick={() => exporters && run("xlsx", () => exporters.xlsx(exportArgs))}>
            {busy === "xlsx" ? "กำลังสร้าง…" : "ส่งออก Excel"}
          </button>
          <button type="button" className="nxsn-go" disabled={!exporters || busy !== null || noData} onClick={() => exporters && run("pdf", () => exporters.pdf(exportArgs))}>
            {busy === "pdf" ? "กำลังสร้าง…" : "พิมพ์ PDF"}
          </button>
        </div>
        <div className="nxsrp-ctl">
          <div>
            <div className="nx-seg" role="group" aria-label="มุมมอง">
              <button type="button" aria-pressed={view === "media"} onClick={() => { setView("media"); setFilter(null); setSel(null); setPage(0); }}>ต่อสื่อ</button>
              <button type="button" aria-pressed={view === "screen"} onClick={() => { setView("screen"); setFilter(null); setSel(null); setPage(0); }}>ต่อจอ</button>
            </div>
            <div className="nx-seg" role="group" aria-label="ช่วงวัน">
              {RANGES.map(([k, l]) => <button key={k} type="button" aria-pressed={data.rangeKey === k} onClick={() => go({ range: k })}>{l}</button>)}
              <button type="button" aria-pressed={customOn} onClick={() => go({ range: `${custom.from}..${custom.to}` })}>กำหนดเอง</button>
            </div>
            {data.sites.length > 1 && (
              <label className="nxsrp-sel">
                <span>สาขา</span>
                <Select value={data.siteId ?? ""} onChange={(e) => go({ site: e.target.value || null })}>
                  <option value="">ทั้งหมด</option>
                  {data.sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </Select>
              </label>
            )}
          </div>
          <span className="nxsrp-range">{rangeLabel(data.range)} · นับจากทีวีจริง{data.firstDay ? ` เริ่มนับ ${fullDayLabel(data.firstDay)}` : ""}</span>
        </div>
        {customOn && (
          <form className="nxsrp-custom" onSubmit={(e) => { e.preventDefault(); go({ range: `${custom.from}..${custom.to}` }); }}>
            <label><span>ตั้งแต่</span><DatePicker value={custom.from} onChange={(nv: string) => setCustom({ ...custom, from: nv })} max={data.todayISO} quick="from" /></label>
            <label><span>ถึง</span><DatePicker value={custom.to} onChange={(nv: string) => setCustom({ ...custom, to: nv })} max={data.todayISO} quick="to" /></label>
            <button type="submit" className="nx-chip" disabled={customDays < 1 || customDays > MAX_CUSTOM_DAYS}>ใช้ช่วงนี้</button>
            {customDays > MAX_CUSTOM_DAYS && <span role="alert" className="nxsrp-limit">เลือกได้ไม่เกิน {MAX_CUSTOM_DAYS} วัน (ตอนนี้ {customDays} วัน)</span>}
          </form>
        )}
        <div className="nxsn-strip nxsrp-tiles" role="group" aria-label="สรุป — กดเพื่อกรอง">
          {(["all", "ok", "part", "none"] as const).map((k) => (
            <button key={k} type="button" className="nxsn-k" aria-pressed={(filter ?? "all") === k}
              onClick={() => { setFilter(k === "all" || filter === k ? null : k); setPage(0); setSel(null); }}>
              <b>{k === "all" ? (view === "media" ? allMedia.length : screenRows.length) : cnt[k]}</b>
              <span><i className="nxsn-dot" style={{ background: TONE[k] }} /><em>{k === "all" ? (view === "media" ? "สื่อทั้งหมด" : "จอทั้งหมด") : labels[k]}</em></span>
            </button>
          ))}
        </div>
      </section>

      <section className="nxsn-card">
        {data.screens.length === 0 ? (
          <p className="nxsrp-empty">ยังไม่มีจอ — เพิ่มจอที่หน้า <Link href="/signage">จอประชาสัมพันธ์</Link> ก่อน</p>
        ) : noData ? (
          <p className="nxsrp-empty">ยังไม่มีข้อมูลในช่วงนี้ — {data.firstDay ? `ทีวีเริ่มส่งยอด ${fullDayLabel(data.firstDay)}` : "ทีวียังไม่เคยส่งยอดการเล่น (เริ่มนับหลังทีวีโหลดหน้าเล่นรุ่นใหม่)"}</p>
        ) : list.length === 0 ? (
          <p className="nxsrp-empty">ไม่มีรายการตามตัวกรองนี้ <button type="button" className="nx-chip" onClick={() => setFilter(null)}>ล้างตัวกรอง</button></p>
        ) : (
          <div className="nxsrp-a">
            <div className="nxsrp-main">
              <div className="nxsn-head">
                <h2>{view === "media" ? "สื่อที่ออกอากาศในช่วงนี้" : "จอในช่วงนี้"}</h2>
                <p>{view === "media" ? "กดแถวเพื่อดูรายจอ — ครั้ง = เล่นจนจบ" : "ออนไลน์ = เวลาที่ทีวีส่งยอดเข้ามา เทียบกับเวลาเปิดจอ"}</p>
              </div>
              <div className="nxsrp-scroll">
                {view === "media" ? (
                  <table className="nxsrp-tbl">
                    <thead><tr><th>สื่อ</th><th className="n">ครั้ง</th><th className="n">เวลาบนจอ</th><th className="n">วันที่ขึ้นจอ</th><th>จอที่เล่นจริง</th></tr></thead>
                    <tbody>
                      {listM.slice(pg * PAGE, pg * PAGE + PAGE).map((r) => (
                        <tr key={r.key} tabIndex={0} className={r.key === curM?.key ? "on" : ""} aria-selected={r.key === curM?.key}
                          onClick={() => setSel(r.key)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setSel(r.key); } }}>
                          <td><div className="c"><Thumb row={r} /><span className="nm"><b title={r.name}>{r.name}</b><em>{r.typeLabel}{r.owner ? ` · ${r.owner}` : ""}</em></span></div></td>
                          <td className="n"><div className="c" data-u="ครั้ง">{nf.format(r.plays)}</div></td>
                          <td className="n"><div className="c" data-u="บนจอ">{durLabel(r.seconds)}</div></td>
                          <td className="n"><div className="c" data-u="วัน">{r.daysAired}/{r.daysPlanned}</div></td>
                          <td><div className="c"><span className={`nxsrp-pill ${r.status}`}><i />{mediaPill(r)}</span></div></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <table className="nxsrp-tbl">
                    <thead><tr><th>จอ</th><th className="n">ออนไลน์/วัน</th><th className="n">ครั้ง</th><th>สถานะ</th></tr></thead>
                    <tbody>
                      {listS.slice(pg * PAGE, pg * PAGE + PAGE).map((r) => (
                        <tr key={r.id} tabIndex={0} className={r.id === curS?.id ? "on" : ""} aria-selected={r.id === curS?.id}
                          onClick={() => setSel(String(r.id))} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setSel(String(r.id)); } }}>
                          <td><div className="c"><span className="nm"><b title={r.name}>{r.name}</b><em>{r.siteName}</em></span></div></td>
                          <td className="n"><div className="c" data-u="ออนไลน์/วัน">{hours1(r.onlineSecPerDay)} / {r.expectedMinPerDay === null ? "—" : (r.expectedMinPerDay / 60).toFixed(1)} ชม.</div></td>
                          <td className="n"><div className="c" data-u="ครั้ง">{nf.format(r.plays)}</div></td>
                          <td><div className="c"><span className={`nxsrp-pill ${r.status}`}><i />{screenPill(r)}</span></div></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
              {pages > 1 && (
                <div className="nxsrp-pager">
                  <span>{pg * PAGE + 1}–{Math.min(list.length, pg * PAGE + PAGE)} จาก {list.length}</span>
                  <button type="button" className="nx-chip" disabled={pg === 0} aria-label="หน้าก่อนหน้า" onClick={() => setPage(pg - 1)}>‹</button>
                  <button type="button" className="nx-chip" disabled={pg >= pages - 1} aria-label="หน้าถัดไป" onClick={() => setPage(pg + 1)}>›</button>
                </div>
              )}
            </div>
            {view === "media" && curM && (
              <MediaSide row={curM} screenName={screenName} busy={busy === "proof"} onProof={exporters ? () => run("proof", () => exporters.proof(curM)) : null} />
            )}
            {view === "screen" && curS && (
              <ScreenSide row={curS} data={data} mediaName={mediaName} />
            )}
          </div>
        )}
      </section>
    </div>
  );
}

function avg(xs: (number | null)[]): number | null {
  const v = xs.filter((x): x is number => x !== null);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}

function Thumb({ row }: { row: MediaRow }) {
  const style: CSSProperties = row.thumbUrl ? { backgroundImage: `url("${row.thumbUrl.replace(/"/g, "%22")}")` } : mediaColors(row.refId);
  return <i className={`nxsrp-thumb${row.thumbUrl ? " img" : ""}${row.kind === "bcast" ? " bc" : ""}`} style={style} aria-hidden="true" />;
}

function MediaSide({ row, screenName, busy, onProof }: { row: MediaRow; screenName: Map<number, string>; busy: boolean; onProof: (() => void) | null }) {
  const maxS = Math.max(1, ...row.perScreen.map((p) => p.plays));
  const maxD = Math.max(1, ...row.perDay.map((p) => p.plays));
  return (
    <aside className="nxsrp-side" aria-label="รายละเอียดสื่อ">
      <div><h3>{row.name}</h3><div className="sub">{row.typeLabel}{row.owner ? ` · ผู้ลง ${row.owner}` : ""}</div></div>
      <div className="nxsrp-kv">
        <div><b>{nf.format(row.plays)}</b><span>ครั้ง</span></div>
        <div><b className="sm">{durLabel(row.seconds)}</b><span>บนจอ</span></div>
        <div><b>{row.playedIds.length}/{row.targetIds.length}</b><span>จอ</span></div>
      </div>
      <h4 className="nxsrp-h4">รายจอ (ครั้ง)</h4>
      <div className="nxsrp-bars">
        {row.perScreen.length === 0 && <p className="nxsrp-note">ไม่มีจอเป้าหมาย</p>}
        {row.perScreen.map((p) => {
          const miss = p.inTarget && p.plays === 0 && p.seconds === 0;
          const name = screenName.get(p.screenId) ?? `จอ #${p.screenId}`;
          return (
            <div key={p.screenId} className="nxsrp-bar">
              <span title={name}>{name}{p.inTarget ? "" : " (นอกเป้าหมาย)"}</span>
              <i><s className={miss ? "crit" : ""} style={{ width: miss ? "100%" : `${(p.plays / maxS) * 100}%` }} /></i>
              <em>{miss ? "ไม่ได้เล่น" : nf.format(p.plays)}</em>
            </div>
          );
        })}
      </div>
      <h4 className="nxsrp-h4">รายวัน (ครั้ง)</h4>
      <div className="nxsrp-days" style={{ gridTemplateColumns: `repeat(${row.perDay.length}, minmax(0, 1fr))` }}>
        {row.perDay.map((p) => <i key={p.day} className={p.plays === 0 ? "z" : ""} style={{ height: p.plays === 0 ? "3%" : `${Math.max(6, (p.plays / maxD) * 100)}%` }} title={`${dayLabel(p.day)} · ${nf.format(p.plays)} ครั้ง`} />)}
      </div>
      {row.perDay.length > 0 && <div className="nxsrp-daysl"><span>{dayLabel(row.perDay[0].day)}</span><span>{dayLabel(row.perDay[row.perDay.length - 1].day)}</span></div>}
      {onProof && (
        <div className="nxsn-acts"><button type="button" className="nx-chip" disabled={busy} onClick={onProof}>{busy ? "กำลังสร้าง…" : "พิมพ์ใบยืนยันการออกอากาศ (สื่อนี้)"}</button></div>
      )}
    </aside>
  );
}

function ScreenSide({ row, data, mediaName }: { row: ScreenRow; data: PlayReportData; mediaName: Map<string, string> }) {
  const scr = data.screens.find((s) => s.id === row.id)!;
  const days = listDays(data.range);
  // ชั่วโมงที่แสดง: ครอบเวลาเปิดจอ + ชั่วโมงที่มีกิจกรรมจริง
  const active = days.flatMap((d) => row.cells[d].flatMap((c, h) => (c === "closed" ? [] : [h])));
  const openH = Number(scr.hours.open.slice(0, 2)), closeH = Math.ceil((Number(scr.hours.close.slice(0, 2)) * 60 + Number(scr.hours.close.slice(3, 5))) / 60);
  const h0 = Math.min(openH, ...active), h1 = Math.max(closeH - 1, ...active);
  const hrs = Array.from({ length: h1 - h0 + 1 }, (_, i) => h0 + i);
  const maxM = Math.max(1, ...row.perMedia.map((p) => p.plays));
  return (
    <aside className="nxsrp-side" aria-label="รายละเอียดจอ">
      <div><h3>{row.name}</h3><div className="sub">{row.siteName} · เปิดจอ {scr.hours.open}–{scr.hours.close}</div></div>
      <div className="nxsrp-kv">
        <div><b>{hours1(row.onlineSecPerDay)}</b><span>ชม./วัน</span></div>
        <div><b>{nf.format(row.plays)}</b><span>ครั้ง</span></div>
        <div><b>{row.gaps.length}</b><span>ช่วงผิดปกติ</span></div>
      </div>
      <h4 className="nxsrp-h4">รายชั่วโมง</h4>
      <div className="nxsrp-heat" style={{ "--h": hrs.length } as CSSProperties}>
        <span />
        <div className="hh">{hrs.map((h) => <span key={h}>{String(h).padStart(2, "0")}</span>)}</div>
        {days.map((d) => (
          <div key={d} className="row">
            <span className="dl">{weekdayLabel(d)} {dayLabel(d)}</span>
            <div className="cells">{hrs.map((h) => <i key={h} className={row.cells[d][h]} title={`${dayLabel(d)} ${String(h).padStart(2, "0")}:00 · ${CELL_TITLE[row.cells[d][h]]}`} />)}</div>
          </div>
        ))}
      </div>
      <div className="nxsrp-lg">
        <span><i className="l3" />เล่นสื่อ (เข้ม = มาก)</span><span><i className="idle" />เปิดแต่ขึ้นจอพัก</span><span><i className="down" />ควรเปิดแต่ไม่ส่งสัญญาณ</span><span><i className="closed" />ปิด</span>
      </div>
      <h4 className="nxsrp-h4">ช่วงที่ผิดปกติ</h4>
      {row.gaps.length === 0 ? <p className="nxsrp-note">ไม่มี — ส่งยอดครบทุกชั่วโมงที่เปิดจอ</p> : (
        <ul className="nxsrp-gaps">
          {row.gaps.slice(0, 30).map((g, i) => { const [a, b, c] = gapText(g); return <li key={i}><b>{a}</b><b>{b}</b><span>{c}</span></li>; })}
          {row.gaps.length > 30 && <li><span>และอีก {row.gaps.length - 30} ช่วง (ดูทั้งหมดใน Excel)</span></li>}
        </ul>
      )}
      <h4 className="nxsrp-h4">สื่อที่เล่นบนจอนี้ (ครั้ง)</h4>
      <div className="nxsrp-bars">
        {row.perMedia.length === 0 && <p className="nxsrp-note">ไม่มี</p>}
        {row.perMedia.slice(0, 10).map((p) => {
          const n = mediaName.get(p.key) ?? p.key;
          return <div key={p.key} className="nxsrp-bar"><span title={n}>{n}</span><i><s style={{ width: `${(p.plays / maxM) * 100}%` }} /></i><em>{nf.format(p.plays)}</em></div>;
        })}
      </div>
      <div className="nxsn-acts"><Link href="/signage" className="nx-chip">ไปหน้าจอประชาสัมพันธ์</Link></div>
    </aside>
  );
}
