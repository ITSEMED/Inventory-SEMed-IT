"use client";

import "@/styles/nx-theme.css";
import "./nx-ip-scanner.css";
import { Fragment, useEffect, useMemo, useState, useTransition } from "react";
import Link from "@/components/ui/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useConfirm, usePrompt } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { NX_DLG } from "@/styles/nx-fonts";
import { TH_TIME_ZONE } from "@/lib/utils";
import type { IpScannerPageData, IpScannerSiteView, IpScannerVlanView } from "@/lib/ip-scanner/load";
import type { HostStatus, ViewRow } from "@/lib/ip-scanner/match";
import { BRANCH_NET_BASE, SCAN_PORTS, SCAN_PORT_NAMES, SCAN_SCHEDULE_LABEL, SCAN_VLANS } from "@/lib/ip-scanner/vlans";
import { AGENT_HEARTBEAT_MINUTES } from "@/lib/agent-computers/thresholds.pure";
import {
  bindScanHost, labelScanHost, listScannerCandidates, requestIpScanNow, searchBindableAssets, setNetworkScanner, type BindableAsset, type ScannerCandidate,
} from "@/lib/actions/ip-scanner";

/** สี + ชื่อของแต่ละสถานะ — สีมีข้อความกำกับเสมอ (ไม่สื่อด้วยสีอย่างเดียว) */
const ST: Record<HostStatus, { label: string; c: string }> = {
  ok: { label: "ตรงทะเบียน", c: "var(--nx-ok)" },
  agent: { label: "ตรงทะเบียน (Agent)", c: "var(--nx-ok)" },
  unknown: { label: "ไม่รู้จัก", c: "var(--nx-warn)" },
  random: { label: "สุ่ม MAC (อุปกรณ์ส่วนตัว)", c: "var(--nx-muted)" },
  known: { label: "รู้จักแล้ว", c: "var(--nx-info)" },
  conflict: { label: "ชนกัน", c: "var(--nx-crit)" },
  off: { label: "ในทะเบียนแต่ไม่ตอบ", c: "var(--nx-crit)" },
};

type FilterKey = "all" | "match" | "unknown" | "personal" | "off" | "conflict";
const FILTERS: Record<FilterKey, (r: ViewRow) => boolean> = {
  all: (r) => r.status !== "off",
  match: (r) => r.status === "ok" || r.status === "agent",
  unknown: (r) => r.status === "unknown",
  personal: (r) => r.status === "random" || r.status === "known",
  off: (r) => r.status === "off",
  conflict: (r) => r.status === "conflict",
};
const PER_PAGE = 25;
const PORT_NAME = SCAN_PORT_NAMES as Record<number, string>;

