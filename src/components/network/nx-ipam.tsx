"use client";

import { Select } from "@/components/ui/select";
import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NX_DIALOG } from "@/components/design/design-actions";
import { createSite, renameSite } from "@/lib/actions/sites";
import {
  IPAM_ASSIGNABLE, IPAM_FIRST_ASSIGNABLE, IPAM_LAST_ASSIGNABLE, buildIpamModel, ipamPercent, usedInBlock,
  type IpamCell, type IpamModel, type IpamState, type IpamSubnet,
} from "@/lib/ipam/ipam.pure";
import "@/styles/nx-theme.css";
import "./nx-ipam.css";

/**
 * IPAM แบบ B "สมุดวง" (docs/mockups/ipam-nx-minimal-b.html) — วงเครือข่าย → ข้อมูลของวง → พื้นที่ address → ตาราง address
 * ตรรกะของผัง (สถานะของช่อง ช่วงว่าง จำนวนที่ใช้) อยู่ที่ src/lib/ipam/ipam.pure.ts เท่านั้น ห้ามคิดซ้ำในไฟล์นี้
 */

const PAGE_SIZE = 25;
const LABEL: Record<IpamState, string> = { reg: "ลงทะเบียนแล้ว", agent: "Agent เห็น ยังไม่ลงทะเบียน", check: "ต้องตรวจ", free: "ว่าง", sys: "Gateway และสงวน" };
const SHORT: Record<IpamState, string> = { reg: "ลงทะเบียน", agent: "Agent เห็น", check: "ต้องตรวจ", free: "ว่าง", sys: "สงวน" };
const STATE_ORDER: IpamState[] = ["reg", "agent", "check", "free", "sys"];
const SYS_NAME: Record<number, string> = { 0: "Network address", 1: "Gateway (กันไว้)", 254: "Gateway (กันไว้)", 255: "Broadcast" };
const BAR_STATES = ["reg", "agent", "check"] as const;

type SortKey = "ip" | "st" | "label" | "kind" | "loc" | "seen";
const SORT_OPTIONS: Array<{ key: SortKey; label: string }> = [
  { key: "ip", label: "เรียงตาม IP" }, { key: "label", label: "เรียงตามชื่อ" }, { key: "kind", label: "เรียงตามประเภท" },
  { key: "loc", label: "เรียงตามที่ตั้ง" }, { key: "seen", label: "เรียงตามเห็นล่าสุด" },
];
const COLUMNS: Array<{ key: SortKey | null; label: string; cls?: string }> = [
  { key: "ip", label: "IP" }, { key: "st", label: "สถานะ" }, { key: "label", label: "ชื่อเครื่อง" }, { key: "kind", label: "ประเภท · รุ่น" },
  { key: null, label: "MAC", cls: "plain h-mac" }, { key: "loc", label: "ที่ตั้ง" }, { key: "seen", label: "เห็นล่าสุด" },
];

interface DevRow {
  type: "dev"; octet: number; st: IpamState; label: string; assetId: string; note: string; kind: string; model: string;
  port: number | null; mac: string; loc: string; seen: string; seenAt: number; href: string;
}
type Row = DevRow | { type: "gap"; octet: number; to: number } | { type: "sys"; octet: number };

const dhcpWord = (dhcp: boolean | null) => (dhcp === null ? "" : dhcp ? "DHCP" : "IP คงที่");

function devRow(c: IpamCell): DevRow {
  const r = c.regs[0], own = r ? c.agents.find((a) => a.assetPk === r.assetPk) : undefined;
  const other = r ? c.agents.find((a) => a.assetPk !== r.assetPk) : c.agents[0];
  const a = own ?? other;
  const seen = a ? [a.seenLabel, dhcpWord(a.dhcp)].filter(Boolean).join(" · ") : "";
  if (!r && a) {
    return { type: "dev", octet: c.octet, st: c.state, label: a.hostname, assetId: a.assetId, note: "", kind: "คอมพิวเตอร์", model: "", port: null, mac: a.mac, loc: a.location, seen, seenAt: a.seenAt, href: `/agent-computers/${a.deviceId}` };
  }
  const note = c.regs.length > 1 ? `ซ้ำกับ ${c.regs.slice(1).map((x) => x.assetId).join(", ")}` : other ? `Agent เห็น ${other.hostname}` : "";
  return { type: "dev", octet: c.octet, st: c.state, label: r.label, assetId: r.assetId, note, kind: r.kind, model: r.model, port: r.port, mac: r.mac || own?.mac || "", loc: r.location, seen, seenAt: a?.seenAt ?? 0, href: `/assets/item/${r.assetId}` };
}

