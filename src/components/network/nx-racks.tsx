"use client";

import { Select } from "@/components/ui/select";
import { useEffect, useMemo, useState } from "react";
import Link from "@/components/ui/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useConfirm } from "@/components/ui/use-confirm";
import { CreateRackDialog } from "./create-rack-dialog";
import { EditRackDialog } from "./edit-rack-dialog";
import { preloadRackScene } from "./rack-3d";
import { ModeTag, Pager, PortTag, SortTh, rowKeys, type SortState } from "./nx-rack-parts";
import { deleteRack } from "@/lib/actions/racks";
import {
  compareText, countPorts, deviceFace, isRecordedPort, portMatches, rackLed, usedU,
  type PortStatus, type RackPort, type RackView,
} from "@/lib/racks/rack-view.pure";
import "@/styles/nx-theme.css";
import "./nx-racks.css";

/**
 * รายการตู้ Rack แบบ B "ห้องเซิร์ฟเวอร์" (docs/mockups/racks-nx-minimal-b.html) — ทางเดินหน้าตู้ + "ตามสาย" ค้นพอร์ตที่บันทึกไว้ข้ามทุกตู้
 * ตรรกะ (ไฟสถานะ จำนวนพอร์ต พอร์ตที่นับว่าบันทึกแล้ว) อยู่ที่ src/lib/racks/rack-view.pure.ts เท่านั้น
 */

type SiteOption = { id: number; name: string };
type TraceKey = "rack" | "n" | "jack" | "room" | "dev" | "vlan" | "st";
interface TraceRow { port: RackPort; rackId: number; rackName: string; assetPk: number; switchLabel: string }

const PAGE_SIZE = 25;
const where = (r: RackView) => r.siteName + (r.location ? ` · ${r.location}` : "");
const traceValue = (row: TraceRow, k: TraceKey): string | number | null =>
  k === "rack" ? row.rackName : k === "n" ? row.port.portNumber : k === "jack" ? row.port.wallJack : k === "room" ? row.port.roomLabel
  : k === "dev" ? row.port.connectedAssetLabel : k === "vlan" ? row.port.vlanIds : row.port.status;

