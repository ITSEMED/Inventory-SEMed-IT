"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import QRCode from "qrcode";
import { Plus, QrCode } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Field } from "@/components/ui/field";
import { Button } from "@/components/ui/button";
import { FullscreenPortal } from "@/components/ui/fullscreen-portal";
import { NX_DLG, nxFontVars } from "@/styles/nx-fonts";
import { TH_TIME_ZONE } from "@/lib/utils";
import {
  DEVICE_GROUP_LABEL, PASSWORD_METER_MONTHS, WIFI_SECURITIES, WIFI_SECURITY_LABEL, ageLabel, isPasswordOld, matchesQuery, wifiQrPayload,
  type WifiSecurity,
} from "@/lib/network/wifi.pure";
import type { LoginDeviceRow, WifiPageData, WifiRow } from "@/lib/network/wifi-load";
import {
  createWifiNetwork, deleteWifiNetwork, getCredentialHistory, revealWifiPassword, saveDeviceLogins, updateWifiNetwork,
  type CredentialEvent, type WifiInput,
} from "@/lib/actions/wifi";
import { revealNetworkLogin } from "@/lib/actions/secrets";
import { WifiNetworkDialog } from "./wifi-network-dialog";
import "@/styles/nx-theme.css";
import "./nx-wifi.css";

/**
 * WiFi และรหัสอุปกรณ์ แบบ B "ตู้กุญแจ" (docs/mockups/wifi-keys-b.html — ผู้ใช้เลือก 2569-10-27)
 * รายการรวมทุกสาขา: แท็บ WiFi | อุปกรณ์ → ชิปสาขา + ธงเตือน → กดแถว → แผงขวา (รหัส · QR · ประวัติ)
 * รหัสไม่ลงเบราว์เซอร์จนกว่าจะกดดู (ลง audit ทุกครั้ง) และซ่อนเองใน 30 วินาที · ตรรกะล้วนอยู่ที่ lib/network/wifi.pure.ts
 */

export type WifiCaps = { reveal: boolean; create: boolean; update: boolean; remove: boolean; editDevice: boolean };
type Kind = "wifi" | "dev";
const PER = 12;
const HIDE_MS = 30_000;
/** แผงเป็นแผ่นเต็มจอเมื่อกรอบหน้ากว้างไม่ถึงค่านี้ — ตรงกับ @container ของ .nxwk-body ใน nx-wifi.css */
const NARROW_PX = 980;

const keyOf = (kind: Kind, id: number) => `${kind === "wifi" ? "n" : "d"}${id}`;
const fmtWhen = (iso: string) => new Date(iso).toLocaleString("th-TH", { timeZone: TH_TIME_ZONE, day: "numeric", month: "short", year: "2-digit", hour: "2-digit", minute: "2-digit" });
const fmtDay = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("th-TH", { timeZone: "UTC", day: "numeric", month: "short", year: "2-digit" });
const qrDataUrl = (payload: string) => QRCode.toDataURL(payload, { margin: 1, width: 600, errorCorrectionLevel: "M" });

async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}