function copyIp(ip: string) {
  navigator.clipboard.writeText(ip).then(
    () => toast.success(`คัดลอก ${ip} แล้ว`),
    () => toast.error(`คัดลอกไม่ได้ — IP คือ ${ip}`),
  );
}

function UseBar({ model }: { model: IpamModel }) {
  return (
    <span className="nxip-bar" aria-hidden="true">
      {BAR_STATES.map((k) => (model.counts[k] ? <i key={k} className={k} style={{ width: `${(model.counts[k] / IPAM_ASSIGNABLE) * 100}%` }} /> : null))}
    </span>
  );
}

function Tag({ st, children }: { st: IpamState; children: React.ReactNode }) {
  return <span className={`nxip-tag ${st}`}><i className={`nxip-sw ${st}`} />{children}</span>;
}

export function NxIpam({ subnets }: { subnets: IpamSubnet[] }) {
  const [withAgent, setWithAgent] = useState(true);
  const [netKey, setNetKey] = useState<string | null>(null);
  const [filter, setFilter] = useState<IpamState | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "ip", dir: 1 });
  const [page, setPage] = useState(1);
  const [dialog, setDialog] = useState<null | "rename" | "add">(null);

  // วงที่มีแต่เครื่องจาก Agent หายไปเมื่อปิดชั้น Agent
  const nets = useMemo(
    () => subnets.map((n) => ({ net: n, model: buildIpamModel(n, withAgent) })).filter((x) => x.net.reg.length > 0 || (withAgent && x.net.agent.length > 0)),
    [subnets, withAgent],
  );
  const current = nets.find((x) => x.net.key === netKey) ?? nets[0];

  if (!current) {
    return (
      <div className="nxip nx-enter">
        <div className="nx-card nxip-empty">
          <b>ยังไม่มีวงเครือข่าย</b>
          <p>วงสร้างจากช่อง IP Address ของอุปกรณ์ในทะเบียน กรอก IP ให้อุปกรณ์ในหมวดด้านล่างแล้ววงของสาขานั้นจะขึ้นที่หน้านี้</p>
          <div>
            <Link className="nx-chip" href="/assets/network">อุปกรณ์เครือข่าย</Link>
            <Link className="nx-chip" href="/assets/ap">Access Point</Link>
            <Link className="nx-chip" href="/assets/access-control">ระบบควบคุมการเข้าออก</Link>
          </div>
        </div>
      </div>
    );
  }

  const { net, model } = current;
  const base = net.subnet;
  const states = STATE_ORDER.filter((k) => withAgent || (k !== "agent" && k !== "check"));
  const activeFilter = filter && states.includes(filter) ? filter : null;
  const pickedCell = picked === null ? null : model.cells[picked];
  const reset = () => { setPicked(null); setPage(1); };

  return (
    <div className="nxip">
      <div className="nxip-lay nx-enter">
        <aside className="nxip-rail" aria-labelledby="nxip-h-nets">
          <div className="nxip-railh">
            <h2 id="nxip-h-nets">วงเครือข่าย</h2>
            <DropdownMenu>
              <DropdownMenuTrigger asChild><button type="button" className="nx-chip">จัดการสาขา ▾</button></DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {net.siteId !== null && <DropdownMenuItem onSelect={() => setDialog("rename")}>แก้ชื่อสาขาของวงนี้</DropdownMenuItem>}
                <DropdownMenuItem onSelect={() => setDialog("add")}>เพิ่มสาขา</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
          <div className="nxip-nets" role="group" aria-label="เลือกวงเครือข่าย">
            {nets.map((x) => (
              <button key={x.net.key} type="button" className="nxip-net" aria-pressed={x.net.key === net.key}
                onClick={() => { setNetKey(x.net.key); setFilter(null); reset(); }}>
                <span className="s">{x.net.siteName}</span>
                <span className="c">{x.net.subnet}.0/24</span>
                <UseBar model={x.model} />
                <span className="n">ใช้ {x.model.used} / {IPAM_ASSIGNABLE} · {ipamPercent(x.model.used)}%{x.net.reg.length === 0 ? " · จาก Agent เท่านั้น" : ""}</span>
              </button>
            ))}
          </div>
        </aside>

        <div className="nxip-main nx-enter">
          <section className="nx-card nxip-sheet" aria-labelledby="nxip-h-cidr">
            <div className="nxip-id">
              <h2>{net.siteName}</h2>
              <div className="nxip-cidr" id="nxip-h-cidr">{base}.0<span>/24</span></div>
              <div className="nxip-use">
                <UseBar model={model} />
                <p>ใช้ไป <b>{model.used}</b> จาก {IPAM_ASSIGNABLE} address ที่แจกได้ · <b>{ipamPercent(model.used)}%</b> · ว่าง <b>{model.counts.free}</b></p>
              </div>
            </div>
            <dl className="nxip-kv">
              <dt>Netmask</dt><dd>255.255.255.0</dd>
              <dt>Gateway</dt><dd>{base}.1<small>กัน .254 ไว้ด้วย</small></dd>
              <dt>Broadcast</dt><dd>{base}.255</dd>
              <dt>ช่วงแจกได้</dt><dd>{base}.{IPAM_FIRST_ASSIGNABLE} – .{IPAM_LAST_ASSIGNABLE}<small>{IPAM_ASSIGNABLE} address</small></dd>
              <dt className="nextk">IP ว่างตัวถัดไป</dt>
              {model.firstFree === null
                ? <dd className="next full">วงนี้เต็มแล้ว</dd>
                : <dd className="next"><span>{base}.{model.firstFree}</span><button type="button" className="nxip-btn" onClick={() => copyIp(`${base}.${model.firstFree}`)}>คัดลอก</button></dd>}
            </dl>
          </section>

          <div className="nxip-strip" role="group" aria-label="กรองตามสถานะ">
            {states.map((k) => (
              <button key={k} type="button" aria-pressed={activeFilter === k} onClick={() => { setFilter(activeFilter === k ? null : k); setPage(1); }}>
                <span className="l"><i className={`nxip-sw ${k}`} />{LABEL[k]}</span>
                <span className="v">{model.counts[k]}</span>
              </button>
            ))}
          </div>

          <section className="nx-card" aria-labelledby="nxip-h-map">
            <div className="nxip-maph">
              <h2 id="nxip-h-map">พื้นที่ address <span>1 ช่อง = 1 IP · ตัวเลขท้ายแถวคือจำนวนที่ใช้ในบล็อก</span></h2>
              <button type="button" className="nx-chip nxip-tg" aria-pressed={withAgent} onClick={() => { setWithAgent(!withAgent); reset(); }}>รวมเครื่องที่ Agent เห็น</button>
            </div>
            <AddressSpace base={base} model={model} filter={activeFilter} picked={picked} onPick={(o) => setPicked(picked === o ? null : o)} />
            <div className="nxip-pic" role="img" aria-label={`พื้นที่ address ของวง ${base}.0/24 ใช้ไป ${model.used} จาก ${IPAM_ASSIGNABLE} รายละเอียดอยู่ในตาราง address ด้านล่าง`}>
              {model.cells.map((c) => <i key={c.octet} className={`${c.state}${activeFilter && activeFilter !== c.state ? " dim" : ""}`} />)}
            </div>
            <div className="nxip-ends" aria-hidden="true"><span>.0</span><span>.255</span></div>
            <div className="nxip-sel" aria-live="polite">
              {pickedCell ? <Picked base={base} cell={pickedCell} model={model} withAgent={withAgent} /> : <span className="hint">กดช่องเพื่อดูว่า address นั้นใครใช้อยู่ หรือคัดลอก address ที่ว่าง</span>}
            </div>
          </section>

          <AddressTable base={base} model={model} filter={activeFilter} picked={picked} query={query} onQuery={(v) => { setQuery(v); setPage(1); }}
            sort={sort} onSort={(s) => { setSort(s); setPage(1); }} page={page} onPage={setPage} />

          {net.gaps.length > 0 && (
            <div className="nxip-gaps">
              <p><b>ยังไม่ได้กรอก IP {net.gaps.reduce((n, g) => n + g.count, 0)} เครื่อง</b> ในสาขานี้ จึงยังไม่ขึ้นในวง</p>
              <div>{net.gaps.map((g) => <Link key={g.href} className="nx-chip" href={g.href}>{g.label} <b>{g.count}</b></Link>)}</div>
            </div>
          )}
        </div>
      </div>

      {/* หน้าต่างอยู่นอกเมนูเสมอ — วางใต้ DropdownMenuContent แล้วเปิดไม่ขึ้น (CLAUDE.md กติกาถาวร) */}
      {dialog === "rename" && net.siteId !== null && <SiteDialog key="rename" mode="rename" siteId={net.siteId} initialName={net.siteName} onClose={() => setDialog(null)} />}
      {dialog === "add" && <SiteDialog key="add" mode="add" siteId={null} initialName="" onClose={() => setDialog(null)} />}
    </div>
  );
}

