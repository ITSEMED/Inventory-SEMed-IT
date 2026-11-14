"use client";

import { Select } from "@/components/ui/select";
import { useMemo, useState, useTransition } from "react";
import Link from "@/components/ui/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { NX_DIALOG } from "@/components/design/design-actions";
import { createSite, renameSite } from "@/lib/actions/sites";
import { bulkAddIpamReservations, deleteIpamNetwork, deleteIpamReservation, saveIpamNetwork, saveIpamReservation } from "@/lib/actions/ipam";
import {
  IPAM_SCAN_FRESH_DAYS, IPAM_STATE_ORDER, buildIpamModel, ipamPercent, normalizeIpamMac, parseIpamBulk, usedInBlock, validateIpamNetwork, validateIpamReservation,
  type IpamCell, type IpamModel, type IpamNetworkErrors, type IpamPageData, type IpamResEntry, type IpamReservationErrors, type IpamSiteRef, type IpamState, type IpamSubnet,
} from "@/lib/ipam/ipam.pure";
import "@/styles/nx-theme.css";
import "./nx-ipam.css";

/**
 * IPAM แบบ B "สมุดวง" + รอบ 2569-11-13 (docs/mockups/ipam-networks.src.html): รางวงจัดกลุ่มตามสาขา · ตั้งวงเอง · กรอก IP เอง · ชั้นสแกน
 * ตรรกะของผัง (สถานะของช่อง ช่วงว่าง จำนวนที่ใช้) และการตรวจค่าที่กรอกอยู่ที่ src/lib/ipam/ipam.pure.ts เท่านั้น ห้ามคิดซ้ำในไฟล์นี้
 */

const PAGE_SIZE = 25;
const LABEL: Record<IpamState, string> = {
  reg: "ลงทะเบียนแล้ว", res: "กรอกเอง", agent: "Agent เห็น ยังไม่ลงทะเบียน", scan: "สแกนเห็น ยังไม่รู้จัก",
  check: "ต้องตรวจ", free: "ว่าง", pool: "ช่วง DHCP", sys: "Gateway และสงวน",
};
const SHORT: Record<IpamState, string> = { reg: "ลงทะเบียน", res: "กรอกเอง", agent: "Agent เห็น", scan: "สแกนเห็น", check: "ต้องตรวจ", free: "ว่าง", pool: "DHCP", sys: "สงวน" };
const BAR_STATES = ["reg", "res", "agent", "scan", "check"] as const;

type SortKey = "ip" | "st" | "label" | "kind" | "loc" | "seen";
const SORT_OPTIONS: Array<{ key: SortKey; label: string }> = [
  { key: "ip", label: "เรียงตาม IP" }, { key: "label", label: "เรียงตามชื่อ" }, { key: "kind", label: "เรียงตามประเภท" },
  { key: "loc", label: "เรียงตามที่ตั้ง" }, { key: "seen", label: "เรียงตามเห็นล่าสุด" },
];
const COLUMNS: Array<{ key: SortKey | null; label: string; cls?: string }> = [
  { key: "ip", label: "IP" }, { key: "st", label: "สถานะ" }, { key: "label", label: "ชื่อเครื่อง / ใช้สำหรับ" }, { key: "kind", label: "ประเภท · รุ่น" },
  { key: null, label: "MAC", cls: "plain h-mac" }, { key: "loc", label: "ที่ตั้ง" }, { key: "seen", label: "เห็นล่าสุด" },
];

interface DevRow {
  type: "dev"; octet: number; st: IpamState; label: string; assetId: string; note: string; kind: string; model: string;
  port: number | null; mac: string; loc: string; seen: string; seenAt: number; href: string | null;
}
type Row = DevRow | { type: "gap"; octet: number; to: number } | { type: "pool"; octet: number; to: number } | { type: "sys"; octet: number };

type DialogState =
  | null
  | { t: "ip"; octet: number | null; edit: IpamResEntry | null }
  | { t: "bulk" }
  | { t: "net"; edit: boolean; siteId: number | null; prefix: string }
  | { t: "site-rename" | "site-add" };

const dhcpWord = (dhcp: boolean | null) => (dhcp === null ? "" : dhcp ? "DHCP" : "IP คงที่");
const sysName = (net: IpamSubnet, o: number) => (o === net.gateway ? "Gateway" : o === 0 ? "Network address" : "Broadcast");
const netTitle = (n: IpamSubnet) => [n.vlan ? `VLAN ${n.vlan}` : "", n.name].filter(Boolean).join(" · ");

function devRow(c: IpamCell): DevRow {
  const r = c.regs[0], x = c.res, s = c.scan;
  const own = r ? c.agents.find((a) => a.assetPk === r.assetPk) : undefined;
  const other = r ? c.agents.find((a) => a.assetPk !== r.assetPk) : c.agents[0];
  const a = own ?? other;
  const seen = a ? [a.seenLabel, dhcpWord(a.dhcp)].filter(Boolean).join(" · ") : s ? `${s.seenLabel} · สแกน` : "";
  const seenAt = a?.seenAt ?? s?.seenAt ?? 0;
  const base = { type: "dev" as const, octet: c.octet, st: c.state, seen, seenAt, port: null, model: "" };
  if (r) {
    const note = c.regs.length > 1 ? `ซ้ำกับ ${c.regs.slice(1).map((y) => y.assetId).join(", ")}` : x ? `กรอกเองว่า ${x.purpose}` : other ? `Agent เห็น ${other.hostname}` : "";
    return { ...base, label: r.label, assetId: r.assetId, note, kind: r.kind, model: r.model, port: r.port, mac: r.mac || own?.mac || s?.mac || "", loc: r.location, href: `/assets/item/${r.assetId}` };
  }
  if (x) {
    const macBad = !!(x.mac && s?.mac && normalizeIpamMac(x.mac) !== normalizeIpamMac(s.mac));
    const note = [x.note, a ? `Agent เห็น ${a.hostname}` : "", macBad ? "MAC ไม่ตรงกับที่สแกนเห็น" : ""].filter(Boolean).join(" · ");
    return { ...base, label: x.purpose, assetId: "", note, kind: "กรอกเอง", mac: x.mac || s?.mac || "", loc: x.location, href: null };
  }
  if (a) return { ...base, label: a.hostname, assetId: a.assetId, note: "", kind: "คอมพิวเตอร์", mac: a.mac, loc: a.location, href: `/agent-computers/${a.deviceId}` };
  return { ...base, label: s!.label || s!.hostname || "(ไม่มีชื่อ)", assetId: "", note: s!.ports.length ? `พอร์ตที่เปิด ${s!.ports.join(", ")}` : "", kind: s!.vendor || "ไม่ทราบผู้ผลิต", mac: s!.mac, loc: "", href: "/tools/ip-scanner" };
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
      {BAR_STATES.map((k) => (model.counts[k] ? <i key={k} className={k} style={{ width: `${(model.counts[k] / model.capacity) * 100}%` }} /> : null))}
    </span>
  );
}