export function NxWifiKeys({ data, can }: { data: WifiPageData; can: WifiCaps }) {
  const router = useRouter();
  const { sites, networks, devices, today } = data;
  const siteById = useMemo(() => new Map(sites.map((s) => [s.id, s])), [sites]);
  const siteName = (id: number | null) => (id != null ? siteById.get(id)?.name : null) ?? "ไม่ระบุสาขา";
  const siteShort = (id: number | null) => (id != null ? siteById.get(id)?.short : null) ?? "ไม่ระบุสาขา";

  const [kind, setKind] = useState<Kind>("wifi");
  const [site, setSite] = useState<number | "all">("all");
  const [flag, setFlag] = useState(false);
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [sel, setSel] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [narrow, setNarrow] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  // วัดกรอบหน้า (ไม่ใช่จอ) — แถบเมนูกินที่ไปแล้ว ~370px
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setNarrow(e.contentRect.width < NARROW_PX));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const oldCount = networks.filter((n) => isPasswordOld(n.security, n.ageMonths)).length;
  const missCount = devices.filter((d) => !d.hasPassword).length;

  const wifiItems = useMemo(() => networks.filter((n) =>
    (site === "all" || n.siteId === site) && (!flag || isPasswordOld(n.security, n.ageMonths)) &&
    matchesQuery([n.ssid, n.note, WIFI_SECURITY_LABEL[n.security], siteById.get(n.siteId)?.name], q)), [networks, site, flag, q, siteById]);
  const devItems = useMemo(() => devices.filter((d) =>
    (site === "all" || d.siteId === site) && (!flag || !d.hasPassword) &&
    matchesQuery([d.code, d.type, d.brand, d.model, d.name, d.location, d.ip, d.loginUser, d.siteId != null ? siteById.get(d.siteId)?.name : null], q)), [devices, site, flag, q, siteById]);
  const items: (WifiRow | LoginDeviceRow)[] = kind === "wifi" ? wifiItems : devItems;
  const pages = Math.max(1, Math.ceil(items.length / PER));
  const pg = Math.min(page, pages);
  const shown = items.slice((pg - 1) * PER, pg * PER);

  // จอกว้าง: เลือกแถวแรกให้เองเสมอ แผงขวาจะได้ไม่ว่าง · จอแคบ: ไม่เลือกเอง (แผงเป็นแผ่นเต็มจอ)
  const selValid = sel != null && items.some((x) => keyOf(kind, x.id) === sel);
  const current = selValid ? sel : !narrow && items[0] ? keyOf(kind, items[0].id) : null;

  // ── รหัสที่เปิดดูอยู่ (ซ่อนเองใน 30 วิ) · QR ของวงที่เลือก · ประวัติ ──
  const [shown_, setShown] = useState<Record<string, string>>({});
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [qr, setQr] = useState<{ key: string; url: string; password: string } | null>(null);
  const [hist, setHist] = useState<Record<string, CredentialEvent[] | "loading">>({});
  useEffect(() => () => Object.values(timers.current).forEach(clearTimeout), []);

  const loadHist = useCallback(async (key: string) => {
    setHist((h) => ({ ...h, [key]: "loading" }));
    const r = await getCredentialHistory(key[0] === "n" ? "wifi" : "device", Number(key.slice(1)));
    setHist((h) => ({ ...h, [key]: r.ok ? r.events ?? [] : [] }));
  }, []);
  useEffect(() => { if (current && !hist[current]) void loadHist(current); }, [current, hist, loadHist]);
  useEffect(() => { setQr((x) => (x && x.key !== current ? null : x)); }, [current]);

  function hide(key: string) {
    clearTimeout(timers.current[key]);
    setShown((s) => { const n = { ...s }; delete n[key]; return n; });
  }
  async function fetchSecret(key: string, purpose: "view" | "copy" | "qr"): Promise<string | null> {
    const id = Number(key.slice(1));
    const r = key[0] === "n" ? await revealWifiPassword(id, purpose) : await revealNetworkLogin({ assetId: id });
    if (!r.ok) { toast.error(r.error ?? "ดูรหัสไม่สำเร็จ"); return null; }
    void loadHist(key);
    return r.value ?? "";
  }
  async function reveal(key: string) {
    if (shown_[key] != null) { hide(key); return; }
    setBusy(key);
    const v = await fetchSecret(key, "view");
    setBusy(null);
    if (v == null) return;
    setShown((s) => ({ ...s, [key]: v }));
    clearTimeout(timers.current[key]);
    timers.current[key] = setTimeout(() => hide(key), HIDE_MS);
  }
  async function copy(key: string) {
    setBusy(key);
    const v = await fetchSecret(key, "copy");
    setBusy(null);
    if (v == null) return;
    if (await copyText(v)) { toast.success("คัดลอกรหัสแล้ว"); return; }
    // เบราว์เซอร์ไม่ให้เขียนคลิปบอร์ด — แสดงรหัสในช่องแทน (ดึงมาและลง audit แล้ว) ให้คัดลอกเอง
    setShown((s) => ({ ...s, [key]: v }));
    clearTimeout(timers.current[key]);
    timers.current[key] = setTimeout(() => hide(key), HIDE_MS);
  }
  async function showQr(n: WifiRow) {
    const key = keyOf("wifi", n.id);
    setBusy(key);
    const pw = n.security === "OPEN" ? "" : await fetchSecret(key, "qr");
    if (pw == null) { setBusy(null); return; }
    const url = await qrDataUrl(wifiQrPayload({ ssid: n.ssid, security: n.security, password: pw, hidden: n.hidden }));
    setBusy(null);
    setQr({ key, url, password: pw });
  }

  // ── พิมพ์การ์ด / ดาวน์โหลด PNG ──
  const [print, setPrint] = useState<PrintCard | null>(null);
  useEffect(() => {
    if (!print) return;
    const style = document.createElement("style");
    style.textContent = `@page { size: ${print.size === "a6" ? "A6" : "A4"} portrait; margin: 8mm; }`;
    document.head.appendChild(style);
    document.documentElement.classList.add("nxwk-printing");
    const done = () => setPrint(null);
    window.addEventListener("afterprint", done, { once: true });
    const t = setTimeout(() => window.print(), 50);
    return () => { clearTimeout(t); window.removeEventListener("afterprint", done); style.remove(); document.documentElement.classList.remove("nxwk-printing"); };
  }, [print]);
  function downloadPng(ssid: string, url: string) {
    const a = document.createElement("a");
    a.href = url;
    a.download = `WiFi-${ssid.replace(/[^\w.-]+/g, "_")}.png`;
    a.click();
  }

  // ── หน้าต่าง ──
  const [dlg, setDlg] = useState<{ net: WifiRow | null } | null>(null);
  const [tempOpen, setTempOpen] = useState(false);
  async function submitNet(input: WifiInput): Promise<string | null> {
    const r = dlg?.net ? await updateWifiNetwork(dlg.net.id, input) : await createWifiNetwork(input);
    if (!r.ok) return r.error ?? "บันทึกไม่สำเร็จ";
    toast.success(dlg?.net ? "บันทึกวง WiFi แล้ว" : "เพิ่มวง WiFi แล้ว");
    if (r.id) { setKind("wifi"); setSel(keyOf("wifi", r.id)); }
    if (dlg?.net) { hide(keyOf("wifi", dlg.net.id)); void loadHist(keyOf("wifi", dlg.net.id)); setQr(null); }
    setDlg(null);
    router.refresh();
    return null;
  }
  async function removeNet() {
    if (!dlg?.net) return;
    const r = await deleteWifiNetwork(dlg.net.id);
    if (!r.ok) { toast.error(r.error ?? "ลบไม่สำเร็จ"); return; }
    toast.success("ลบวงแล้ว");
    setDlg(null); setSel(null); setSheetOpen(false);
    router.refresh();
  }

  function pick(key: string) { setSel(key); setSheetOpen(true); }
  function switchKind(k: Kind) { setKind(k); setFlag(false); setPage(1); setSel(null); setSheetOpen(false); }

  const sitesWithWifi = new Set(networks.map((n) => n.siteId)).size;
  const pool: { siteId: number | null }[] = kind === "wifi" ? networks : devices;

  const ctx: PanelCtx = {
    can, shown: shown_, busy, qr, hist, devices, siteName, siteShort,
    back: narrow ? <button type="button" className="nx-chip nxwk-back" onClick={() => setSheetOpen(false)}>← กลับไปที่รายการ</button> : null,
    reveal, copy, showQr, print: (p) => setPrint(p), downloadPng,
    edit: (n) => setDlg({ net: n }),
    deviceSaved: (k) => { hide(k); void loadHist(k); router.refresh(); },
  };
  const panel = current ? (
    current[0] === "n"
      ? <WifiPanel key={current} n={networks.find((x) => keyOf("wifi", x.id) === current)!} ctx={ctx} />
      : <DevicePanel key={current} d={devices.find((x) => keyOf("dev", x.id) === current)!} ctx={ctx} />
  ) : <div className="nxwk-empty">{items.length ? "เลือกรายการทางซ้ายเพื่อดูรหัส" : "ไม่มีรายการให้เลือก"}</div>;

  return (
    <div className="nxwk" ref={rootRef}>
      <div className="nxwk-top">
        <label className="nxwk-search">
          <span className="sr-only">ค้นหา</span>
          <input type="search" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder="ค้นหาชื่อวง, รุ่น, IP, รหัสทรัพย์สิน" />
        </label>
        <button type="button" className="nx-chip" onClick={() => setTempOpen(true)}>สร้าง QR ชั่วคราว</button>
        {can.create && <button type="button" className="nxwk-solid" onClick={() => setDlg({ net: null })}><Plus className="size-4" aria-hidden="true" />เพิ่มวง WiFi</button>}
      </div>

      <div className="nxwk-kind" role="tablist" aria-label="ชนิด">
        <button type="button" role="tab" className="nxwk-k" aria-selected={kind === "wifi"} onClick={() => switchKind("wifi")}>
          <b>วง WiFi · {networks.length}</b>
          <span>{networks.length ? <>{sitesWithWifi} สาขา · <em>{oldCount}</em> วงใช้รหัสเดิมเกิน 1 ปี</> : "ยังไม่ได้บันทึกวง"}</span>
        </button>
        <button type="button" role="tab" className="nxwk-k" aria-selected={kind === "dev"} onClick={() => switchKind("dev")}>
          <b>รหัสเข้าอุปกรณ์ · {devices.length}</b>
          <span>จากทะเบียน · <em>{missCount}</em> เครื่องยังไม่ได้บันทึกรหัส</span>
        </button>
      </div>

      <div className="nxwk-bar2">
        <div className="nxwk-chips" role="group" aria-label="สาขา">
          <button type="button" className="nx-chip" aria-pressed={site === "all"} onClick={() => { setSite("all"); setPage(1); }}>ทุกสาขา</button>
          {sites.map((s) => (
            <button key={s.id} type="button" className="nx-chip" aria-pressed={site === s.id} onClick={() => { setSite(s.id); setPage(1); }} title={s.name}>
              {s.short} {pool.filter((x) => x.siteId === s.id).length}
            </button>
          ))}
        </div>
        <button type="button" className="nxwk-flag" aria-pressed={flag} onClick={() => { setFlag((f) => !f); setPage(1); }}>
          <i aria-hidden="true" />{kind === "wifi" ? `เกิน 1 ปี ${oldCount}` : `ยังไม่มีรหัส ${missCount}`}
        </button>
      </div>

      <div className="nxwk-body">
        <div className="nxwk-list" aria-label={kind === "wifi" ? "วง WiFi" : "อุปกรณ์"}>
          {shown.map((x, i) => {
            const prev = shown[i - 1];
            const head = site === "all" && (!prev || prev.siteId !== x.siteId)
              ? <div className="nxwk-grp">{siteName(x.siteId)}</div> : null;
            const k = keyOf(kind, x.id);
            return (
              <div key={k} className="contents">
                {head}
                {kind === "wifi" ? <WifiRowView n={x as WifiRow} k={k} active={current === k} onPick={pick} />
                  : <DeviceRowView d={x as LoginDeviceRow} k={k} active={current === k} onPick={pick} />}
              </div>
            );
          })}
          {!items.length && (
            <div className="nxwk-empty">
              {q || flag ? "ไม่มีรายการที่ตรงกับตัวกรอง"
                : kind === "wifi" ? (can.create ? "ยังไม่มีวง WiFi — กด \"เพิ่มวง WiFi\" เพื่อเริ่มบันทึก" : "ยังไม่มีวง WiFi")
                : "ทะเบียนยังไม่มีอุปกรณ์เครือข่ายของสาขานี้ — เพิ่มที่ทะเบียนอุปกรณ์หมวด 10–13 แล้วจะขึ้นที่นี่เอง"}
            </div>
          )}
          {pages > 1 && (
            <div className="nxwk-pager">
              <span>{(pg - 1) * PER + 1}–{Math.min(pg * PER, items.length)} จาก {items.length}</span>
              <span>
                <button type="button" className="nx-chip" disabled={pg <= 1} onClick={() => setPage(pg - 1)}>ก่อนหน้า</button>
                <button type="button" className="nx-chip" disabled={pg >= pages} onClick={() => setPage(pg + 1)}>ถัดไป</button>
              </span>
            </div>
          )}
        </div>
        {!narrow && <aside className="nxwk-panel" aria-label="รายละเอียด">{panel}</aside>}
      </div>

      <p className="nxwk-foot">
        กดแสดงหรือคัดลอกรหัสทุกครั้ง ระบบบันทึกชื่อผู้ดูไว้ใน Audit log และขึ้นในประวัติของรายการนั้น · รหัสที่แสดงซ่อนเองใน 30 วินาที
        {!can.reveal && " · บัญชีนี้ไม่มีสิทธิ์ดูรหัส"}
      </p>

      {narrow && sheetOpen && current && (
        <FullscreenPortal active>
          <div className={`${nxFontVars} nasx nxwk-sheet`} role="dialog" aria-modal="true" aria-label="รายละเอียด"
            onKeyDown={(e) => { if (e.key === "Escape") setSheetOpen(false); }}>
            <aside className="nxwk-panel">{panel}</aside>
          </div>
        </FullscreenPortal>
      )}

      <WifiNetworkDialog
        open={!!dlg} onOpenChange={(v) => { if (!v) setDlg(null); }} net={dlg?.net ?? null}
        defaultSiteId={site === "all" ? null : site} sites={sites} today={today} canDelete={can.remove}
        onSubmit={submitNet} onDelete={removeNet}
      />
      <TempQrDialog open={tempOpen} onOpenChange={setTempOpen} onPrint={(p) => setPrint(p)} onPng={downloadPng} />

      {print && createPortal(
        <div className={`nxwk-print ${print.size}`} aria-hidden="true">
          <div className="card">
            <h1>WiFi {print.ssid}</h1>
            <p>สแกนด้วยกล้องมือถือเพื่อเชื่อมต่อ</p>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={print.url} alt="" />
            <dl><dt>ชื่อวง</dt><dd>{print.ssid}</dd>{print.password && <><dt>รหัส</dt><dd>{print.password}</dd></>}</dl>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}

type PrintCard = { ssid: string; url: string; password: string | null; size: "a6" | "a4" };
/** ของที่แผงรายละเอียดต้องใช้จากตัวหน้า — แผงอยู่ระดับไฟล์ (ประกาศในตัวหน้าแล้วถูกสร้างใหม่ทุก render ฟอร์มที่กรอกค้างจะหาย) */
type PanelCtx = {
  can: WifiCaps;
  shown: Record<string, string>;
  busy: string | null;
  qr: { key: string; url: string; password: string } | null;
  hist: Record<string, CredentialEvent[] | "loading">;
  devices: LoginDeviceRow[];
  siteName: (id: number | null) => string;
  siteShort: (id: number | null) => string;
  back: React.ReactNode;
  reveal: (k: string) => void;
  copy: (k: string) => void;
  showQr: (n: WifiRow) => void;
  print: (p: PrintCard) => void;
  downloadPng: (ssid: string, url: string) => void;
  edit: (n: WifiRow) => void;
  deviceSaved: (k: string) => void;
};

function History({ k, ctx }: { k: string; ctx: PanelCtx }) {
  const h = ctx.hist[k];
  if (h === "loading") return <div className="nxwk-hist"><h2>ประวัติ</h2><p className="nxwk-sib">กำลังโหลด…</p></div>;
  if (!h?.length) return null;
  return (
    <div className="nxwk-hist">
      <h2>ประวัติ</h2>
      <ol>{h.map((e, i) => (
        <li key={i} style={{ "--c": e.action === "view" ? "var(--nx-muted)" : "var(--nx-ok)" } as React.CSSProperties}>
          <i aria-hidden="true" /><div>{e.summary}<span>{e.byEmail ?? "ระบบ"} · {fmtWhen(e.at)}</span></div>
        </li>
      ))}</ol>
    </div>
  );
}

function PwBox({ k, label, ctx }: { k: string; label: string; ctx: PanelCtx }) {
  const v = ctx.shown[k];
  return (
    <div className="nxwk-pw">
      <code className={v != null ? "" : "mask"}>{v != null ? v : "••••••••"}</code>
      {ctx.can.reveal && <>
        <button type="button" className="nxwk-ib" disabled={ctx.busy === k} onClick={() => ctx.reveal(k)} aria-label={`${v != null ? "ซ่อน" : "แสดง"}รหัสของ ${label}`}>{v != null ? "ซ่อน" : "แสดง"}</button>
        <button type="button" className="nxwk-ib" disabled={ctx.busy === k} onClick={() => ctx.copy(k)} aria-label={`คัดลอกรหัสของ ${label}`}>คัดลอก</button>
      </>}
    </div>
  );
}

function WifiPanel({ n, ctx }: { n: WifiRow; ctx: PanelCtx }) {
  const k = keyOf("wifi", n.id);
  const old = isPasswordOld(n.security, n.ageMonths);
  const myQr = ctx.qr?.key === k ? ctx.qr : null;
  const [size, setSize] = useState<"a6" | "a4">("a6");
  const [withPw, setWithPw] = useState(false);
  return (
    <>
      {ctx.back}
      <div className="nxwk-p-head">
        <div><h3 className="mono">{n.ssid}</h3><p>{ctx.siteName(n.siteId)}</p></div>
        {ctx.can.update && <button type="button" className="nxwk-ib" onClick={() => ctx.edit(n)} aria-label={`แก้ไขวง ${n.ssid}`}>แก้ไข</button>}
      </div>
      <div className="nxwk-tags">
        <span className="nxwk-tag">{WIFI_SECURITY_LABEL[n.security]}</span>
        {n.isGuest && <span className="nxwk-tag guest">วงแขก</span>}
        {n.hidden && <span className="nxwk-tag">ซ่อนชื่อวง</span>}
      </div>
      {n.security !== "OPEN" && (
        <div className="nxwk-kv"><span>รหัสผ่าน</span>{n.hasPassword ? <PwBox k={k} label={n.ssid} ctx={ctx} /> : <p className="nxwk-sib">ยังไม่ได้บันทึกรหัส</p>}</div>
      )}
      {(ctx.can.reveal || n.security === "OPEN") && (
        <div className="nxwk-qr">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {myQr ? <img src={myQr.url} alt={`QR สำหรับเชื่อมต่อ WiFi ${n.ssid}`} /> : <div className="ph">QR ซ่อนไว้ เพราะมีรหัสอยู่ในตัว</div>}
          <div>
            <p>{myQr ? `สแกนด้วยกล้องมือถือแล้วเชื่อมต่อได้ทันที${n.hidden ? " (ใส่ค่าซ่อนชื่อวงให้แล้ว)" : ""}` : "เปิด QR แล้วให้คนสแกนเข้า WiFi ได้เลย"}</p>
            {myQr ? (
              <>
                <div className="nx-seg" role="group" aria-label="ขนาดการ์ด">
                  <button type="button" aria-pressed={size === "a6"} onClick={() => setSize("a6")}>A6</button>
                  <button type="button" aria-pressed={size === "a4"} onClick={() => setSize("a4")}>A4</button>
                </div>
                {myQr.password && <label className="nxwk-check"><input type="checkbox" checked={withPw} onChange={(e) => setWithPw(e.target.checked)} />พิมพ์รหัสบนการ์ดด้วย</label>}
                <div className="nxwk-acts">
                  <button type="button" className="nx-chip" onClick={() => ctx.print({ ssid: n.ssid, url: myQr.url, password: withPw ? myQr.password : null, size })}>พิมพ์การ์ด</button>
                  <button type="button" className="nx-chip" onClick={() => ctx.downloadPng(n.ssid, myQr.url)}>PNG</button>
                </div>
              </>
            ) : (
              <div className="nxwk-acts"><button type="button" className="nx-chip" disabled={ctx.busy === k} onClick={() => ctx.showQr(n)}><QrCode className="size-4" aria-hidden="true" /> แสดง QR</button></div>
            )}
          </div>
        </div>
      )}
      {n.note && <div className="nxwk-sib">{n.note}</div>}
      {n.security !== "OPEN" && (
        <div className="nxwk-sib">
          {n.changedAt ? <>เปลี่ยนรหัสล่าสุด <b>{fmtDay(n.changedAt)}</b> · {ageLabel(n.ageMonths ?? 0)}{old && <> — <b className="warn">ควรเปลี่ยน</b></>}</> : "ไม่รู้วันที่เปลี่ยนรหัสล่าสุด"}
        </div>
      )}
      <History k={k} ctx={ctx} />
    </>
  );
}

function DevicePanel({ d, ctx }: { d: LoginDeviceRow; ctx: PanelCtx }) {
  const k = keyOf("dev", d.id);
  const label = [d.brand, d.model || d.name].filter(Boolean).join(" ") || d.code;
  const same = d.model ? ctx.devices.filter((x) => x.siteId === d.siteId && x.brand === d.brand && x.model === d.model) : [d];
  const [editing, setEditing] = useState(!d.hasPassword);
  const [user, setUser] = useState(d.loginUser ?? "admin");
  const [pw, setPw] = useState("");
  const [ip, setIp] = useState("");
  // ติ๊กไว้ให้เฉพาะเมื่อเครื่องอื่นในรุ่นยังไม่มีรหัส — มีแล้วต้องให้คนเลือกเอง ไม่งั้นรหัสจริงของเครื่องอื่นถูกเขียนทับเงียบ ๆ
  const overwrite = same.filter((x) => x.id !== d.id && x.hasPassword).length;
  const [all, setAll] = useState(same.length > 1 && overwrite === 0);
  const [err, setErr] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  async function save() {
    const e: Record<string, string> = {};
    if (!user.trim()) e.user = "กรุณากรอกชื่อผู้ใช้";
    const ids = all ? same.map((x) => x.id) : [d.id];
    if (!pw && ctx.devices.some((x) => ids.includes(x.id) && !x.hasPassword)) e.pw = "กรุณากรอกรหัสผ่าน";
    setErr(e);
    if (Object.keys(e).length) return;
    setSaving(true);
    const r = await saveDeviceLogins({ assetIds: [d.id, ...ids.filter((x) => x !== d.id)], loginUser: user, password: pw, ipAddress: ip || undefined });
    setSaving(false);
    if (!r.ok) { setErr({ form: r.error ?? "บันทึกไม่สำเร็จ" }); return; }
    toast.success(`บันทึกรหัสแล้ว ${r.count} เครื่อง`);
    setEditing(false); setPw("");
    ctx.deviceSaved(k);
  }
  return (
    <>
      {ctx.back}
      <div className="nxwk-p-head">
        <div><h3>{label}</h3><p>{[d.code, d.type, d.location || ctx.siteShort(d.siteId)].filter(Boolean).join(" · ")}</p></div>
        {d.hasPassword && ctx.can.editDevice && !editing && <button type="button" className="nxwk-ib" onClick={() => setEditing(true)} aria-label={`แก้รหัสของ ${label}`}>แก้ไข</button>}
      </div>
      {d.ip && <div className="nxwk-acts"><a className="nxwk-open" href={`https://${d.ip}`} target="_blank" rel="noreferrer noopener">เปิดหน้าตั้งค่า https://{d.ip} ↗</a></div>}
      {d.hasPassword && !editing ? (
        <>
          <div className="nxwk-kv"><span>ชื่อผู้ใช้</span>
            <div className="nxwk-pw"><code>{d.loginUser || "—"}</code>{d.loginUser && <button type="button" className="nxwk-ib" onClick={async () => { if (await copyText(d.loginUser!)) toast.success("คัดลอกชื่อผู้ใช้แล้ว"); }} aria-label={`คัดลอกชื่อผู้ใช้ของ ${label}`}>คัดลอก</button>}</div>
          </div>
          <div className="nxwk-kv"><span>รหัสผ่าน</span><PwBox k={k} label={label} ctx={ctx} /></div>
          {same.length > 1 && <div className="nxwk-sib">รุ่นเดียวกันใน{ctx.siteShort(d.siteId)} <b>{same.length}</b> เครื่อง · มีรหัสแล้ว <b>{same.filter((x) => x.hasPassword).length}</b></div>}
        </>
      ) : ctx.can.editDevice ? (
        <div className="nxwk-missing">
          {!d.hasPassword && <div>ยังไม่ได้บันทึก user/รหัสของเครื่องนี้</div>}
          {err.form && <p role="alert" className="nxwk-field"><em>{err.form}</em></p>}
          <label className="nxwk-field">ชื่อผู้ใช้<input value={user} onChange={(e) => setUser(e.target.value)} autoComplete="off" spellCheck={false} aria-invalid={!!err.user} />{err.user && <em>{err.user}</em>}</label>
          <label className="nxwk-field">รหัสผ่าน<input type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" placeholder={d.hasPassword ? "เว้นว่าง = ใช้รหัสเดิม" : ""} aria-invalid={!!err.pw} />{err.pw && <em>{err.pw}</em>}</label>
          {!d.ip && <label className="nxwk-field">IP หน้าตั้งค่า (ไม่บังคับ)<input value={ip} onChange={(e) => setIp(e.target.value)} inputMode="decimal" placeholder="เช่น 192.168.1.30" /></label>}
          {same.length > 1 && <label className="nxwk-check"><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} />ใช้กับ {d.brand} {d.model} ทุกเครื่องใน{ctx.siteShort(d.siteId)} ({same.length} เครื่อง){overwrite > 0 && <b className="warn"> · เขียนทับรหัสเดิม {overwrite} เครื่อง</b>}</label>}
          <div className="nxwk-acts">
            <button type="button" className="nx-chip" disabled={saving} onClick={save}>{saving ? "กำลังบันทึก…" : "บันทึกรหัส"}</button>
            {d.hasPassword && <button type="button" className="nx-chip" onClick={() => { setEditing(false); setErr({}); }}>ยกเลิก</button>}
          </div>
        </div>
      ) : <p className="nxwk-sib">ยังไม่ได้บันทึก user/รหัส · ต้องมีสิทธิ์แก้ทะเบียนอุปกรณ์ถึงจะบันทึกได้</p>}
      <History k={k} ctx={ctx} />
    </>
  );
}

function WifiRowView({ n, k, active, onPick }: { n: WifiRow; k: string; active: boolean; onPick: (k: string) => void }) {
  const old = isPasswordOld(n.security, n.ageMonths);
  const pct = Math.min(100, ((n.ageMonths ?? 0) / PASSWORD_METER_MONTHS) * 100);
  return (
    <button type="button" className="nxwk-row" aria-current={active} onClick={() => onPick(k)}>
      <span className="c-a nxwk-two"><b className="mono">{n.ssid}</b><small>{[WIFI_SECURITY_LABEL[n.security], n.isGuest && "วงแขก", n.hidden && "ซ่อนชื่อวง"].filter(Boolean).join(" · ")}</small></span>
      <span className="c-b nxwk-sub">{n.note || "—"}</span>
      <span className="c-c">
        {n.security === "OPEN" ? <span className="nxwk-sub">วงเปิด</span>
          : n.ageMonths == null ? <span className="nxwk-sub">ไม่รู้อายุรหัส</span>
          : <span className={`nxwk-age${old ? " old" : ""}`}><span>{ageLabel(n.ageMonths)}{old && " · ควรเปลี่ยน"}</span><span className="nxwk-meter" aria-hidden="true"><i style={{ width: `${pct}%` }} /></span></span>}
      </span>
    </button>
  );
}

function DeviceRowView({ d, k, active, onPick }: { d: LoginDeviceRow; k: string; active: boolean; onPick: (k: string) => void }) {
  const title = [d.brand, d.model || d.name].filter(Boolean).join(" ") || d.code;
  return (
    <button type="button" className="nxwk-row" aria-current={active} onClick={() => onPick(k)}>
      <span className="c-a nxwk-two"><b>{title}</b><small>{[d.code, d.type, d.model && d.name].filter(Boolean).join(" · ")}</small></span>
      <span className="c-b nxwk-two"><b style={{ fontWeight: 400, fontSize: 13.5 }}>{d.location || DEVICE_GROUP_LABEL[d.group]}</b><small style={{ fontFamily: "var(--nx-mono)" }}>{d.ip || "ไม่มี IP"}</small></span>
      <span className="c-c"><span className="nxwk-cred" style={{ "--c": d.hasPassword ? "var(--nx-ok)" : "var(--nx-warn)" } as React.CSSProperties}><i aria-hidden="true" />{d.hasPassword ? "มีรหัสแล้ว" : "ยังไม่ได้บันทึก"}</span></span>
    </button>
  );
}

/** QR ชั่วคราว — สร้างในเบราว์เซอร์ล้วน ไม่บันทึก ไม่ส่งขึ้นเซิร์ฟเวอร์ (เช่น วงของงานอบรม) */
function TempQrDialog({ open, onOpenChange, onPrint, onPng }: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onPrint: (p: PrintCard) => void;
  onPng: (ssid: string, url: string) => void;
}) {
  const [ssid, setSsid] = useState("");
  const [security, setSecurity] = useState<WifiSecurity>("WPA2");
  const [password, setPassword] = useState("");
  const [hidden, setHidden] = useState(false);
  const [withPw, setWithPw] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!ssid.trim()) { setUrl(null); return; }
    let live = true;
    void qrDataUrl(wifiQrPayload({ ssid: ssid.trim(), security, password, hidden })).then((u) => { if (live) setUrl(u); });
    return () => { live = false; };
  }, [ssid, security, password, hidden]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={NX_DLG}>
        <DialogHeader><DialogTitle>สร้าง QR ชั่วคราว</DialogTitle></DialogHeader>
        <p className="text-sm text-muted-foreground">ไม่บันทึกลงระบบ — ใช้ครั้งเดียว เช่น วงของงานอบรมหรือวงชั่วคราว</p>
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,200px)]">
          <div className="grid gap-3">
            <Field label="ชื่อวง (SSID)"><Input value={ssid} onChange={(e) => setSsid(e.target.value)} autoComplete="off" spellCheck={false} /></Field>
            <Field label="ความปลอดภัย">
              <Select value={security} onChange={(e) => setSecurity(e.target.value as WifiSecurity)}>
                {WIFI_SECURITIES.map((s) => <option key={s} value={s}>{WIFI_SECURITY_LABEL[s]}</option>)}
              </Select>
            </Field>
            {security !== "OPEN" && <Field label="รหัส WiFi"><Input value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="off" spellCheck={false} /></Field>}
            <label className="flex min-h-11 items-center gap-2.5 text-sm"><input type="checkbox" className="size-5" checked={hidden} onChange={(e) => setHidden(e.target.checked)} />ซ่อนชื่อวง</label>
            {security !== "OPEN" && <label className="flex min-h-11 items-center gap-2.5 text-sm"><input type="checkbox" className="size-5" checked={withPw} onChange={(e) => setWithPw(e.target.checked)} />พิมพ์รหัสบนการ์ดด้วย</label>}
          </div>
          <div className="grid content-start justify-items-center gap-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {url ? <img src={url} alt={`QR สำหรับเชื่อมต่อ WiFi ${ssid}`} className="nxwk-tmpqr" />
              : <div className="grid size-[180px] place-items-center rounded-lg border border-dashed p-3 text-center text-sm text-muted-foreground">กรอกชื่อวงแล้ว QR จะขึ้นที่นี่</div>}
          </div>
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" disabled={!url} onClick={() => url && onPng(ssid.trim(), url)}>ดาวน์โหลด PNG</Button>
          <Button type="button" variant="outline" disabled={!url} onClick={() => url && onPrint({ ssid: ssid.trim(), url, password: withPw && security !== "OPEN" ? password : null, size: "a6" })}>พิมพ์ A6</Button>
          <Button type="button" variant="primary" disabled={!url} onClick={() => url && onPrint({ ssid: ssid.trim(), url, password: withPw && security !== "OPEN" ? password : null, size: "a4" })}>พิมพ์ A4</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