const fmtTime = new Intl.DateTimeFormat("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: TH_TIME_ZONE });
const fmtDate = new Intl.DateTimeFormat("th-TH", { day: "numeric", month: "short", year: "2-digit", timeZone: TH_TIME_ZONE });
const t = (iso: string | null) => (iso ? fmtTime.format(new Date(iso)) : "—");
const d = (iso: string | null) => (iso ? fmtDate.format(new Date(iso)) : "—");

function tilesFor(v: IpScannerVlanView): { key: FilterKey; label: string; n: number; c: string; tone?: "warn" | "crit" }[] {
  const c = v.counts;
  if (v.guest) {
    return [
      { key: "all", label: "ออนไลน์", n: c.online, c: "var(--nx-text)" },
      { key: "match", label: "เครื่ององค์กรในวงแขก", n: c.ok + c.agent, c: "var(--nx-warn)", tone: "warn" },
      { key: "unknown", label: "อุปกรณ์แขก", n: c.unknown, c: "var(--nx-soft)" },
      { key: "personal", label: "สุ่ม MAC · รู้จักแล้ว", n: c.random + c.known, c: "var(--nx-muted)" },
    ];
  }
  return [
    { key: "all", label: "ออนไลน์", n: c.online, c: "var(--nx-text)" },
    { key: "match", label: v.id === 100 ? "ผูกกับโทรศัพท์แล้ว" : "ตรงทะเบียน", n: c.ok + c.agent, c: "var(--nx-ok)" },
    { key: "unknown", label: v.id === 100 ? "ยังไม่ผูก" : "ไม่รู้จัก ต้องตรวจ", n: c.unknown, c: "var(--nx-warn)", tone: "warn" },
    { key: "personal", label: "สุ่ม MAC · รู้จักแล้ว", n: c.random + c.known, c: "var(--nx-muted)" },
    { key: "off", label: "ในทะเบียนแต่ไม่ตอบ", n: c.off, c: "var(--nx-crit)", tone: "crit" },
    { key: "conflict", label: "ชนกัน", n: c.conflict, c: "var(--nx-crit)", tone: "crit" },
  ];
}

/** ชื่อวงบนแท็บ/หัวตาราง — วงของโรงพยาบาลมีเลข VLAN · วงของสาขาไม่มี (เลขภายในระบบ ไม่ใช่ VLAN จริง) */
const netTitle = (v: { id: number; label: string }) => (v.id < BRANCH_NET_BASE ? `VLAN ${v.id} · ${v.label}` : v.label);

/**
 * หลายสาขา (แบบ A ที่ผู้ใช้เลือก 2569-10-26 — docs/mockups/ip-scanner-branches.src.html):
 * แถบสาขาด้านบน → สาขาที่มีเครื่องสแกนใช้หน้าเดิมทั้งหมด (โรงพยาบาลมีแท็บ VLAN 3 วง สาขาอื่นวงเดียวไม่มีแท็บ)
 * → สาขาที่ยังไม่มีเครื่องสแกนแสดงวิธีเริ่ม
 */
export function NxIpScanner({ data, canUpdate, canBind, isAdmin }: { data: IpScannerPageData; canUpdate: boolean; canBind: boolean; isAdmin: boolean }) {
  const [siteId, setSiteId] = useState(data.sites[0]?.siteId ?? 0);
  const site = data.sites.find((s) => s.siteId === siteId) ?? data.sites[0];
  const [pickScanner, setPickScanner] = useState(false);
  const router = useRouter();
  if (!site) return <p className="nxsc-empty">ยังไม่มีสาขาในระบบ</p>;
  return (
    <div className="nxsc nx-enter">
      <div className="nxsc-br" role="tablist" aria-label="สาขา">
        {data.sites.map((s) => {
          const online = s.vlans.reduce((n, v) => n + v.counts.online, 0);
          return (
            <button key={s.siteId} type="button" role="tab" aria-selected={s.siteId === site.siteId} className={`nxsc-bc ${s.scanner ? "ok" : "none"}`} onClick={() => setSiteId(s.siteId)}>
              <b><i aria-hidden="true" />{s.name}</b>
              <span>{s.scanner ? `${s.vlans.length} วง · ออนไลน์ ${online}` : "ยังไม่มีเครื่องสแกน"}</span>
            </button>
          );
        })}
      </div>
      {site.scanner || site.isHospital
        ? <SiteScanner key={site.siteId} site={site} canUpdate={canUpdate} canBind={canBind} isAdmin={isAdmin} onPickScanner={() => setPickScanner(true)} />
        : <NoScanner site={site} isAdmin={isAdmin} onPickScanner={() => setPickScanner(true)} />}
      {pickScanner && (
        <ScannerDialog sites={data.sites} initialSiteId={site.siteId} onClose={() => setPickScanner(false)} onDone={() => { setPickScanner(false); router.refresh(); }} />
      )}
    </div>
  );
}

/** สาขาที่ยังไม่มีเครื่องสแกน — บอกวิธีเริ่ม (หน้าเว็บสแกน LAN ของสาขาเองไม่ได้ ต้องมีคอมในสาขาที่ติด Agent) */
function NoScanner({ site, isAdmin, onPickScanner }: { site: IpScannerSiteView; isAdmin: boolean; onPickScanner: () => void }) {
  return (
    <section className="nxsc-nosc" aria-label={`${site.name} ยังไม่มีเครื่องสแกน`}>
      <h2>{site.name} ยังไม่มีเครื่องสแกน</h2>
      <p>
        {site.agents > 0 ? `สาขานี้มีคอมที่ติด Agent แล้ว ${site.agents} เครื่อง — เลือกเครื่องหนึ่งเป็นเครื่องสแกนได้เลย`
          : site.pcs > 0 ? `สาขานี้มีคอมในทะเบียน ${site.pcs} เครื่อง แต่ยังไม่มีเครื่องไหนติด Agent`
          : "สาขานี้ยังไม่มีคอมในทะเบียน"}
        {" "}— หน้าเว็บสแกนแลนของสาขาเองไม่ได้ ต้องมีคอมในสาขาที่ติด Agent เป็นตัวสแกนแล้วส่งผลขึ้นระบบทางอินเทอร์เน็ต (ไม่ต้องใช้ VPN)
      </p>
      <ol className="nxsc-steps">
        <li><span><b>ติดตั้ง Agent</b> บนคอมของสาขาที่เปิดทั้งวัน (เช่นเครื่องเคาน์เตอร์) แล้วอนุมัติเครื่องใหม่ และผูกเครื่องกับทะเบียนของสาขานี้</span></li>
        <li><span><b>ตั้งเป็นเครื่องสแกน</b> — ระบบหาวงของสาขาให้เองจาก IP ของเครื่อง</span></li>
        <li><span><b>รอรอบแรก</b> — เครื่องรับงานในรอบรายงานถัดไป (ไม่เกิน {AGENT_HEARTBEAT_MINUTES} นาที) แล้วสแกนเอง{SCAN_SCHEDULE_LABEL} · เครื่องที่ไม่รู้จักโผล่ใหม่เข้าศูนย์แจ้งเตือนเหมือนโรงพยาบาล</span></li>
      </ol>
      <div className="nxsc-acts">
        {isAdmin && site.agents > 0 && <button type="button" className="nxsc-go" onClick={onPickScanner}>ตั้งเครื่องสแกน</button>}
        <Link className="nx-chip" href="/agent-computers">ไปหน้าตัวเก็บข้อมูลเครื่อง (Agent)</Link>
      </div>
    </section>
  );
}

function SiteScanner({ site, canUpdate, canBind, isAdmin, onPickScanner }: {
  site: IpScannerSiteView; canUpdate: boolean; canBind: boolean; isAdmin: boolean; onPickScanner: () => void;
}) {
  const router = useRouter();
  const data = site;
  const [vlanId, setVlanId] = useState(data.vlans[0]?.id ?? 1);
  const [filter, setFilter] = useState<FilterKey>("all");
  const [q, setQ] = useState("");
  const [view, setView] = useState<"list" | "map">("list");
  const [desc, setDesc] = useState(false);
  const [page, setPage] = useState(1);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [bindRow, setBindRow] = useState<ViewRow | null>(null);
  const [pending, start] = useTransition();
  const { prompt, dialog: promptDialog } = usePrompt();

  const vlan = data.vlans.find((v) => v.id === vlanId) ?? data.vlans[0];
  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const rows = vlan.rows.filter(FILTERS[filter]).filter((r) => !needle || [r.ip, r.hostname, r.mac, r.vendor, r.asset?.code, r.asset?.name, r.asset?.phoneExt, r.label, r.agent?.hostname].join(" ").toLowerCase().includes(needle));
    return desc ? [...rows].reverse() : rows;
  }, [vlan, filter, q, desc]);
  const pages = Math.max(1, Math.ceil(list.length / PER_PAGE));
  const cur = Math.min(page, pages);
  const slice = list.slice((cur - 1) * PER_PAGE, cur * PER_PAGE);

  const local = data.vlans.find((v) => v.source === "local");
  const sc = data.scanner;
  const scanBusy = sc?.state === "pending" || sc?.state === "running";

  function act(fn: () => Promise<{ ok: boolean; error?: string }>, okMsg: string) {
    start(async () => {
      const r = await fn();
      if (!r.ok) { toast.error(r.error ?? "ไม่สำเร็จ"); return; }
      toast.success(okMsg);
      router.refresh();
    });
  }

  async function editLabel(r: ViewRow) {
    if (r.hostId == null) return;
    const label = await prompt({ title: r.label ? "แก้ชื่อเครื่องที่รู้จัก" : "ตั้งชื่อว่ารู้จักแล้ว", description: `${r.ip} · ${r.mac ?? ""} — ใช้กับอุปกรณ์ที่ไม่ใช่ทรัพย์สินขององค์กร เช่น ทีวีของผู้เช่า`, label: "ชื่อที่จะแสดง", defaultValue: r.label ?? "" });
    if (label == null) return;
    act(() => labelScanHost({ hostId: r.hostId!, label }), "บันทึกชื่อแล้ว");
  }

  function switchVlan(id: number) { setVlanId(id); setFilter("all"); setPage(1); setOpenKey(null); }

  return (
    <>
      <section className="nxsc-agent" aria-label="เครื่องที่ทำหน้าที่สแกน">
        <div className="nxsc-ag-id">
          <i className={`nxsc-dot${!sc ? " off" : scanBusy ? " busy" : sc.state === "timeout" || local?.freshness !== "fresh" ? " warn" : ""}`} aria-hidden="true" />
          <div>
            <b>{sc ? `เครื่องสแกน: ${sc.hostname}` : "ยังไม่ได้ตั้งเครื่องสแกน"}</b>
            <span>
              {!sc ? "ต้องเป็นเครื่องที่ติด Agent และต่อสายแลนอยู่วง VLAN 1"
                : sc.state === "idle" && !site.isHospital ? `วงสาขา ${data.vlans[0]?.prefix}.0/24 (จาก IP ของเครื่องสแกน) · สแกนเอง${SCAN_SCHEDULE_LABEL} · ติดต่อล่าสุด ${t(sc.lastHeartbeatAt)}`
                : sc.state === "pending" ? "ส่งคำสั่งแล้ว · รอเครื่องรับงาน (ไม่เกิน 5 นาที)"
                : sc.state === "running" ? "เครื่องรับงานแล้ว · กำลังสแกน"
                : sc.state === "timeout" ? "สั่งสแกนไปแล้วแต่ผลไม่มาเกิน 10 นาที — ดูว่าเครื่องสแกนเปิดอยู่ไหม แล้วกดใหม่ได้"
                : `สแกนเอง${SCAN_SCHEDULE_LABEL} · ติดต่อล่าสุด ${t(sc.lastHeartbeatAt)}`}
            </span>
          </div>
        </div>
        {local && (
          <div className="nxsc-ag-meta">
            <span>สแกนสำเร็จล่าสุด <b>{t(local.lastSuccessAt)}</b></span>
            {local.lastDurationMs != null && <span>ใช้เวลา <b>{Math.round(local.lastDurationMs / 1000)} วินาที</b></span>}
          </div>
        )}
        <div className="nxsc-ag-acts">
          {isAdmin && <button type="button" className="nx-chip" onClick={onPickScanner}>{sc ? "เปลี่ยนเครื่องสแกน" : "ตั้งเครื่องสแกน"}</button>}
          {canUpdate && sc && (
            <button type="button" className="nxsc-go" disabled={pending || scanBusy} onClick={() => act(() => requestIpScanNow(site.siteId), "ส่งคำสั่งแล้ว ผลจะขึ้นเองภายในไม่กี่นาที")}>
              {scanBusy ? "กำลังสแกน…" : "สแกนตอนนี้"}
            </button>
          )}
        </div>
      </section>

      {/* แท็บวงเฉพาะสาขาที่มีหลายวง (โรงพยาบาล) — สาขาอื่นวงเดียว ชื่อวงอยู่ในแถบเครื่องสแกนแล้ว */}
      {data.vlans.length > 1 && (
        <div className="nxsc-vlans" role="tablist" aria-label="วง VLAN">
          {data.vlans.map((v) => (
            <button key={v.id} type="button" role="tab" className="nxsc-vl" aria-selected={v.id === vlan.id} onClick={() => switchVlan(v.id)}>
              <b>{netTitle(v)}</b>
              <span>{v.prefix}.0/24</span>
              <em>{v.freshness === "never" ? "ยังไม่มีผลสแกน" : `ออนไลน์ ${v.counts.online} เครื่อง${v.freshness === "stale" ? " · ข้อมูลเก่า" : ""}`}</em>
            </button>
          ))}
        </div>
      )}

      <VlanNotes vlan={vlan} />

      <div className="nxsc-sum" role="group" aria-label="สรุปผลสแกน กดเพื่อกรองรายการ">
        {tilesFor(vlan).map((tile) => (
          <button key={tile.key} type="button" className={`nxsc-tile ${tile.n && tile.tone ? tile.tone : ""}`} aria-pressed={filter === tile.key}
            onClick={() => { setFilter(filter === tile.key && tile.key !== "all" ? "all" : tile.key); setPage(1); setOpenKey(null); }}>
            <b>{tile.n}</b>
            <span><i style={{ "--c": tile.c } as React.CSSProperties} />{tile.label}</span>
          </button>
        ))}
      </div>

      <div className="nxsc-tools">
        <label className="nxsc-search">
          <span className="sr-only">ค้นหาในรายการ</span>
          <input type="search" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder="ค้นหา IP, ชื่อเครื่อง, MAC, ผู้ผลิต, รหัสทรัพย์สิน, เบอร์ภายใน" />
        </label>
        <button type="button" className="nx-chip nxsc-sortchip" onClick={() => setDesc(!desc)}>{desc ? "IP มาก → น้อย" : "IP น้อย → มาก"}</button>
        <span className="nx-seg" role="group" aria-label="มุมมอง">
          <button type="button" aria-pressed={view === "list"} onClick={() => setView("list")}>รายการ</button>
          <button type="button" aria-pressed={view === "map"} onClick={() => setView("map")}>ผังวง</button>
        </span>
      </div>

      {view === "list" ? (
        <div>
          <div className="nxsc-list" role="table" aria-label={`เครื่องที่พบใน${netTitle(vlan)}`}>
            <div className="nxsc-head" role="row">
              <span role="columnheader"><button type="button" onClick={() => setDesc(!desc)} aria-label={desc ? "เรียง IP จากน้อยไปมาก" : "เรียง IP จากมากไปน้อย"}>IP {desc ? "↓" : "↑"}</button></span>
              <span role="columnheader">ชื่อเครื่อง</span>
              <span role="columnheader">MAC · ผู้ผลิต</span>
              <span role="columnheader">{vlan.guest ? "ผล" : "ตรงกับทะเบียน"}</span>
              <span role="columnheader">พอร์ตที่เปิด</span>
              <span role="columnheader" style={{ textAlign: "right" }}>เห็นล่าสุด</span>
            </div>
            {slice.length === 0 ? (
              <p className="nxsc-empty">{vlan.freshness === "never" ? "ยังไม่มีผลสแกนของวงนี้" : "ไม่พบเครื่องที่ตรงกับตัวกรองนี้"}</p>
            ) : slice.map((r) => (
              <Fragment key={r.key}>
                <button type="button" className="nxsc-row" role="row" aria-expanded={openKey === r.key} onClick={() => setOpenKey(openKey === r.key ? null : r.key)}>
                  <span className="nxsc-c-ip nxsc-ip" role="cell"><i className={`nxsc-st${r.status === "off" ? " ring" : ""}`} style={{ "--c": ST[r.status].c } as React.CSSProperties} aria-hidden="true" />{r.ip}</span>
                  <span className="nxsc-c-host nxsc-two" role="cell"><b>{r.hostname ?? <span className="nxsc-dim">ไม่มีชื่อ</span>}</b></span>
                  <span className="nxsc-c-mac nxsc-two" role="cell"><b className="nxsc-mono" style={{ fontWeight: 400, fontSize: 13.5 }}>{r.mac ?? "—"}</b><small>{r.vendor ?? (r.status === "random" ? "สุ่ม MAC" : "ไม่ทราบผู้ผลิต")}</small></span>
                  <span className="nxsc-c-match" role="cell"><MatchCell r={r} /></span>
                  <span className="nxsc-c-ports nxsc-ports" role="cell">
                    {r.ports.length ? r.ports.map((p) => <em key={p} title={PORT_NAME[p]}>{p}</em>) : <span className="nxsc-dim" style={{ fontSize: 13 }}>{vlan.source === "local" ? "—" : "ไม่ตรวจ"}</span>}
                  </span>
                  <span className="nxsc-c-seen nxsc-seen" role="cell">{t(r.lastSeenAt)}</span>
                </button>
                {openKey === r.key && (
                  <RowDetail r={r} vlan={vlan} canUpdate={canUpdate} canBind={canBind} pending={pending}
                    onBind={() => setBindRow(r)} onLabel={() => editLabel(r)}
                    onUnlabel={() => act(() => labelScanHost({ hostId: r.hostId!, label: null }), "ย้ายกลับเป็นไม่รู้จักแล้ว")}
                    onSaveMac={() => act(() => bindScanHost({ hostId: r.hostId!, assetPk: r.asset!.pk, mode: "mac", expectedIp: r.ip }), "บันทึก MAC ลงทะเบียนแล้ว")} />
                )}
              </Fragment>
            ))}
          </div>
          <div className="nxsc-pg" style={{ marginTop: 10 }}>
            <span>{list.length} รายการ · หน้า {cur}/{pages}</span>
            <div>
              <button type="button" className="nx-chip" disabled={cur <= 1} onClick={() => { setPage(cur - 1); setOpenKey(null); }}>ก่อนหน้า</button>
              <button type="button" className="nx-chip" disabled={cur >= pages} onClick={() => { setPage(cur + 1); setOpenKey(null); }}>ถัดไป</button>
            </div>
          </div>
        </div>
      ) : (
        <VlanMap vlan={vlan} />
      )}

      {site.isHospital ? (
        <p className="nxsc-foot">
          หน้าเว็บอยู่บนคลาวด์ สแกนเครือข่ายในองค์กรเองไม่ได้ — Agent บนเครื่องสแกนจะ ping ทุก IP ในวง VLAN 1 อ่านตาราง ARP หาชื่อเครื่อง และลองเชื่อมต่อพอร์ต {SCAN_PORTS.join(", ")}
          ส่วน VLAN 20 และ 100 เครื่องสแกนเข้าไม่ถึง จึงอ่านตาราง ARP และ DHCP จาก FortiGate แทน (ไม่ตรวจพอร์ต) · ผู้ผลิตดูจาก 6 หลักแรกของ MAC ·
          รายชื่อเครื่องในวงแขกเก็บ 90 วันนับจากเห็นครั้งสุดท้าย
        </p>
      ) : (
        <p className="nxsc-foot">
          เครื่องสแกนในสาขานี้ ping ทุก IP ในวงของสาขา อ่านตาราง ARP หาชื่อเครื่อง และลองเชื่อมต่อพอร์ต {SCAN_PORTS.join(", ")} แล้วส่งผลขึ้นระบบทางอินเทอร์เน็ต (ไม่ต้องใช้ VPN)
          · ไม่ดึงข้อมูลจากเราเตอร์ของสาขา · ผู้ผลิตดูจาก 6 หลักแรกของ MAC
        </p>
      )}

      {bindRow && <BindDialog row={bindRow} vlanId={vlan.id} onClose={() => setBindRow(null)} onDone={() => { setBindRow(null); router.refresh(); }} />}
      {promptDialog}
    </>
  );
}