/** ผัง 256 ช่อง: จอกว้างแถวละบล็อก /27 (32 ช่อง) จอกลางแถวละ /28 (16 ช่อง) — ป้ายและตัวเลขท้ายแถวสลับด้วย CSS (.r32/.r16) */
function AddressSpace({ base, model, filter, picked, onPick }: { base: string; model: IpamModel; filter: IpamState | null; picked: number | null; onPick: (octet: number) => void }) {
  const out: React.ReactNode[] = [];
  for (let k = 0; k < 16; k++) {
    const from = k * 16, u16 = usedInBlock(model, from, from + 16);
    if (k % 2 === 0) out.push(<span key={`l32-${k}`} className="nxip-rl r32">.{from}/27</span>);
    out.push(<span key={`l16-${k}`} className="nxip-rl r16">.{from}/28</span>);
    for (let o = from; o < from + 16; o++) {
      const c = model.cells[o];
      out.push(
        <button key={o} type="button" className={`nxip-cell ${c.state}${filter && filter !== c.state ? " dim" : ""}`} aria-pressed={picked === o}
          aria-label={`${base}.${o} ${LABEL[c.state]}`} onClick={() => onPick(o)}>{o}</button>,
      );
    }
    out.push(<span key={`c16-${k}`} className={`nxip-rc r16${u16 ? " on" : ""}`}>{u16}/16</span>);
    if (k % 2 === 1) { const u32 = usedInBlock(model, from - 16, from + 16); out.push(<span key={`c32-${k}`} className={`nxip-rc r32${u32 ? " on" : ""}`}>{u32}/32</span>); }
  }
  return <div className="nxip-grid">{out}</div>;
}