function Tag({ st, children }: { st: IpamState; children: React.ReactNode }) {
  return <span className={`nxip-tag ${st}`}><i className={`nxip-sw ${st}`} />{children}</span>;
}

export function NxIpam({ data }: { data: IpamPageData }) {
  const router = useRouter();
  const [layers, setLayers] = useState({ agent: true, scan: true });
  const [netKey, setNetKey] = useState<string | null>(null);
  const [filter, setFilter] = useState<IpamState | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "ip", dir: 1 });
  const [page, setPage] = useState(1);
  const [dialog, setDialog] = useState<DialogState>(null);
  const [busy, start] = useTransition();
  const { confirm, dialog: confirmDialog } = useConfirm();

  const nets = useMemo(() => data.subnets.map((n) => ({ net: n, model: buildIpamModel(n, layers) })), [data.subnets, layers]);
  const current = nets.find((x) => x.net.key === netKey) ?? nets[0] ?? null;
  const reset = () => { setPicked(null); setPage(1); };
  const pick = (key: string) => { setNetKey(key); setFilter(null); reset(); };

  const removeNetwork = async (net: IpamSubnet) => {
    if (net.networkId === null) return;
    const ok = await confirm({
      title: `ลบวง ${net.subnet}.0/24?`, tone: "destructive", confirmLabel: "ลบวง",
      description: `${net.siteName}${net.res.length ? ` · IP ที่กรอกเอง ${net.res.length} รายการในวงนี้จะถูกลบด้วย` : ""} · อุปกรณ์ในทะเบียนไม่เปลี่ยน`,
    });
    if (!ok) return;
    start(async () => {
      const r = await deleteIpamNetwork(net.networkId!);
      if (!r.success) { toast.error(r.error ?? "ลบไม่สำเร็จ"); return; }
      toast.success("ลบวงแล้ว"); setNetKey(null); reset(); router.refresh();
    });
  };
  const removeRes = async (net: IpamSubnet, x: IpamResEntry) => {
    const ok = await confirm({ title: `ลบ ${net.subnet}.${x.octet}?`, description: `ที่กรอกไว้ว่า "${x.purpose}"`, tone: "destructive", confirmLabel: "ลบ" });
    if (!ok) return;
    start(async () => {
      const r = await deleteIpamReservation(x.id);
      if (!r.success) { toast.error(r.error ?? "ลบไม่สำเร็จ"); return; }
      toast.success(`ลบ ${net.subnet}.${x.octet} แล้ว`); router.refresh();
    });
  };

  const rail = (
    <aside className="nxip-rail" aria-labelledby="nxip-h-nets">
      <div className="nxip-railh">
        <h2 id="nxip-h-nets">วงเครือข่าย</h2>
        <DropdownMenu>
          <DropdownMenuTrigger asChild><button type="button" className="nx-chip">จัดการ ▾</button></DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => setDialog({ t: "net", edit: false, siteId: current?.net.siteId ?? null, prefix: "" })}>ตั้งวงใหม่</DropdownMenuItem>
            {current?.net.networkId != null && <DropdownMenuItem onSelect={() => setDialog({ t: "net", edit: true, siteId: null, prefix: "" })}>แก้ข้อมูลวงนี้</DropdownMenuItem>}
            {current?.net.networkId != null && <DropdownMenuItem onSelect={() => setDialog({ t: "bulk" })}>วาง IP หลายบรรทัดลงวงนี้</DropdownMenuItem>}
            {current?.net.siteId != null && <DropdownMenuItem onSelect={() => setDialog({ t: "site-rename" })}>แก้ชื่อสาขาของวงนี้</DropdownMenuItem>}
            <DropdownMenuItem onSelect={() => setDialog({ t: "site-add" })}>เพิ่มสาขา</DropdownMenuItem>
            {current?.net.networkId != null && (
              <DropdownMenuItem className="text-destructive" onSelect={() => { void removeNetwork(current.net); }}>ลบวงนี้</DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <div className="nxip-sites" role="group" aria-label="เลือกวงเครือข่าย">
        {data.sites.map((st) => {
          const list = nets.filter((x) => x.net.siteId === st.id);
          const out = data.outside[st.id]?.length ?? 0;
          return (
            <div key={st.id} className="nxip-site">
              <h3>{st.name}<span>{list.length ? `${list.length} วง` : ""}</span></h3>
              {list.length ? list.map((x) => (
                <button key={x.net.key} type="button" className="nxip-net" aria-pressed={x.net.key === current?.net.key} onClick={() => pick(x.net.key)}>
                  <span className="c">{x.net.subnet}.0/24{x.net.networkId === null && <em>ยังไม่ได้ตั้ง</em>}</span>
                  <span className="v">{netTitle(x.net) || (x.net.networkId === null ? "วงจากทะเบียน" : "ไม่มีชื่อวง")}</span>
                  <UseBar model={x.model} />
                  <span className="n">ใช้ {x.model.used} / {x.model.capacity} · {ipamPercent(x.model)}%</span>
                </button>
              )) : (
                <button type="button" className="nxip-net unset" onClick={() => setDialog({ t: "net", edit: false, siteId: st.id, prefix: "" })}>
                  <b>+ ตั้งวงของสาขานี้</b>
                  <small>{out ? `Agent เห็นเครื่องของสาขานี้ ${out} เครื่อง แต่ยังไม่มีวง` : "ยังไม่มีข้อมูล IP"}</small>
                </button>
              )}
            </div>
          );
        })}
        {nets.filter((x) => x.net.siteId === null).map((x) => (
          <div key={x.net.key} className="nxip-site">
            <h3>ไม่ระบุสาขา<span /></h3>
            <button type="button" className="nxip-net" aria-pressed={x.net.key === current?.net.key} onClick={() => pick(x.net.key)}>
              <span className="c">{x.net.subnet}.0/24</span>
              <UseBar model={x.model} />
              <span className="n">ใช้ {x.model.used} / {x.model.capacity}</span>
            </button>
          </div>
        ))}
      </div>
    </aside>
  );

  const dialogs = (
    <>
      {/* หน้าต่างอยู่นอกเมนูเสมอ — วางใต้ DropdownMenuContent แล้วเปิดไม่ขึ้น (CLAUDE.md กติกาถาวร) */}
      {dialog?.t === "ip" && current && <IpDialog nets={data.subnets} initialKey={current.net.key} octet={dialog.octet} edit={dialog.edit} onClose={() => setDialog(null)} onSaved={(key, o) => { setNetKey(key); setPicked(o); }} />}
      {dialog?.t === "bulk" && current?.net.networkId != null && <BulkDialog net={current.net} onClose={() => setDialog(null)} />}
      {dialog?.t === "net" && <NetDialog sites={data.sites} net={dialog.edit ? current?.net ?? null : null} siteId={dialog.siteId} prefix={dialog.prefix} onClose={() => setDialog(null)} onSaved={(key) => { setNetKey(key); setFilter(null); reset(); }} />}
      {dialog?.t === "site-rename" && current?.net.siteId != null && <SiteDialog key="rename" mode="rename" siteId={current.net.siteId} initialName={current.net.siteName} onClose={() => setDialog(null)} />}
      {dialog?.t === "site-add" && <SiteDialog key="add" mode="add" siteId={null} initialName="" onClose={() => setDialog(null)} />}
      {confirmDialog}
    </>
  );

  if (!current) {
    return (
      <div className="nxip">
        <div className="nxip-lay nx-enter">
          {rail}
          <div className="nx-card nxip-empty">
            <b>ยังไม่มีวงเครือข่าย</b>
            <p>กด "+ ตั้งวงของสาขานี้" ที่สาขาด้านซ้าย แล้วกรอกเองว่า IP ไหนใช้ทำอะไร หรือกรอก IP ให้อุปกรณ์ในทะเบียน</p>
            <div>
              <Link className="nx-chip" href="/assets/network">อุปกรณ์เครือข่าย</Link>
              <Link className="nx-chip" href="/assets/ap">Access Point</Link>
              <Link className="nx-chip" href="/assets/access-control">ระบบควบคุมการเข้าออก</Link>
            </div>
          </div>
        </div>
        {dialogs}
      </div>
    );
  }

  const { net, model } = current;
  const base = net.subnet;
  const configured = net.networkId !== null;
  const states = IPAM_STATE_ORDER.filter((k) => (layers.agent || k !== "agent") && (layers.scan || k !== "scan") && (k !== "pool" || net.dhcp));
  const activeFilter = filter && states.includes(filter) ? filter : null;
  const pickedCell = picked === null ? null : model.cells[picked];
  const outside = net.siteId !== null ? data.outside[net.siteId] ?? [] : [];
  const addIp = (octet: number | null) => {
    if (!configured) { setDialog({ t: "net", edit: false, siteId: net.siteId, prefix: net.subnet }); toast.info("ตั้งวงนี้ก่อน แล้วจึงกรอก IP เองได้"); return; }
    setDialog({ t: "ip", octet, edit: null });
  };
  const pickedAddable = pickedCell && (pickedCell.state === "free" || pickedCell.state === "scan" || pickedCell.state === "pool") ? pickedCell.octet : null;

  return (
    <div className="nxip">
      <div className="nxip-lay nx-enter">
        {rail}

        <div className="nxip-main nx-enter">
          {!configured && net.siteId !== null && (
            <div className="nxip-unconf">
              <p><b>วงนี้ยังไม่ได้ตั้ง</b> — ขึ้นเพราะมีอุปกรณ์ในทะเบียนกรอก IP วงนี้ไว้ ตั้งวงเพื่อระบุ Gateway ช่วง DHCP กรอก IP เอง และให้ข้อมูลจาก Agent/สแกนเข้ามาในวงนี้</p>
              <button type="button" className="nx-chip" onClick={() => setDialog({ t: "net", edit: false, siteId: net.siteId, prefix: net.subnet })}>ตั้งวงนี้</button>
            </div>
          )}

          <section className="nx-card nxip-sheet" aria-labelledby="nxip-h-cidr">
            <div className="nxip-id">
              <h2>{net.siteName}{net.name ? ` · ${net.name}` : ""}</h2>
              <div className="nxip-cidr" id="nxip-h-cidr">{base}.0<span>/24</span></div>
              <div className="nxip-use">
                <UseBar model={model} />
                <p>ใช้ไป <b>{model.used}</b> จาก {model.capacity} · <b>{ipamPercent(model)}%</b> · ว่าง <b>{model.counts.free}</b>{model.counts.pool ? <> · ช่วง DHCP <b>{model.counts.pool}</b></> : null}</p>
              </div>
            </div>
            <dl className="nxip-kv">
              {net.vlan !== null && <><dt>VLAN</dt><dd>{net.vlan}</dd></>}
              <dt>Netmask</dt><dd>255.255.255.0</dd>
              <dt>Gateway</dt><dd>{base}.{net.gateway}{!configured && <small>ค่าตั้งต้น</small>}</dd>
              <dt>Broadcast</dt><dd>{base}.255</dd>
              <dt>ช่วง DHCP</dt><dd>{net.dhcp ? <>.{net.dhcp[0]} – .{net.dhcp[1]}<small>{net.dhcp[1] - net.dhcp[0] + 1} address</small></> : <small>ยังไม่ได้ระบุ</small>}</dd>
              {net.note && <><dt>หมายเหตุ</dt><dd className="note">{net.note}</dd></>}
              <dt className="nextk">IP ว่างตัวถัดไป</dt>
              {model.firstFree === null
                ? <dd className="next full">วงนี้เต็มแล้ว</dd>
                : <dd className="next"><span>{base}.{model.firstFree}</span><button type="button" className="nx-chip" onClick={() => copyIp(`${base}.${model.firstFree}`)}>คัดลอก</button></dd>}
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
              <div className="nxip-layers">
                <button type="button" className="nx-chip nxip-tg" aria-pressed={layers.agent} onClick={() => { setLayers({ ...layers, agent: !layers.agent }); reset(); }}>Agent</button>
                <button type="button" className="nx-chip nxip-tg" aria-pressed={layers.scan} onClick={() => { setLayers({ ...layers, scan: !layers.scan }); reset(); }}>สแกน {IPAM_SCAN_FRESH_DAYS} วัน</button>
                <button type="button" className="nxip-btn" disabled={busy} onClick={() => addIp(pickedAddable)}>+ เพิ่ม IP เอง</button>
              </div>
            </div>
            <AddressSpace base={base} model={model} filter={activeFilter} picked={picked} onPick={(o) => setPicked(picked === o ? null : o)} />
            <div className="nxip-pic" role="img" aria-label={`พื้นที่ address ของวง ${base}.0/24 ใช้ไป ${model.used} จาก ${model.capacity} รายละเอียดอยู่ในตาราง address ด้านล่าง`}>
              {model.cells.map((c) => <i key={c.octet} className={`${c.state}${activeFilter && activeFilter !== c.state ? " dim" : ""}`} />)}
            </div>
            <div className="nxip-ends" aria-hidden="true"><span>.0</span><span>.255</span></div>
            <div className="nxip-sel" aria-live="polite">
              {pickedCell
                ? <Picked net={net} cell={pickedCell} onAdd={addIp} onEdit={(x) => setDialog({ t: "ip", octet: x.octet, edit: x })} onDelete={(x) => { void removeRes(net, x); }} />
                : <span className="hint">กดช่องเพื่อดูว่า address นั้นใครใช้อยู่ · กดช่องว่างเพื่อกรอกว่า IP นี้ใช้ทำอะไร</span>}
            </div>
          </section>

          <AddressTable net={net} model={model} filter={activeFilter} picked={picked} query={query} onQuery={(v) => { setQuery(v); setPage(1); }}
            sort={sort} onSort={(s) => { setSort(s); setPage(1); }} page={page} onPage={setPage} onPick={setPicked} onAdd={configured ? addIp : null} />

          {net.gaps.length > 0 && (
            <div className="nxip-gaps">
              <p><b>ยังไม่ได้กรอก IP {net.gaps.reduce((n, g) => n + g.count, 0)} เครื่อง</b> ในทะเบียนของสาขานี้</p>
              <div>{net.gaps.map((g) => <Link key={g.href} className="nx-chip" href={g.href}>{g.label} <b>{g.count}</b></Link>)}</div>
            </div>
          )}
          {outside.length > 0 && (
            <div className="nxip-out">
              <p><b>Agent เห็นเครื่องของสาขานี้นอกวงที่ตั้งไว้ {outside.length} เครื่อง</b> — มักเป็นโน้ตบุ๊กที่เอาไปใช้นอกสถานที่ ไม่นับเข้าวงใด</p>
              <ul>
                {outside.map((x) => (
                  <li key={x.deviceId}><code>{x.ip}</code><Link href={`/agent-computers/${x.deviceId}`}>{x.hostname} · {x.assetId}</Link>{x.location && <span>{x.location}</span>}<span>เห็นล่าสุด {x.seenLabel}</span></li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
      {dialogs}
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

function Picked({ net, cell, onAdd, onEdit, onDelete }: {
  net: IpamSubnet; cell: IpamCell; onAdd: (octet: number) => void; onEdit: (x: IpamResEntry) => void; onDelete: (x: IpamResEntry) => void;
}) {
  const ip = `${net.subnet}.${cell.octet}`;
  const a = cell.agents[0], s = cell.scan, x = cell.res, r = cell.regs[0];
  const seenTxt = a ? `Agent เห็น ${a.hostname} เมื่อ ${a.seenLabel}` : s ? `สแกนเห็น ${s.label || s.hostname || "(ไม่มีชื่อ)"}${s.vendor ? ` · ${s.vendor}` : ""} · MAC ${s.mac} · ${s.seenLabel}` : "";
  let who: React.ReactNode, act: React.ReactNode = null;
  const addBtn = <button type="button" className="nx-chip" onClick={() => onAdd(cell.octet)}>กรอกว่าใช้ทำอะไร</button>;
  if (cell.state === "free" || cell.state === "pool") {
    who = cell.state === "free"
      ? <><b>ยังไม่มีเครื่องใช้</b><span>ไม่อยู่ในทะเบียน ไม่มีที่กรอกไว้ และการสแกน {IPAM_SCAN_FRESH_DAYS} วันไม่เห็นเครื่อง</span></>
      : <><b>อยู่ในช่วง DHCP</b><span>เครื่องได้ IP นี้อัตโนมัติ ไม่ควรตั้งเป็น IP คงที่</span></>;
    act = <>{addBtn}<button type="button" className="nx-chip" onClick={() => copyIp(ip)}>คัดลอก</button></>;
  } else if (cell.state === "sys") {
    who = <><b>{sysName(net, cell.octet)}</b><span>{cell.octet === net.gateway ? "ตั้งได้ที่ข้อมูลของวง (จัดการ › แก้ข้อมูลวงนี้)" : "แจกให้เครื่องไม่ได้"}</span></>;
  } else if (cell.state === "res" && x) {
    who = <><b>{x.purpose}</b><span>{[x.location, x.mac ? `MAC ${x.mac}` : "", x.note, `กรอกเอง${x.createdBy ? `โดย ${x.createdBy.split("@")[0]}` : ""} ${x.createdLabel}`, seenTxt || `การสแกน ${IPAM_SCAN_FRESH_DAYS} วันยังไม่เห็นเครื่องที่ IP นี้`].filter(Boolean).join(" · ")}</span></>;
    act = <><button type="button" className="nx-chip" onClick={() => onEdit(x)}>แก้ไข</button><button type="button" className="nx-chip" onClick={() => onDelete(x)}>ลบ</button></>;
  } else if (cell.state === "scan" && s) {
    who = <><b>{s.label || s.hostname || "(ไม่มีชื่อ)"}</b><span>{[s.vendor || "ไม่ทราบผู้ผลิต", `MAC ${s.mac}`, s.ports.length ? `พอร์ต ${s.ports.join(", ")}` : "", `เห็นล่าสุด ${s.seenLabel}`].filter(Boolean).join(" · ")} — มีเครื่องอยู่จริง แต่ยังไม่มีใครบอกว่าเป็นอะไร</span></>;
    act = <>{addBtn}<Link className="nx-chip" href="/tools/ip-scanner">เปิดหน้าสแกน IP</Link></>;
  } else if (cell.state === "check") {
    const other = r ? cell.agents.find((g) => g.assetPk !== r.assetPk) : a;
    const why = cell.regs.length > 1 ? `ทะเบียนให้ IP นี้มากกว่าหนึ่งเครื่อง: ${cell.regs.map((y) => `${y.label} (${y.assetId})`).join(" และ ")}`
      : r && x ? `ทะเบียนให้ ${r.label} (${r.assetId}) แต่กรอกเองไว้ว่า "${x.purpose}" — ลบรายการที่กรอกเองถ้าเป็นเครื่องเดียวกัน`
        : r && other ? `ทะเบียน: ${r.label} (${r.assetId}) แต่ Agent เห็น ${other.hostname}${other.mac ? ` (${other.mac})` : ""} เมื่อ ${other.seenLabel} — ตรวจว่า IP ในทะเบียนถูกหรือไม่`
          : x && a ? `กรอกเองไว้ว่า "${x.purpose}" แต่ Agent เห็น ${a.hostname} (${a.assetId}) — ถ้าเป็นเครื่องเดียวกัน กรอก IP ในทะเบียนของเครื่องแทน`
            : x && s ? `กรอกเองไว้ว่า "${x.purpose}" MAC ${x.mac} แต่สแกนเห็น MAC ${s.mac}` : "";
    who = <><b>ต้องตรวจ</b><span>{why}</span></>;
    act = x ? <><button type="button" className="nx-chip" onClick={() => onEdit(x)}>แก้รายการที่กรอก</button>{r && <Link className="nx-chip" href={`/assets/item/${r.assetId}`}>เปิดหน้าอุปกรณ์</Link>}</> : r ? <Link className="nx-chip" href={`/assets/item/${r.assetId}`}>เปิดหน้าอุปกรณ์</Link> : null;
  } else {
    const row = devRow(cell);
    const bits = [row.assetId, row.kind, row.model, row.loc, row.port ? `พอร์ต ${row.port}` : "", row.mac ? `MAC ${row.mac}` : "",
      cell.state === "agent" && a ? (a.dhcp === false ? "ตั้ง IP คงที่ในเครื่อง ยังไม่ได้กรอกในทะเบียน" : a.dhcp ? "ได้ IP จาก DHCP" : "") : "",
      row.seen ? `เห็นล่าสุด ${row.seen}` : ""].filter(Boolean);
    who = <><b>{row.label}</b><span>{bits.join(" · ")}</span></>;
    act = row.href ? <Link className="nx-chip" href={row.href}>{cell.state === "agent" ? "เปิดหน้าเครื่อง" : "เปิดหน้าอุปกรณ์"}</Link> : null;
  }
  return <><span className="ip">{ip}</span><Tag st={cell.state}>{LABEL[cell.state]}</Tag><span className="who">{who}</span>{act}</>;
}

/** ตาราง address: เรียงตาม IP และไม่ได้ค้นหา = ทั้งวง (ช่วงว่าง/ช่วง DHCP ยุบเป็นแถวเดียว) · เรียงคอลัมน์อื่นหรือค้นหา = เฉพาะ address ที่ใช้แล้ว */
function AddressTable({ net, model, filter, picked, query, onQuery, sort, onSort, page, onPage, onPick, onAdd }: {
  net: IpamSubnet; model: IpamModel; filter: IpamState | null; picked: number | null; query: string; onQuery: (v: string) => void;
  sort: { key: SortKey; dir: 1 | -1 }; onSort: (s: { key: SortKey; dir: 1 | -1 }) => void; page: number; onPage: (p: number) => void;
  onPick: (octet: number) => void; onAdd: ((octet: number) => void) | null;
}) {
  const router = useRouter();
  const base = net.subnet;
  const q = query.trim().toLowerCase();
  const whole = sort.key === "ip" && !q;

  const rows = useMemo(() => {
    let list: Row[] = [];
    for (const c of model.cells) {
      if (c.state === "sys") { if (whole && (!filter || filter === "sys")) list.push({ type: "sys", octet: c.octet }); }
      else if (c.state === "free" || c.state === "pool") {
        const prev = model.cells[c.octet - 1];
        if (whole && (!filter || filter === c.state) && (!prev || prev.state !== c.state)) {
          let to = c.octet;
          while (to < 255 && model.cells[to + 1].state === c.state) to++;
          list.push(c.state === "free" ? { type: "gap", octet: c.octet, to } : { type: "pool", octet: c.octet, to });
        }
      } else if (!filter || filter === c.state) list.push(devRow(c));
    }
    if (q) list = list.filter((r) => r.type === "dev" && [`${base}.${r.octet}`, r.label, r.assetId, r.note, r.kind, r.model, r.mac, r.loc, SHORT[r.st]].join(" ").toLowerCase().includes(q));
    const val = (r: Row): string | number => {
      if (r.type !== "dev") return "";
      if (sort.key === "seen") return r.seenAt;
      if (sort.key === "st") return IPAM_STATE_ORDER.indexOf(r.st);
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
  const summary = whole && !filter ? `${base}.0 – .255 · ใช้ ${model.used} · ช่วงว่าง ${model.ranges.length} ช่วง` : `${rows.length} รายการ`;

  return (
    <section className="nxip-box" aria-labelledby="nxip-h-list">
      <div className="nxip-bh">
        <h2 id="nxip-h-list">ตาราง address <span>{summary}</span></h2>
        <div className="nxip-tools">
          <input className="nxip-in" type="search" value={query} onChange={(e) => onQuery(e.target.value)} placeholder="ค้นหา IP ชื่อ ใช้สำหรับ MAC ที่ตั้ง" aria-label="ค้นหาในวงนี้" />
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
              if (r.type === "gap" || r.type === "pool") {
                const n = r.to - r.octet + 1, ip = `${base}.${r.octet}`;
                return (
                  <tr key={`g${r.octet}`} className="gap">
                    <td className="c-ip">{ip}{n > 1 ? ` – .${r.to}` : ""}</td>
                    <td className="c-st"><Tag st={r.type === "gap" ? "free" : "pool"}>{r.type === "gap" ? "ว่าง" : "DHCP"} {n} IP</Tag></td>
                    <td className="c-dev">
                      {r.type === "pool" ? <span className="nxip-pooltxt">เครื่องได้ IP อัตโนมัติจากช่วงนี้</span>
                        : onAdd ? <button type="button" className="nx-chip" onClick={() => onAdd(r.octet)}>+ กรอก {ip}</button>
                          : <button type="button" className="nx-chip" onClick={() => copyIp(ip)}>คัดลอก {ip}</button>}
                    </td>
                    <td className="c-fill" colSpan={4} />
                  </tr>
                );
              }
              if (r.type === "sys") {
                return (
                  <tr key={`s${r.octet}`} className="sys">
                    <td className="c-ip">{base}.{r.octet}</td>
                    <td className="c-st"><Tag st="sys">สงวน</Tag></td>
                    <td className="c-fill" colSpan={5}>{sysName(net, r.octet)}</td>
                    <td className="c-meta">{sysName(net, r.octet)}</td>
                  </tr>
                );
              }
              const kind = [r.kind, r.model].filter(Boolean).join(" · ");
              const go = () => { if (r.href) router.push(r.href); else onPick(r.octet); };
              return (
                <tr key={`d${r.octet}`} className={`dev${picked === r.octet ? " hl" : ""}`} onClick={go}>
                  <td className="c-ip">{base}.{r.octet}{r.port ? <small>:{r.port}</small> : null}</td>
                  <td className="c-st"><Tag st={r.st}>{SHORT[r.st]}</Tag></td>
                  <td className="c-dev">
                    {r.href
                      ? <Link href={r.href} onClick={(e) => e.stopPropagation()}><span>{r.label}</span><small>{[r.assetId, r.note].filter(Boolean).join(" · ")}</small></Link>
                      : <button type="button" className="nxip-devbtn" onClick={(e) => { e.stopPropagation(); onPick(r.octet); }}><span>{r.label}</span><small>{r.note}</small></button>}
                  </td>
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

/** เพิ่ม/แก้ IP ที่กรอกเอง — บอกทันทีว่า IP นั้นตอนนี้เป็นอะไร (ว่าง/สแกนเห็น/มีเจ้าของแล้ว) */
function IpDialog({ nets, initialKey, octet, edit, onClose, onSaved }: {
  nets: IpamSubnet[]; initialKey: string; octet: number | null; edit: IpamResEntry | null; onClose: () => void; onSaved: (key: string, octet: number) => void;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const choices = nets.filter((n) => n.networkId !== null);
  const [key, setKey] = useState(choices.some((n) => n.key === initialKey) ? initialKey : choices[0]?.key ?? "");
  const net = choices.find((n) => n.key === key) ?? null;
  const scanMac = octet !== null ? net?.scan.find((s) => s.octet === octet)?.mac ?? "" : "";
  const init = { octet: octet === null ? "" : String(octet), purpose: edit?.purpose ?? "", mac: edit?.mac ?? scanMac, location: edit?.location ?? "", note: edit?.note ?? "" };
  const [v, setV] = useState(init);
  const [errors, setErrors] = useState<IpamReservationErrors & { form?: string }>({});
  const { confirm, dialog: confirmDialog } = useConfirm();
  const dirty = (Object.keys(init) as Array<keyof typeof init>).some((k) => v[k] !== init[k]);
  const guardClose = useUnsavedChangesGuard(dirty, confirm);
  const close = () => { if (!pending) void guardClose(false, onClose); };
  const set = (k: keyof typeof init) => (e: { target: { value: string } }) => { setV({ ...v, [k]: e.target.value }); if (k in errors || errors.form) setErrors({ ...errors, [k]: undefined, form: undefined }); };

  const live = useMemo(() => {
    if (!net) return "";
    const n = Number(v.octet.trim());
    if (!/^\d{1,3}$/.test(v.octet.trim()) || n < 1 || n > 254) return "ใส่เลขท้าย 1–254";
    const c = buildIpamModel(net, { agent: true, scan: true }).cells[n];
    const ip = `${net.subnet}.${n}`;
    if (edit && edit.octet === n) return `${ip} — รายการเดิม`;
    if (c.res) return `${ip} กรอกไว้แล้วว่า "${c.res.purpose}" — แก้รายการนั้นแทน`;
    if (c.regs.length) return `${ip} ทะเบียนให้ ${c.regs[0].label} (${c.regs[0].assetId}) อยู่แล้ว — บันทึกแล้วจะขึ้น "ต้องตรวจ"`;
    if (c.agents.length) return `${ip} Agent เห็น ${c.agents[0].hostname} — ถ้าเป็นเครื่องเดียวกัน กรอก IP ในทะเบียนแทน`;
    if (c.scan) return `${ip} สแกนเห็น ${c.scan.label || c.scan.hostname || "(ไม่มีชื่อ)"} · ${c.scan.mac} — กรอกเพื่อบอกว่าเครื่องนี้คืออะไร`;
    if (c.state === "sys") return `${ip} เป็น Gateway ของวง`;
    if (c.state === "pool") return `${ip} อยู่ในช่วง DHCP — บันทึกได้ แต่เครื่องอื่นอาจได้ IP นี้อัตโนมัติ`;
    return `${ip} ว่าง`;
  }, [net, v.octet, edit]);

  const submit = (e: { preventDefault(): void }) => {
    e.preventDefault();
    if (!net || net.networkId === null) { setErrors({ form: "เลือกวง" }); return; }
    const r = validateIpamReservation(v);
    if (!r.ok) { setErrors(r.errors); return; }
    setErrors({});
    start(async () => {
      const res = await saveIpamReservation(net.networkId!, edit?.id ?? null, v);
      if (!res.success) { setErrors({ ...(res.errors ?? {}), form: res.error }); return; }
      toast.success(`บันทึก ${net.subnet}.${r.value.octet} แล้ว`);
      onSaved(net.key, r.value.octet);
      onClose();
      router.refresh();
    });
  };

  return (
    <>
      <Dialog open onOpenChange={(o) => { if (!o) close(); }}>
        <DialogContent className={NX_DIALOG}>
          <form onSubmit={submit} className="grid gap-4" noValidate>
            <DialogHeader><DialogTitle>{edit ? "แก้รายการที่กรอกเอง" : "เพิ่ม IP เอง"}</DialogTitle></DialogHeader>
            <Field label="วง" required error={errors.form && !net ? errors.form : undefined}>
              <Select value={key} onChange={(e) => setKey(e.target.value)} disabled={!!edit}>
                {choices.map((n) => <option key={n.key} value={n.key}>{`${n.siteName} · ${n.subnet}.0/24${netTitle(n) ? ` ${netTitle(n)}` : ""}`}</option>)}
              </Select>
            </Field>
            <Field label={`IP (${net?.subnet ?? ""}.x)`} required error={errors.octet} hint={errors.octet ? undefined : live}>
              <Input value={v.octet} onChange={set("octet")} inputMode="numeric" maxLength={3} placeholder="เลขท้าย เช่น 20" autoFocus={octet === null} />
            </Field>
            <Field label="ใช้สำหรับ" required error={errors.purpose}>
              <Input value={v.purpose} onChange={set("purpose")} maxLength={200} placeholder="เช่น เราเตอร์ ISP · เครื่องพิมพ์หน้าเคาน์เตอร์ · กันไว้ให้ NAS ตัวใหม่" autoFocus={octet !== null} />
            </Field>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="MAC (ถ้ารู้)" error={errors.mac}><Input value={v.mac} onChange={set("mac")} placeholder="AA:BB:CC:DD:EE:FF" /></Field>
              <Field label="ที่ตั้ง (ถ้ามี)"><Input value={v.location} onChange={set("location")} maxLength={150} placeholder="เช่น ห้องตรวจ 2" /></Field>
            </div>
            <Field label="หมายเหตุ"><Input value={v.note} onChange={set("note")} maxLength={255} /></Field>
            <p className="text-[13px] leading-relaxed text-muted-foreground">ใส่ MAC แล้วระบบเทียบกับผลสแกนให้ — ถ้าเครื่องที่ IP นี้ไม่ตรงกับ MAC จะขึ้น "ต้องตรวจ"</p>
            {errors.form && net && <p className="text-[13px] text-destructive" role="alert">{errors.form}</p>}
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

/** วาง IP หลายบรรทัด — ดูผลตรวจทีละบรรทัดก่อนบันทึก · บรรทัดที่ผิดหรือเลขที่กรอกไว้แล้วถูกข้าม */
function BulkDialog({ net, onClose }: { net: IpamSubnet; onClose: () => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const { confirm, dialog: confirmDialog } = useConfirm();
  const guardClose = useUnsavedChangesGuard(text.trim() !== "", confirm);
  const close = () => { if (!pending) void guardClose(false, onClose); };
  const taken = new Map(net.res.map((r) => [r.octet, r.purpose]));
  const regs = new Map(net.reg.map((r) => [r.octet, r.label]));
  const lines = parseIpamBulk(text, net.subnet).map((l) => ({
    ...l,
    error: l.error || (l.octet !== null && taken.has(l.octet) ? `กรอกไว้แล้วว่า "${taken.get(l.octet)}"` : ""),
    warn: l.octet !== null && regs.has(l.octet) ? `ทะเบียนให้ ${regs.get(l.octet)} → ต้องตรวจ` : "",
  }));
  const ok = lines.filter((l) => !l.error);

  const submit = (e: { preventDefault(): void }) => {
    e.preventDefault();
    if (!ok.length) { setError(lines.length ? "ไม่มีบรรทัดที่บันทึกได้" : "วางรายการ IP ก่อน"); return; }
    setError("");
    start(async () => {
      const r = await bulkAddIpamReservations(net.networkId!, text);
      if (!r.success) { setError(r.error); return; }
      toast.success(`บันทึก ${r.added} รายการแล้ว${r.skipped.length ? ` · ข้าม ${r.skipped.length} บรรทัด` : ""}`);
      onClose();
      router.refresh();
    });
  };

  return (
    <>
      <Dialog open onOpenChange={(o) => { if (!o) close(); }}>
        <DialogContent className={NX_DIALOG}>
          <form onSubmit={submit} className="grid gap-4" noValidate>
            <DialogHeader><DialogTitle>วาง IP หลายบรรทัด · {net.subnet}.0/24</DialogTitle></DialogHeader>
            <Field label="บรรทัดละ 1 IP: IP เว้นวรรค ใช้สำหรับ (ต่อท้ายด้วย MAC ได้)" error={error} hint={`เช่น ${net.subnet}.20 เครื่องพิมพ์หน้าเคาน์เตอร์ หรือใส่แค่เลขท้าย 20 ก็ได้`}>
              <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={7} spellCheck={false} className="font-mono" autoFocus />
            </Field>
            {lines.length > 0 && (
              <ul className="grid max-h-52 gap-1 overflow-y-auto text-[13.5px]" aria-label="ผลตรวจทีละบรรทัด">
                {lines.map((l, i) => (
                  <li key={i} className="grid grid-cols-[minmax(0,9.5em)_minmax(0,1fr)_auto] gap-2 rounded-lg bg-muted/40 px-2.5 py-1.5">
                    <code className="font-mono">{l.ip || "—"}</code>
                    <span className="min-w-0 break-words">{l.purpose || l.line}{l.mac ? ` · ${l.mac}` : ""}</span>
                    <span className={l.error || l.warn ? "text-destructive" : "text-muted-foreground"}>{l.error || l.warn || "พร้อม"}</span>
                  </li>
                ))}
              </ul>
            )}
            {lines.length > 0 && <p className="text-[13px] text-muted-foreground">บันทึกได้ {ok.length} จาก {lines.length} บรรทัด · บรรทัดที่ผิดจะไม่ถูกบันทึก</p>}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={close}>ยกเลิก</Button>
              <Button type="submit" variant="primary" disabled={pending}>{pending ? "กำลังบันทึก…" : ok.length ? `บันทึก ${ok.length} รายการ` : "บันทึก"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </>
  );
}

/** ตั้งวง / แก้ข้อมูลวง — net = วงที่แก้ (null = ตั้งใหม่ โดยเติมสาขา/วงให้จาก siteId/prefix) */
function NetDialog({ sites, net, siteId, prefix, onClose, onSaved }: { sites: IpamSiteRef[]; net: IpamSubnet | null; siteId: number | null; prefix: string; onClose: () => void; onSaved: (key: string) => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const init = {
    siteId: String(net?.siteId ?? siteId ?? sites[0]?.id ?? ""), prefix: net?.subnet ?? prefix, name: net?.name ?? "", vlan: net?.vlan != null ? String(net.vlan) : "",
    gateway: String(net?.gateway ?? 1), dhcpFrom: net?.dhcp ? String(net.dhcp[0]) : "", dhcpTo: net?.dhcp ? String(net.dhcp[1]) : "", note: net?.note ?? "",
  };
  const [v, setV] = useState(init);
  const [errors, setErrors] = useState<IpamNetworkErrors & { form?: string }>({});
  const { confirm, dialog: confirmDialog } = useConfirm();
  const dirty = (Object.keys(init) as Array<keyof typeof init>).some((k) => v[k] !== init[k]);
  const guardClose = useUnsavedChangesGuard(dirty, confirm);
  const close = () => { if (!pending) void guardClose(false, onClose); };
  const set = (k: keyof typeof init) => (e: { target: { value: string } }) => {
    setV({ ...v, [k]: e.target.value });
    const ek = k === "dhcpFrom" || k === "dhcpTo" ? "dhcp" : k;
    if (ek in errors || errors.form) setErrors({ ...errors, [ek]: undefined, form: undefined });
  };
  const editing = net?.networkId != null;

  const submit = (e: { preventDefault(): void }) => {
    e.preventDefault();
    const input = { ...v, siteId: Number(v.siteId) };
    const r = validateIpamNetwork(input);
    if (!r.ok) { setErrors(r.errors); return; }
    setErrors({});
    start(async () => {
      const res = await saveIpamNetwork(editing ? net!.networkId : null, input);
      if (!res.success) { setErrors({ ...(res.errors ?? {}), form: res.error }); return; }
      toast.success(editing ? "บันทึกข้อมูลวงแล้ว" : `ตั้งวง ${r.value.prefix}.0/24 แล้ว`);
      onSaved(`${r.value.siteId}|${r.value.prefix}`);
      onClose();
      router.refresh();
    });
  };

  return (
    <>
      <Dialog open onOpenChange={(o) => { if (!o) close(); }}>
        <DialogContent className={NX_DIALOG}>
          <form onSubmit={submit} className="grid gap-4" noValidate>
            <DialogHeader><DialogTitle>{editing ? "แก้ข้อมูลวง" : "ตั้งวง"}</DialogTitle></DialogHeader>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="สาขา" required error={errors.siteId}>
                <Select value={v.siteId} onChange={set("siteId")} disabled={editing}>
                  {sites.map((s) => <option key={s.id} value={String(s.id)}>{s.name}</option>)}
                </Select>
              </Field>
              <Field label="วง (/24)" required error={errors.prefix} hint="3 ชุดแรก เช่น 192.168.5">
                <Input value={v.prefix} onChange={set("prefix")} inputMode="decimal" placeholder="192.168.5" autoFocus={!v.prefix} />
              </Field>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="ชื่อวง"><Input value={v.name} onChange={set("name")} maxLength={100} placeholder="เช่น พนักงาน · กล้อง · IP Phone" autoFocus={!!v.prefix} /></Field>
              <Field label="VLAN (ถ้ามี)" error={errors.vlan}><Input value={v.vlan} onChange={set("vlan")} inputMode="numeric" placeholder="เช่น 20" /></Field>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Gateway (เลขท้าย)" error={errors.gateway}><Input value={v.gateway} onChange={set("gateway")} inputMode="numeric" placeholder="1" /></Field>
              <Field label="ช่วง DHCP (เลขท้าย ถ้ามี)" error={errors.dhcp}>
                <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
                  <Input value={v.dhcpFrom} onChange={set("dhcpFrom")} inputMode="numeric" placeholder="100" aria-label="ช่วง DHCP เริ่ม" />
                  <span aria-hidden="true">–</span>
                  <Input value={v.dhcpTo} onChange={set("dhcpTo")} inputMode="numeric" placeholder="200" aria-label="ช่วง DHCP จบ" />
                </div>
              </Field>
            </div>
            <Field label="หมายเหตุ"><Input value={v.note} onChange={set("note")} maxLength={255} placeholder="เช่น ใช้เราเตอร์ของ ISP" /></Field>
            <p className="text-[13px] leading-relaxed text-muted-foreground">ช่วง DHCP ไม่นับเป็น "ว่าง" — IP ว่างตัวถัดไปจะข้ามช่วงนี้ · ข้อมูลจาก Agent และการสแกนเข้าได้เฉพาะวงที่ตั้งไว้</p>
            {errors.form && <p className="text-[13px] text-destructive" role="alert">{errors.form}</p>}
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