function VlanNotes({ vlan }: { vlan: IpScannerVlanView }) {
  const notes: { c: string; text: React.ReactNode }[] = [];
  if (vlan.lastError && (!vlan.lastSuccessAt || (vlan.lastAttemptAt ?? "") > vlan.lastSuccessAt)) {
    notes.push({ c: "var(--nx-crit)", text: <><b>รอบล่าสุด ({t(vlan.lastAttemptAt)}) ดึงข้อมูลวงนี้ไม่ได้:</b> {vlan.lastError}{vlan.source === "fortigate" ? " — ตรวจ token และการเชื่อมต่อ FortiGate ของเครื่องสแกน" : ""}</> });
  }
  if (vlan.freshness === "stale") {
    notes.push({ c: "var(--nx-warn)", text: <><b>ข้อมูลเก่า</b> — ผลสำเร็จล่าสุด {t(vlan.lastSuccessAt)} รายการอาจไม่ตรงกับตอนนี้ และจะไม่แสดง &quot;ในทะเบียนแต่ไม่ตอบ&quot; จนกว่าจะได้ผลใหม่</> });
  }
  if (vlan.suspectLow) {
    notes.push({ c: "var(--nx-warn)", text: <><b>รอบล่าสุดเห็นเครื่องน้อยผิดปกติ</b> — อาจเป็นเพราะเครื่องสแกนหลุดเน็ตระหว่างสแกน รอบนี้จึงไม่นับว่าเครื่องที่หายไปไม่ตอบ</> });
  }
  if (vlan.guest) {
    const company = vlan.counts.ok + vlan.counts.agent;
    if (company) notes.push({ c: "var(--nx-warn)", text: <><b>พบเครื่ององค์กร {company} เครื่องต่อ Wi-Fi แขกอยู่</b> — ควรย้ายกลับมาใช้ Wi-Fi พนักงาน (เครื่องในวงแขกเข้า NAS หรือเครื่องพิมพ์ในองค์กรไม่ได้)</> });
  }
  if (!notes.length) return null;
  return <div style={{ display: "grid", gap: 8 }}>{notes.map((n, i) => <p key={i} className="nxsc-note" role="status" style={{ "--c": n.c } as React.CSSProperties}>{n.text}</p>)}</div>;
}