function Picked({ base, cell, model, withAgent }: { base: string; cell: IpamCell; model: IpamModel; withAgent: boolean }) {
  const ip = `${base}.${cell.octet}`;
  let who: React.ReactNode, act: React.ReactNode = null;
  if (cell.state === "free") {
    const rg = model.ranges.find(([a, b]) => a <= cell.octet && cell.octet <= b);
    who = <><b>ยังไม่มีเครื่องใช้</b><span>{rg ? `อยู่ในช่วงว่าง .${rg[0]} – .${rg[1]} (${rg[1] - rg[0] + 1} IP)` : `ไม่อยู่ในทะเบียน${withAgent ? " และ Agent ไม่เห็นเครื่องที่ IP นี้" : ""}`}</span></>;
    act = <button type="button" className="nx-chip" onClick={() => copyIp(ip)}>คัดลอก {ip}</button>;
  } else if (cell.state === "sys") {
    who = <><b>{SYS_NAME[cell.octet]}</b><span>{cell.octet === 0 || cell.octet === 255 ? "แจกให้เครื่องไม่ได้" : "กันไว้ให้เราเตอร์ตามธรรมเนียมของทุกวง (.1 และ .254)"}</span></>;
  } else {
    const row = devRow(cell), r = cell.regs[0];
    const other = r ? cell.agents.find((a) => a.assetPk !== r.assetPk) : undefined;
    if (cell.state === "check" && r) {
      who = (
        <>
          <b>ทะเบียน: {cell.regs.map((x) => `${x.label} (${x.assetId})`).join(" และ ")}</b>
          <span>
            {cell.regs.length > 1 ? "ทะเบียนให้ IP นี้มากกว่าหนึ่งเครื่อง" : ""}
            {other ? `${cell.regs.length > 1 ? " · " : ""}Agent เห็น ${other.hostname}${other.mac ? ` (${other.mac})` : ""} ที่ address นี้เมื่อ ${other.seenLabel}${dhcpWord(other.dhcp) ? ` ${dhcpWord(other.dhcp)}` : ""}` : ""}
            {" — ตรวจว่า IP ในทะเบียนถูกหรือไม่"}
          </span>
        </>
      );
    } else {
      const bits = [row.assetId, row.kind, row.model, row.loc, row.port ? `พอร์ต ${row.port}` : "", row.mac ? `MAC ${row.mac}` : "",
        cell.state === "agent" ? (cell.agents[0].dhcp === false ? "ตั้ง IP คงที่ในเครื่อง ยังไม่ได้กรอกในทะเบียน" : cell.agents[0].dhcp ? "ได้ IP จาก DHCP" : "") : "",
        row.seen ? `เห็นล่าสุด ${cell.state === "agent" ? cell.agents[0].seenLabel : row.seen}` : ""].filter(Boolean);
      who = <><b>{row.label}</b><span>{bits.join(" · ")}</span></>;
    }
    act = <Link className="nx-chip" href={row.href}>{cell.state === "agent" ? "เปิดหน้าเครื่อง" : "เปิดหน้าอุปกรณ์"}</Link>;
  }
  return <><span className="ip">{ip}</span><Tag st={cell.state}>{LABEL[cell.state]}</Tag><span className="who">{who}</span>{act}</>;
}