export function NxRacks({ racks, sites }: { racks: RackView[]; sites: SiteOption[] }) {
  const router = useRouter();
  // โหลดฉาก 3 มิติของหน้าในตู้ไว้ก่อนตั้งแต่อยู่หน้ารายการ (หลังหน้านี้ขึ้นแล้ว) — กดเปิดตู้แล้วไม่ต้องรอดาวน์โหลด three
  useEffect(() => { const t = setTimeout(preloadRackScene, 1200); return () => clearTimeout(t); }, []);
  const [site, setSite] = useState("");
  const [filter, setFilter] = useState<PortStatus | null>(null);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortState<TraceKey>>({ key: "rack", dir: 1 });
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<RackView | null>(null);
  const { confirm, dialog: confirmDialog } = useConfirm();

  const shown = useMemo(() => (site ? racks.filter((r) => String(r.siteId) === site) : racks), [racks, site]);
  const rackSites = useMemo(() => sites.filter((s) => racks.some((r) => r.siteId === s.id)), [sites, racks]);
  const trace = useMemo<TraceRow[]>(
    () => shown.flatMap((r) => r.devices.flatMap((d) => d.ports.filter(isRecordedPort).map((port) => ({ port, rackId: r.id, rackName: r.name, assetPk: d.assetPk, switchLabel: `${d.assetId} · ${d.name}` })))),
    [shown],
  );
  const counts = countPorts(trace.map((t) => t.port));
  const rows = useMemo(() => {
    const list = trace.filter((t) => (!filter || t.port.status === filter) && portMatches(t.port, query, [t.rackName, t.switchLabel]));
    return list.sort((a, b) => (compareText(traceValue(a, sort.key), traceValue(b, sort.key)) || compareText(a.rackName, b.rackName) || compareText(a.switchLabel, b.switchLabel) || a.port.portNumber - b.port.portNumber) * sort.dir);
  }, [trace, filter, query, sort]);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE)), at = Math.min(page, pages), from = (at - 1) * PAGE_SIZE;
  const part = rows.slice(from, from + PAGE_SIZE);

  // ถามยืนยันให้เสร็จก่อน แล้วค่อยเรียก action — ห้าม await confirm() ใน startTransition (ดู use-confirm.tsx)
  async function remove(r: RackView) {
    const ok = await confirm({
      title: `ลบตู้ ${r.name}?`,
      description: (
        <>
          <p>{where(r)} · {r.totalU}U</p>
          {r.devices.length > 0 && <p className="mt-2 font-medium text-destructive">มีอุปกรณ์วางอยู่ {r.devices.length} ชิ้น — จะถูกถอดออกจากตู้ (ตัวอุปกรณ์และผังพอร์ตยังอยู่ในระบบ)</p>}
        </>
      ),
      confirmLabel: "ลบตู้", tone: "destructive",
    });
    if (!ok) return;
    const res = await deleteRack(r.id);
    if (!res.success) { toast.error(res.error ?? "ลบไม่สำเร็จ"); return; }
    toast.success(`ลบตู้ ${r.name} แล้ว`);
    router.refresh();
  }

  const dialogs = (
    <>
      <CreateRackDialog sites={sites} defaultSiteId={site ? Number(site) : undefined} hideTrigger open={creating} onOpenChange={setCreating} />
      {editing && (
        <EditRackDialog key={editing.id} rackId={editing.id} sites={sites} hideTrigger open onOpenChange={(v) => { if (!v) setEditing(null); }}
          initial={{ name: editing.name, siteId: editing.siteId, totalU: editing.totalU, location: editing.location, notes: editing.notes }} />
      )}
      {confirmDialog}
    </>
  );

  if (racks.length === 0) {
    return (
      <div className="nxrk nx-enter">
        <div className="nxrk-box nxrk-empty">
          <b>ยังไม่มีตู้ Rack</b>
          <p>เพิ่มตู้ Rack แล้ววางอุปกรณ์ (สวิตช์ / เซิร์ฟเวอร์) ลงตามตำแหน่ง U จริง จากนั้นบันทึกว่าพอร์ตไหนต่อไปห้องไหน</p>
          <button type="button" className="nxrk-btn" onClick={() => setCreating(true)}>+ เพิ่มตู้ Rack</button>
        </div>
        {dialogs}
      </div>
    );
  }

  return (
    <div className="nxrk">
      <div className="nxrk-pg nx-enter">
        <div className="nxrk-head">
          <h2>ตู้ Rack <span>{shown.length} ตู้ · {shown.reduce((n, r) => n + r.devices.length, 0)} อุปกรณ์</span></h2>
          <div className="nxrk-tools">
            <Select className="nxrk-in" value={site} onChange={(e) => { setSite(e.target.value); setPage(1); }} aria-label="กรองตามสาขา">
              <option value="">ทุกสาขา</option>
              {rackSites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
            <button type="button" className="nxrk-btn" onClick={() => setCreating(true)}>+ เพิ่มตู้ Rack</button>
          </div>
        </div>

        <div className="nxrk-room">
          <div className="nxrk-tray" aria-hidden="true" />
          <div className="nxrk-aisle">
            {shown.map((r) => <Bay key={r.id} rack={r} onEdit={() => setEditing(r)} onDelete={() => void remove(r)} />)}
          </div>
          <div className="nxrk-floor" aria-hidden="true" />
        </div>

        <div className="nxrk-head">
          <h2>ตามสาย <span>พอร์ตที่บันทึกไว้ทุกตู้ — กดแถวเพื่อเปิดพอร์ตนั้นในตู้</span></h2>
        </div>
        <div className="nxrk-strip" role="group" aria-label="กรองพอร์ตตามสถานะ">
          <button type="button" aria-pressed={filter === null} onClick={() => { setFilter(null); setPage(1); }}>
            <span className="l">บันทึกไว้ทั้งหมด</span><span className="v">{trace.length}</span>
          </button>
          <button type="button" aria-pressed={filter === "in_use"} onClick={() => { setFilter("in_use"); setPage(1); }}>
            <span className="l"><i className="nxrk-sw use" />ใช้งานอยู่</span><span className="v">{counts.in_use}</span>
          </button>
          <button type="button" aria-pressed={filter === "faulty"} onClick={() => { setFilter("faulty"); setPage(1); }}>
            <span className="l"><i className="nxrk-sw bad" />เสีย/มีปัญหา</span><span className={`v ${counts.faulty ? "bad" : ""}`}>{counts.faulty}</span>
          </button>
        </div>

        <section className="nxrk-box" aria-label="พอร์ตที่บันทึกไว้">
          <div className="nxrk-head nxrk-bh">
            <h2>พอร์ต <span>{rows.length} พอร์ต</span></h2>
            <div className="nxrk-tools wide">
              <input className="nxrk-in nxrk-search" type="search" value={query} onChange={(e) => { setQuery(e.target.value); setPage(1); }}
                placeholder="ค้น Wall Jack, ห้อง, เครื่องปลายทาง, ป้ายพอร์ต" aria-label="ค้นหาพอร์ต" />
            </div>
          </div>
          <div className="nxrk-scroll">
            <table className="nxrk-tbl">
              <thead>
                <tr>
                  <SortTh k="rack" label="ตู้ / สวิตช์" sort={sort} onSort={setSort} />
                  <SortTh k="n" label="พอร์ต" sort={sort} onSort={setSort} />
                  <SortTh k="jack" label="Wall Jack" sort={sort} onSort={setSort} />
                  <SortTh k="room" label="ห้อง / สถานที่" sort={sort} onSort={setSort} />
                  <SortTh k="dev" label="เครื่องปลายทาง" sort={sort} onSort={setSort} />
                  <SortTh k="vlan" label="โหมด / VLAN" sort={sort} onSort={setSort} />
                  <SortTh k="st" label="สถานะ" sort={sort} onSort={setSort} />
                </tr>
              </thead>
              <tbody>
                {part.map((t) => {
                  const p = t.port;
                  return (
                    <tr key={`${t.assetPk}-${p.portNumber}`} className="row" aria-label={`เปิดพอร์ต ${p.portNumber} ของ ${t.switchLabel} ในตู้ ${t.rackName}`}
                      {...rowKeys(() => router.push(`/network/racks/${t.rackId}?device=${t.assetPk}&port=${p.portNumber}`))}>
                      <td className="c-main c-hide">{t.rackName}<small>{t.switchLabel}</small></td>
                      <td className="c-n">พอร์ต {p.portNumber}{p.label ? <span className="nxrk-plabel">{p.label}</span> : null}</td>
                      <td className="c-main">{p.wallJack || "—"}</td>
                      <td className="c-hide">{p.roomLabel || "—"}</td>
                      <td className="c-hide">{p.connectedAssetLabel || "—"}</td>
                      <td className="c-md c-hide"><ModeTag port={p} /></td>
                      <td className="c-st"><PortTag status={p.status} /></td>
                      <td className="c-meta">{[p.roomLabel, p.connectedAssetLabel, t.rackName].filter(Boolean).join(" · ")}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {rows.length === 0 && (
            <div className="nxrk-none">
              {query || filter ? "ไม่พบพอร์ตที่ตรงกับตัวกรอง" : "ยังไม่มีพอร์ตที่บันทึกไว้ — เปิดตู้แล้วกดพอร์ตบนหน้าเครื่องเพื่อบันทึกว่าสายไปไหน"}
            </div>
          )}
          <Pager page={at} pages={pages} from={from} count={part.length} total={rows.length} unit="พอร์ต" onPage={setPage} />
        </section>
      </div>
      {dialogs}
    </div>
  );
}

/** ตู้ 1 ใบในทางเดิน — ภาพตู้วาดตามตำแหน่ง U จริง (ตกแต่ง ซ่อนจากโปรแกรมอ่านจอ) + ป้ายข้อมูลข้างตู้ที่กดได้ทั้งใบ */
function Bay({ rack, onEdit, onDelete }: { rack: RackView; onEdit: () => void; onDelete: () => void }) {
  const recorded = rack.devices.flatMap((d) => d.ports.filter(isRecordedPort));
  const c = countPorts(recorded), led = rackLed(recorded), u = usedU(rack.devices);
  const height = Math.min(430, Math.max(220, rack.totalU * 11));
  return (
    <div className="nxrk-bay">
      <div className={`nxrk-cab ${led === "idle" ? "" : led}`} style={{ height }} aria-hidden="true">
        <span className="cord" /><span className="vent" /><span className="led" />
        <div className="slots">
          {rack.devices.filter((d) => d.startU > 0).map((d) => (
            <i key={d.id} className={deviceFace(d.name, d.kind)}
              style={{ bottom: `${((d.startU - 1) / rack.totalU) * 100}%`, height: `max(6px, calc(${(d.heightU / rack.totalU) * 100}% - 1px))` }} />
          ))}
        </div>
        <span className="door" /><span className="plate">{rack.totalU}U</span>
      </div>
      <div className="nxrk-spec">
        <div className="hd">
          <Link className="go" href={`/network/racks/${rack.id}`}>{rack.name}</Link>
          <div className="nxrk-menu">
            <DropdownMenu>
              <DropdownMenuTrigger asChild><button type="button" className="nxrk-ic" aria-label={`จัดการตู้ ${rack.name}`}>⋯</button></DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={onEdit}>แก้ไขตู้</DropdownMenuItem>
                <DropdownMenuItem onSelect={onDelete} className="text-destructive">ลบตู้</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
        <span className="w">{where(rack)}</span>
        <dl>
          <dt>พื้นที่ U</dt><dd>ใช้ <b>{u}</b> / {rack.totalU}U</dd>
          <dt>อุปกรณ์</dt><dd><b>{rack.devices.length}</b> ชิ้น</dd>
          <dt>พอร์ต</dt>
          {recorded.length ? <dd>ใช้งานอยู่ <b>{c.in_use}</b></dd> : <dd>ยังไม่ได้บันทึก</dd>}
          {c.faulty > 0 && <><dt>ต้องตรวจ</dt><dd className="bad">เสีย/มีปัญหา {c.faulty} พอร์ต</dd></>}
        </dl>
      </div>
    </div>
  );
}