function MatchCell({ r }: { r: ViewRow }) {
  if ((r.status === "ok" || r.status === "agent") && (r.asset || r.agent)) {
    const title = r.asset ? `${r.asset.code}${r.asset.name ? ` · ${r.asset.name}` : ""}` : `${r.agent!.hostname} (Agent ยังไม่ผูกทะเบียน)`;
    const sub = r.note ?? (r.asset?.phoneExt ? `เบอร์ภายใน ${r.asset.phoneExt}` : r.status === "agent" ? "รู้จักจาก Agent" : "IP ตรงกับทะเบียน");
    return <span className="nxsc-two"><b>{title}</b><small>{sub}</small></span>;
  }
  if (r.status === "known") return <span className="nxsc-two"><b>{r.label}</b><small>{ST.known.label}</small></span>;
  if (r.status === "off" && r.asset) return <span className="nxsc-two"><b>{r.asset.code}{r.asset.name ? ` · ${r.asset.name}` : ""}</b><small>{ST.off.label}</small></span>;
  return <span className="nxsc-tag" style={{ "--c": ST[r.status].c } as React.CSSProperties}><i />{ST[r.status].label}</span>;
}

function RowDetail({ r, vlan, canUpdate, canBind, pending, onBind, onLabel, onUnlabel, onSaveMac }: {
  r: ViewRow; vlan: IpScannerVlanView; canUpdate: boolean; canBind: boolean; pending: boolean;
  onBind: () => void; onLabel: () => void; onUnlabel: () => void; onSaveMac: () => void;
}) {
  const web = r.ports.includes(443) ? `https://${r.ip}` : r.ports.includes(80) ? `http://${r.ip}` : null;
  const bindable = !vlan.guest && r.hostId != null;
  return (
    <div className="nxsc-det" role="row">
      <dl className="nxsc-kv">
        <div><dt>IP</dt><dd className="nxsc-mono">{r.ip}{r.prevIp ? <span className="nxsc-dim"> (เดิม {r.prevIp})</span> : null}</dd></div>
        <div><dt>MAC</dt><dd className="nxsc-mono">{r.mac ?? "—"}</dd></div>
        <div><dt>ผู้ผลิต</dt><dd>{r.vendor ?? (r.status === "random" ? "สุ่ม MAC — มักเป็นมือถือ/โน้ตบุ๊กส่วนตัว" : "ไม่ทราบ")}</dd></div>
        <div><dt>เห็นครั้งแรก</dt><dd>{d(r.firstSeenAt)}</dd></div>
        {r.ports.length > 0 && <div><dt>พอร์ตที่เปิด</dt><dd>{r.ports.map((p) => `${p} ${PORT_NAME[p] ?? ""}`.trim()).join(", ")}</dd></div>}
        {r.asset?.phoneExt && <div><dt>เบอร์ภายใน</dt><dd>{r.asset.phoneExt}</dd></div>}
      </dl>
      {r.note && <p className="nxsc-note" style={{ "--c": ST[r.status].c } as React.CSSProperties}>{r.note}</p>}
      <div className="nxsc-acts">
        {r.asset && <Link className="nx-chip" href={`/assets/item/${r.asset.code}`}>{r.status === "off" ? `เปิดหน้าทรัพย์สิน ${r.asset.code} (ส่งซ่อมได้จากหน้านั้น)` : `เปิดหน้าทรัพย์สิน ${r.asset.code}`}</Link>}
        {r.agent && <Link className="nx-chip" href={`/agent-computers/${r.agent.deviceId}`}>ดูข้อมูลจาก Agent</Link>}
        {canBind && r.canSaveMac && r.asset && <button type="button" className="nx-chip" disabled={pending} onClick={onSaveMac}>บันทึก MAC นี้ลงทะเบียน</button>}
        {canBind && bindable && (r.status === "unknown" || r.status === "random" || r.status === "conflict" || r.status === "known") && (
          <button type="button" className="nx-chip" onClick={onBind}>{r.status === "conflict" ? "ผูกกับทรัพย์สินอื่น…" : vlan.id === 100 ? "ผูกกับโทรศัพท์…" : "ผูกกับทรัพย์สิน…"}</button>
        )}
        {canUpdate && r.hostId != null && (r.status === "unknown" || r.status === "random") && <button type="button" className="nx-chip" onClick={onLabel}>ตั้งชื่อว่ารู้จักแล้ว…</button>}
        {canUpdate && r.status === "known" && <>
          <button type="button" className="nx-chip" onClick={onLabel}>แก้ชื่อ</button>
          <button type="button" className="nx-chip" disabled={pending} onClick={onUnlabel}>ย้ายกลับเป็นไม่รู้จัก</button>
        </>}
        {web && <a className="nx-chip" href={web} target="_blank" rel="noreferrer">เปิดหน้าเว็บ {web} ↗</a>}
      </div>
    </div>
  );
}