/** ตาราง address: เรียงตาม IP และไม่ได้ค้นหา = ทั้งวง (ช่วงว่างยุบเป็นแถวเดียว) · เรียงคอลัมน์อื่นหรือค้นหา = เฉพาะ address ที่มีเครื่อง */
function AddressTable({ base, model, filter, picked, query, onQuery, sort, onSort, page, onPage }: {
  base: string; model: IpamModel; filter: IpamState | null; picked: number | null; query: string; onQuery: (v: string) => void;
  sort: { key: SortKey; dir: 1 | -1 }; onSort: (s: { key: SortKey; dir: 1 | -1 }) => void; page: number; onPage: (p: number) => void;
}) {
  const router = useRouter();
  const q = query.trim().toLowerCase();
  const whole = sort.key === "ip" && !q;

  const rows = useMemo(() => {
    let list: Row[] = [];
    for (const c of model.cells) {
      if (c.state === "sys") { if (whole && (!filter || filter === "sys")) list.push({ type: "sys", octet: c.octet }); }
      else if (c.state === "free") {
        const rg = model.ranges.find((x) => x[0] === c.octet);
        if (rg && whole && (!filter || filter === "free")) list.push({ type: "gap", octet: c.octet, to: rg[1] });
      } else if (!filter || filter === c.state) list.push(devRow(c));
    }
    if (q) list = list.filter((r) => r.type === "dev" && [`${base}.${r.octet}`, r.label, r.assetId, r.note, r.kind, r.model, r.mac, r.loc, SHORT[r.st]].join(" ").toLowerCase().includes(q));
    const val = (r: Row): string | number => {
      if (r.type !== "dev") return "";
      if (sort.key === "seen") return r.seenAt;
      if (sort.key === "st") return STATE_ORDER.indexOf(r.st);
      return sort.key === "ip" ? r.octet : r[sort.key];
    };
    return list.sort((a, b) => {
      if (sort.key === "ip") return (a.octet - b.octet) * sort.dir;
      const x = val(a), y = val(b);
      return ((typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "th")) || a.octet - b.octet) * sort.dir;
    });
  }, [model, filter, q, whole, sort, base]);

  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const at = Math.min(page, pages), from = (at - 1) * PAGE_SIZE, part = rows.slice(from, from + PAGE_SIZE);
  const summary = whole && !filter ? `${base}.0 – .255 · ${model.used} เครื่อง · ช่วงว่าง ${model.ranges.length} ช่วง` : `${rows.length} รายการ`;

  return (
    <section className="nxip-box" aria-labelledby="nxip-h-list">
      <div className="nxip-bh">
        <h2 id="nxip-h-list">ตาราง address <span>{summary}</span></h2>
        <div className="nxip-tools">
          <input className="nxip-in" type="search" value={query} onChange={(e) => onQuery(e.target.value)} placeholder="ค้นหา IP ชื่อ รหัส MAC ที่ตั้ง" aria-label="ค้นหาในวงนี้" />
          <Select className="nxip-sort" aria-label="เรียงตาม" value={SORT_OPTIONS.some((o) => o.key === sort.key) ? sort.key : "ip"} onChange={(e) => onSort({ key: e.target.value as SortKey, dir: 1 })}>
            {SORT_OPTIONS.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
          </Select>
        </div>
      </div>
      <div className="nxip-scroll">
        <table className="nxip-tbl">
          <thead>
            <tr>
              {COLUMNS.map((col) => col.key === null
                ? <th key={col.label} className={col.cls}>{col.label}</th>
                : (
                  <th key={col.key} aria-sort={sort.key === col.key ? (sort.dir > 0 ? "ascending" : "descending") : undefined}>
                    <button type="button" onClick={() => onSort({ key: col.key as SortKey, dir: sort.key === col.key && sort.dir > 0 ? -1 : 1 })}>{col.label}</button>
                  </th>
                ))}
            </tr>
          </thead>
          <tbody>
            {part.map((r) => {
              if (r.type === "gap") {
                const n = r.to - r.octet + 1, ip = `${base}.${r.octet}`;
                return (
                  <tr key={`g${r.octet}`} className="gap">
                    <td className="c-ip">{ip}{n > 1 ? ` – .${r.to}` : ""}</td>
                    <td className="c-st"><Tag st="free">ว่าง {n} IP</Tag></td>
                    <td className="c-dev"><button type="button" className="nx-chip" onClick={() => copyIp(ip)}>คัดลอก {ip}</button></td>
                    <td className="c-fill" colSpan={4} />
                  </tr>
                );
              }
              if (r.type === "sys") {
                return (
                  <tr key={`s${r.octet}`} className="sys">
                    <td className="c-ip">{base}.{r.octet}</td>
                    <td className="c-st"><Tag st="sys">สงวน</Tag></td>
                    <td className="c-fill" colSpan={5}>{SYS_NAME[r.octet]}</td>
                    <td className="c-meta">{SYS_NAME[r.octet]}</td>
                  </tr>
                );
              }
              const kind = [r.kind, r.model].filter(Boolean).join(" · ");
              return (
                <tr key={`d${r.octet}`} className={`dev${picked === r.octet ? " hl" : ""}`} onClick={() => router.push(r.href)}>
                  <td className="c-ip">{base}.{r.octet}{r.port ? <small>:{r.port}</small> : null}</td>
                  <td className="c-st"><Tag st={r.st}>{SHORT[r.st]}</Tag></td>
                  <td className="c-dev"><Link href={r.href} onClick={(e) => e.stopPropagation()}><span>{r.label}</span><small>{[r.assetId, r.note].filter(Boolean).join(" · ")}</small></Link></td>
                  <td className="c-kind">{kind}</td>
                  <td className="c-mac">{r.mac || "—"}</td>
                  <td className="c-loc">{r.loc || "—"}</td>
                  <td className="c-seen">{r.seen || "—"}</td>
                  <td className="c-meta">{[kind, r.loc, r.seen].filter(Boolean).join(" · ")}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {rows.length === 0 && <div className="nxip-none">ไม่มี address ที่ตรงกับตัวกรอง</div>}
      <div className="nxip-pg">
        <span>{rows.length ? `แถว ${from + 1}–${from + part.length} จาก ${rows.length} · หน้า ${at} / ${pages}` : ""}</span>
        <div>
          <button type="button" className="nx-chip" disabled={at <= 1} onClick={() => onPage(at - 1)}>ก่อนหน้า</button>
          <button type="button" className="nx-chip" disabled={at >= pages} onClick={() => onPage(at + 1)}>ถัดไป</button>
        </div>
      </div>
    </section>
  );
}

/** แก้ชื่อสาขา / เพิ่มสาขา — เพิ่มจากหน้านี้เป็น "สาขา" เสมอ (อาคารในโรงพยาบาลเพิ่มที่ /settings/sites ซึ่งเลือกประเภทได้) */
function SiteDialog({ mode, siteId, initialName, onClose }: { mode: "rename" | "add"; siteId: number | null; initialName: string; onClose: () => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [code, setCode] = useState("");
  const [siteName, setSiteName] = useState(initialName);
  const [errors, setErrors] = useState<{ code?: string; siteName?: string }>({});
  const { confirm, dialog: confirmDialog } = useConfirm();
  const guardClose = useUnsavedChangesGuard(code.trim() !== "" || siteName.trim() !== initialName.trim(), confirm);
  const close = () => { if (!pending) void guardClose(false, onClose); };

  const submit = (e: { preventDefault(): void }) => {
    e.preventDefault();
    const next: typeof errors = {};
    if (mode === "add" && !code.trim()) next.code = "กรอกรหัสสาขา";
    if (!siteName.trim()) next.siteName = "กรอกชื่อสาขา";
    setErrors(next);
    if (next.code || next.siteName) return;
    start(async () => {
      const res = mode === "add" ? await createSite(code, siteName, "branch") : await renameSite(siteId as number, siteName);
      if (!res.success) { setErrors({ siteName: res.error ?? "บันทึกไม่สำเร็จ" }); return; }
      toast.success(mode === "add" ? "เพิ่มสาขาแล้ว" : "เปลี่ยนชื่อสาขาแล้ว");
      onClose();
      router.refresh();
    });
  };

  return (
    <>
      <Dialog open onOpenChange={(v) => { if (!v) close(); }}>
        <DialogContent className={NX_DIALOG}>
          <form onSubmit={submit} className="grid gap-4" noValidate>
            <DialogHeader><DialogTitle>{mode === "add" ? "เพิ่มสาขา" : "แก้ชื่อสาขา"}</DialogTitle></DialogHeader>
            {mode === "add" && (
              <Field label="รหัสสาขา" required error={errors.code} hint="เช่น LKB">
                <Input value={code} onChange={(e) => setCode(e.target.value)} maxLength={10} autoFocus />
              </Field>
            )}
            <Field label="ชื่อสาขา" required error={errors.siteName}
              hint={mode === "add" ? "เพิ่มเป็นสาขา ถ้าต้องการเพิ่มอาคารในโรงพยาบาลให้ไปที่ ตั้งค่า › สาขาและอาคาร" : "ชื่อนี้ใช้ทุกหน้าที่แสดงสาขา"}>
              <Input value={siteName} onChange={(e) => setSiteName(e.target.value)} autoFocus={mode === "rename"} />
            </Field>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={close}>ยกเลิก</Button>
              <Button type="submit" variant="primary" disabled={pending}>{pending ? "กำลังบันทึก…" : "บันทึก"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </>
  );
}