function VlanMap({ vlan }: { vlan: IpScannerVlanView }) {
  const byOctet = new Map<number, ViewRow>();
  for (const r of vlan.rows) {
    const o = Number(r.ip.slice(r.ip.lastIndexOf(".") + 1));
    // แถว "ไม่ตอบ" ไม่ทับเครื่องที่ตอบอยู่จริงบน IP เดียวกัน
    if (!byOctet.has(o) || byOctet.get(o)!.status === "off") byOctet.set(o, r);
  }
  const free = 254 - [...byOctet.values()].length;
  return (
    <section className="nxsc-map" aria-label={`ผังวง ${vlan.prefix}.0/24`}>
      <div className="nxsc-cells" role="img" aria-label={`ใช้อยู่ ${vlan.counts.online} จาก 254 IP · ไม่รู้จัก ${vlan.counts.unknown} · ในทะเบียนแต่ไม่ตอบ ${vlan.counts.off} · ว่าง ${free}`}>
        {Array.from({ length: 254 }, (_, i) => {
          const r = byOctet.get(i + 1);
          return <i key={i} title={r ? `${r.ip} · ${ST[r.status].label}` : `${vlan.prefix}.${i + 1} · ว่าง`} className={r?.status === "off" ? "ring" : undefined} style={r && r.status !== "off" ? ({ "--c": ST[r.status].c } as React.CSSProperties) : undefined} />;
        })}
      </div>
      <div className="nxsc-lgd">
        <span><i style={{ "--c": "var(--nx-ok)" } as React.CSSProperties} />ตรงทะเบียน</span>
        <span><i style={{ "--c": "var(--nx-warn)" } as React.CSSProperties} />ไม่รู้จัก</span>
        <span><i style={{ "--c": "var(--nx-info)" } as React.CSSProperties} />รู้จักแล้ว</span>
        <span><i style={{ "--c": "var(--nx-muted)" } as React.CSSProperties} />สุ่ม MAC</span>
        <span><i style={{ "--c": "var(--nx-crit)" } as React.CSSProperties} />ชนกัน</span>
        <span><i className="ring" />ในทะเบียนแต่ไม่ตอบ</span>
        <span><i style={{ "--c": "rgb(var(--nx-w) / 0.06)" } as React.CSSProperties} />ว่าง {free} IP</span>
      </div>
    </section>
  );
}

function BindDialog({ row, vlanId, onClose, onDone }: { row: ViewRow; vlanId: number; onClose: () => void; onDone: () => void }) {
  const [term, setTerm] = useState("");
  const [items, setItems] = useState<BindableAsset[] | null>(null);
  const [chosen, setChosen] = useState<BindableAsset | null>(null);
  // โทรศัพท์/อุปกรณ์ IP ตายตัว → เก็บทั้ง IP และ MAC · เครื่องที่รับ IP จาก DHCP เก็บแค่ MAC (IP เปลี่ยนได้)
  const [mode, setMode] = useState<"mac" | "ip+mac">(vlanId === 100 ? "ip+mac" : "mac");
  const [error, setError] = useState<string | undefined>();
  const [searching, startSearch] = useTransition();
  const [saving, startSave] = useTransition();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const guardClose = useUnsavedChangesGuard(chosen != null || term !== "", confirm);

  function search(e?: { preventDefault(): void }) {
    e?.preventDefault();
    startSearch(async () => {
      const r = await searchBindableAssets({ q: term, vlanId });
      if (!r.ok) { toast.error(r.error ?? "ค้นหาไม่สำเร็จ"); return; }
      setItems(r.items);
    });
  }

  function save() {
    if (!chosen) { setError("กรุณาเลือกทรัพย์สิน"); return; }
    setError(undefined);
    startSave(async () => {
      const r = await bindScanHost({ hostId: row.hostId!, assetPk: chosen.pk, mode, expectedIp: row.ip });
      if (!r.ok) { toast.error(r.error ?? "ผูกไม่สำเร็จ"); return; }
      toast.success(`ผูกกับ ${chosen.code} แล้ว`);
      onDone();
    });
  }

  return (
    <>
    <Dialog open onOpenChange={(v) => { if (!saving) guardClose(v, (isOpen) => { if (!isOpen) onClose(); }); }}>
      <DialogContent className={`${NX_DLG} max-w-lg`}>
        <DialogHeader>
          <DialogTitle>{vlanId === 100 ? "ผูกกับโทรศัพท์ตั้งโต๊ะ" : "ผูกกับทรัพย์สิน"}</DialogTitle>
          <DialogDescription>
            {row.ip} · {row.mac}{row.vendor ? ` (${row.vendor})` : ""} — ระบบจะบันทึก MAC{mode === "ip+mac" ? " และ IP" : ""} ลงข้อมูลเครือข่ายของทรัพย์สินที่เลือก
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={search} className="flex gap-2">
          <Field label="ค้นหาทรัพย์สิน" className="flex-1">
            <Input value={term} onChange={(e) => setTerm(e.target.value)} placeholder={vlanId === 100 ? "รหัส ชื่อ หรือเบอร์ภายใน" : "รหัสหรือชื่อเครื่อง"} />
          </Field>
          <Button type="submit" variant="outline" className="mt-auto min-h-11" loading={searching}>ค้นหา</Button>
        </form>
        <Field label="ทรัพย์สินที่จะผูก" required group error={error}>
          <div className="max-h-64 overflow-y-auto rounded-lg border" role="listbox" aria-label="ผลการค้นหา">
            {items == null ? <p className="p-4 text-sm text-muted-foreground">พิมพ์แล้วกดค้นหา{vlanId === 100 ? " (แสดงเฉพาะโทรศัพท์ตั้งโต๊ะ)" : ""}</p>
              : items.length === 0 ? <p className="p-4 text-sm text-muted-foreground">ไม่พบทรัพย์สินที่ตรงกับคำค้น</p>
              : items.map((a) => (
                <button key={a.pk} type="button" role="option" aria-selected={chosen?.pk === a.pk} onClick={() => { setChosen(a); setError(undefined); }}
                  className={`flex min-h-11 w-full flex-col items-start gap-0.5 border-b px-3 py-2 text-left text-sm last:border-b-0 hover:bg-muted ${chosen?.pk === a.pk ? "bg-muted font-medium" : ""}`}>
                  <span>{a.code} · {a.name || "—"}{a.phoneExt ? ` · เบอร์ ${a.phoneExt}` : ""}</span>
                  <span className="text-[13px] text-muted-foreground">{a.ip ? `IP ${a.ip}` : "ยังไม่มี IP"} · {a.mac ? `MAC ${a.mac}` : "ยังไม่มี MAC"}</span>
                </button>
              ))}
          </div>
        </Field>
        <Field label="บันทึกอะไรลงทะเบียน" group>
          <div className="grid gap-1">
            <label className="flex min-h-11 items-center gap-2 text-sm"><input type="radio" name="bind-mode" checked={mode === "mac"} onChange={() => setMode("mac")} />เฉพาะ MAC — เครื่องที่รับ IP อัตโนมัติ (DHCP)</label>
            <label className="flex min-h-11 items-center gap-2 text-sm"><input type="radio" name="bind-mode" checked={mode === "ip+mac"} onChange={() => setMode("ip+mac")} />MAC และ IP {row.ip} — อุปกรณ์ที่ตั้ง IP ตายตัว</label>
          </div>
        </Field>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => guardClose(false, (isOpen) => { if (!isOpen) onClose(); })} disabled={saving}>ยกเลิก</Button>
          <Button type="button" onClick={save} loading={saving}>ผูกเครื่อง</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    {confirmDialog}
    </>
  );
}

/**
 * ตั้งเครื่องสแกนทุกสาขาในหน้าต่างเดียว (ผู้ดูแลระบบ) — สาขาละ 1 แถว: เครื่องสแกนตอนนี้ วงที่ดูแล สถานะ
 * กดแถวเพื่อเลือกเครื่อง (เฉพาะคอมที่ติด Agent และผูกกับทะเบียนของสาขานั้น) · โรงพยาบาลต้องอยู่วง VLAN 1 · สาขาอื่นวงมาจาก IP ของเครื่อง
 */
function ScannerDialog({ sites, initialSiteId, onClose, onDone }: { sites: IpScannerSiteView[]; initialSiteId: number; onClose: () => void; onDone: () => void }) {
  const [openSite, setOpenSite] = useState<number | null>(initialSiteId);
  const [devices, setDevices] = useState<Record<number, ScannerCandidate[] | undefined>>({});
  const [chosen, setChosen] = useState<number | null>(null);
  const [error, setError] = useState<string | undefined>();
  const [saving, startSave] = useTransition();
  const [changed, setChanged] = useState(false);

  useEffect(() => {
    if (openSite == null || devices[openSite]) return;
    let alive = true;
    void listScannerCandidates(openSite).then((r) => {
      if (!alive) return;
      if (!r.ok) toast.error(r.error ?? "โหลดรายชื่อเครื่องไม่สำเร็จ");
      setDevices((m) => ({ ...m, [openSite]: r.devices }));
    });
    return () => { alive = false; };
  }, [openSite, devices]);

  function toggle(siteId: number) {
    setOpenSite(openSite === siteId ? null : siteId);
    setChosen(null);
    setError(undefined);
  }

  function save(site: IpScannerSiteView, deviceId: number | null) {
    startSave(async () => {
      const r = await setNetworkScanner({ siteId: site.siteId, deviceId });
      if (!r.ok) { setError(r.error ?? "บันทึกไม่สำเร็จ"); return; }
      toast.success(deviceId == null ? `ยกเลิกเครื่องสแกนของ${site.name}แล้ว` : `ตั้งเครื่องสแกนของ${site.name}แล้ว — เครื่องจะเริ่มสแกนหลังติดต่อรอบถัดไป (ไม่เกิน ${AGENT_HEARTBEAT_MINUTES} นาที)`);
      setChanged(true);
      setOpenSite(null);
      setChosen(null);
      setDevices({});
      onDone();
    });
  }

  const hospitalPrefix = SCAN_VLANS.find((v) => v.source === "local")?.prefix ?? "";
  return (
    <Dialog open onOpenChange={(v) => { if (!v && !saving) (changed ? onDone : onClose)(); }}>
      <DialogContent className={`${NX_DLG} max-w-2xl`}>
        <DialogHeader>
          <DialogTitle>เครื่องสแกน IP — สาขาละ 1 เครื่อง</DialogTitle>
          <DialogDescription>
            เลือกได้เฉพาะคอมที่ติด Agent และผูกกับทะเบียนของสาขานั้น · สาขาเป็นวงเดียว ระบบหาวงให้เองจาก IP ของเครื่อง ·
            โรงพยาบาลต้องเป็นเครื่องที่ต่อสายแลนอยู่วง VLAN 1 ({hospitalPrefix}.x) · ควรเลือกเครื่องที่เปิดทั้งวันและ IP ไม่เปลี่ยน
          </DialogDescription>
        </DialogHeader>
        <div className="max-h-[60vh] overflow-y-auto rounded-lg border">
          {sites.map((s) => {
            const open = openSite === s.siteId;
            const list = devices[s.siteId];
            const nets = s.isHospital ? SCAN_VLANS.map((v) => v.prefix).join(" · ") : s.vlans[0] ? `${s.vlans[0].prefix}.0/24` : "—";
            return (
              <div key={s.siteId} className="border-b last:border-b-0">
                <button type="button" aria-expanded={open} onClick={() => toggle(s.siteId)}
                  className={`grid min-h-12 w-full grid-cols-1 gap-1 px-3 py-2 text-left text-sm hover:bg-muted sm:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_minmax(0,0.9fr)] sm:items-center sm:gap-3 ${open ? "bg-muted" : ""}`}>
                  <span className="font-medium">{s.name}</span>
                  <span className="text-[13px] text-muted-foreground">{s.scanner ? `${s.scanner.hostname} · ${nets}` : s.agents > 0 ? `มี Agent ${s.agents} เครื่อง` : "ยังไม่มีคอมที่ติด Agent"}</span>
                  <span className="text-[13px]" style={{ color: s.scanner ? "var(--nx-ok, hsl(var(--primary)))" : "hsl(var(--muted-foreground))" }}>
                    {s.scanner ? "● สแกนอยู่" : s.agents > 0 ? "● ยังไม่ได้เลือกเครื่อง" : "● ต้องติดตั้ง Agent ก่อน"}
                  </span>
                </button>
                {open && (
                  <div className="grid gap-2 bg-muted/40 px-3 py-3">
                    <div role="listbox" aria-label={`เครื่องที่เลือกได้ของ${s.name}`} className="overflow-hidden rounded-md border bg-background">
                      {list == null ? <p className="p-3 text-sm text-muted-foreground">กำลังโหลด…</p>
                        : list.length === 0 ? <p className="p-3 text-sm text-muted-foreground">ไม่พบคอมของสาขานี้ที่ติด Agent อนุมัติแล้ว และติดต่อมาภายใน 7 วัน (เครื่องต้องผูกกับทะเบียนของสาขานี้)</p>
                        : list.map((dv) => {
                          const wrongNet = s.isHospital ? dv.prefix !== hospitalPrefix : SCAN_VLANS.some((v) => v.prefix === dv.prefix);
                          return (
                            <button key={dv.id} type="button" role="option" aria-selected={chosen === dv.id} onClick={() => { setChosen(dv.id); setError(undefined); }}
                              className={`flex min-h-11 w-full items-center justify-between gap-3 border-b px-3 py-2 text-left text-sm last:border-b-0 hover:bg-muted ${chosen === dv.id ? "bg-muted font-medium" : ""}`}>
                              <span>{dv.hostname}{s.scanner?.deviceId === dv.id ? " (ตอนนี้)" : ""}</span>
                              <span className="text-[13px] text-muted-foreground">
                                {dv.ipAddress ?? "ไม่ทราบ IP"}
                                {wrongNet ? (s.isHospital ? " · ไม่ได้อยู่ VLAN 1" : " · อยู่วงโรงพยาบาล") : !s.isHospital && dv.prefix ? ` · วง ${dv.prefix}.0/24` : ""}
                              </span>
                            </button>
                          );
                        })}
                    </div>
                    {error && <p className="text-[13px] text-destructive" role="alert">{error}</p>}
                    <div className="flex flex-wrap justify-end gap-2">
                      {s.scanner && <Button type="button" variant="outline" onClick={() => save(s, null)} disabled={saving}>ยกเลิกเครื่องสแกนของสาขานี้</Button>}
                      <Button type="button" variant="primary" loading={saving} onClick={() => {
                        if (chosen == null) { setError("กรุณาเลือกเครื่อง"); return; }
                        if (chosen === s.scanner?.deviceId) { setError("เครื่องนี้เป็นเครื่องสแกนของสาขานี้อยู่แล้ว"); return; }
                        save(s, chosen);
                      }}>ตั้งเป็นเครื่องสแกน</Button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={() => (changed ? onDone : onClose)()} disabled={saving}>ปิด</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
