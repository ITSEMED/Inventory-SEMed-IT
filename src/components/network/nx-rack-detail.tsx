"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useConfirm, usePrompt } from "@/components/ui/use-confirm";
import { AddRackDeviceDialog } from "./add-rack-device-dialog";
import { EditRackDialog } from "./edit-rack-dialog";
import { PortEditDialog } from "./port-edit-dialog";
import { ModeTag, Pager, PortTag, STATUS_CLASS, SortTh, rowKeys, type SortState } from "./nx-rack-parts";
import { moveRackDevice, removeRackDevice, swapNetworkPortSlots } from "@/lib/actions/racks";
import {
  PORT_PRESETS, PORT_STATUS_LABEL, buildElevation, buildFaceplate, collapsePortRows, compareText, countPorts, defaultPreset, deviceFace, isRecordedPort, portMatches, usedU,
  type PortStatus, type RackDeviceView, type RackPort, type RackView,
} from "@/lib/racks/rack-view.pure";
import "@/styles/nx-theme.css";
import "./nx-racks.css";

/**
 * หน้าในตู้ Rack แบบ B "ห้องเซิร์ฟเวอร์" (docs/mockups/racks-nx-minimal-b.html)
 * จอสถานะของตู้ → ผังหน้าตู้ (ซ้าย) → อุปกรณ์ที่เลือก: แถบสถานะพอร์ต · หน้าเครื่อง · เส้นทางสายของพอร์ตที่เลือก · ตารางพอร์ต
 * ตรรกะ (แถว U รูปแบบหน้าเครื่อง ตำแหน่งพอร์ต การยุบแถว) อยู่ที่ src/lib/racks/rack-view.pure.ts เท่านั้น ห้ามคิดซ้ำในไฟล์นี้
 *
 * ไฟ LED ของพอร์ตปกติ "ไม่กะพริบ" โดยตั้งใจ — ระบบเก็บแค่ผังการเชื่อมต่อ ไม่ได้อ่านทราฟฟิกจริง (กะพริบเฉพาะพอร์ตที่บันทึกว่าเสีย)
 */

type SiteOption = { id: number; name: string };
type PortKey = "n" | "label" | "jack" | "room" | "dev" | "vlan" | "st";
const PAGE_SIZE = 25;
const pad2 = (n: number) => String(n).padStart(2, "0");
const uRange = (d: RackDeviceView) => `U${d.startU}${d.heightU > 1 ? `–U${d.startU + d.heightU - 1}` : ""}`;
const portValue = (p: RackPort, k: PortKey): string | number | null =>
  k === "n" ? p.portNumber : k === "label" ? p.label : k === "jack" ? p.wallJack : k === "room" ? p.roomLabel : k === "dev" ? p.connectedAssetLabel : k === "vlan" ? p.vlanIds : p.status;
const portTitle = (p: RackPort, sfp: boolean) =>
  `${sfp ? "SFP" : "พอร์ต"} ${p.portNumber}${p.wallJack ? `: ${p.wallJack}` : ""}${p.roomLabel ? ` (${p.roomLabel})` : ""} — ${PORT_STATUS_LABEL[p.status]}`;

export function NxRackDetail({ rack, sites, initialDevice, initialPort }: { rack: RackView; sites: SiteOption[]; initialDevice?: number; initialPort?: number }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const topDevice = useMemo(() => [...rack.devices].sort((a, b) => b.startU - a.startU)[0], [rack.devices]);
  const [devicePk, setDevicePk] = useState<number | null>(initialDevice ?? null);
  const [portNo, setPortNo] = useState<number | null>(initialPort ?? null);
  const [filter, setFilter] = useState<PortStatus | null>(null);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortState<PortKey>>({ key: "n", dir: 1 });
  const [page, setPage] = useState(1);
  const [presets, setPresets] = useState<Record<number, number>>({});
  const [expanded, setExpanded] = useState<Set<number>>(() => new Set());
  const [dragOver, setDragOver] = useState<string | null>(null);
  const [editRack, setEditRack] = useState(false);
  const [addAt, setAddAt] = useState<number | null>(null);
  const [editPort, setEditPort] = useState<number | null>(null);
  const [fresh, setFresh] = useState(true);
  const { confirm, dialog: confirmDialog } = useConfirm();
  const { prompt, dialog: promptDialog } = usePrompt();

  // อุปกรณ์เลื่อนเข้าตู้เฉพาะตอนเปิดหน้า (คลาส .fresh) — ไม่เล่นซ้ำทุกครั้งที่ข้อมูลรีเฟรช
  useEffect(() => { const t = setTimeout(() => setFresh(false), 1400); return () => clearTimeout(t); }, []);

  const device = rack.devices.find((d) => d.assetPk === devicePk) ?? topDevice ?? null;
  const preset = device ? PORT_PRESETS.find((p) => p.total === presets[device.assetPk]) ?? defaultPreset(device.ports) : PORT_PRESETS[0];
  const face = useMemo(() => buildFaceplate(device?.ports ?? [], preset), [device, preset]);
  const counts = countPorts(face.cells);
  const selected = portNo == null ? null : face.cells.find((p) => p.portNumber === portNo) ?? null;
  const elevation = useMemo(() => buildElevation(rack.totalU, rack.devices, expanded), [rack.totalU, rack.devices, expanded]);
  const allRecorded = rack.devices.flatMap((d) => d.ports.filter(isRecordedPort));
  const rackCounts = countPorts(allRecorded), used = usedU(rack.devices);

  const pickDevice = (pk: number) => { setDevicePk(pk); setPortNo(null); setFilter(null); setQuery(""); setPage(1); };
  const pickPort = (n: number) => setPortNo((cur) => (cur === n ? null : n));

  // หน้าเครื่องเลื่อนซ้าย-ขวาในกรอบเมื่อจอแคบกว่าตัวเครื่อง: บอกว่าเลื่อนได้ และเลื่อนพอร์ตที่เลือกเข้ากลาง
  const panRef = useRef<HTMLDivElement>(null);
  const chasRef = useRef<HTMLDivElement>(null);
  const [canPan, setCanPan] = useState(false);
  useEffect(() => {
    const pan = panRef.current;
    if (!pan) return;
    const measure = () => setCanPan(pan.scrollWidth > pan.clientWidth + 2);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(pan);
    return () => ro.disconnect();
  }, [device?.assetPk, preset.total]);
  useEffect(() => {
    const pan = panRef.current;
    const on = pan?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (pan && on) pan.scrollLeft = on.offsetLeft - pan.clientWidth / 2;
  }, [portNo, device?.assetPk, preset.total]);

  function run(action: () => Promise<{ success: boolean; error?: string }>, fail: string, done?: string) {
    start(async () => {
      const r = await action();
      if (!r.success) { toast.error(r.error ?? fail); return; }
      if (done) toast.success(done);
      router.refresh();
    });
  }
  const moveTo = (deviceId: number, targetStartU: number) => run(() => moveRackDevice({ deviceId, targetStartU }), "ย้ายไม่สำเร็จ");
  const onDropU = (e: React.DragEvent, targetStartU: number) => {
    e.preventDefault();
    setDragOver(null);
    const [kind, id] = e.dataTransfer.getData("text/plain").split(":");
    if (kind === "dev" && Number(id)) moveTo(Number(id), targetStartU);
  };
  const onDropPort = (e: React.DragEvent, target: number) => {
    e.preventDefault();
    setDragOver(null);
    const [kind, src] = e.dataTransfer.getData("text/plain").split(":");
    if (kind !== "port" || !device || !Number(src) || Number(src) === target) return;
    run(() => swapNetworkPortSlots({ switchAssetId: device.assetPk, portNumberA: Number(src), portNumberB: target }), "สลับตำแหน่งไม่สำเร็จ");
  };

  // ถามให้เสร็จก่อน แล้วค่อยเปิด transition — ห้าม await confirm()/prompt() ใน startTransition (ดู use-confirm.tsx)
  async function removeDevice(d: RackDeviceView) {
    const ok = await confirm({
      title: "เอาอุปกรณ์ออกจากตู้?",
      description: <><p>{d.assetId} · {d.name}</p><p className="mt-2 text-xs">ถอดออกจากตำแหน่ง U เท่านั้น — ตัวอุปกรณ์ยังอยู่ในระบบ และผังพอร์ตไม่ถูกลบ</p></>,
      confirmLabel: "เอาออกจากตู้", tone: "destructive",
    });
    if (ok) run(() => removeRackDevice(d.id), "เอาออกไม่สำเร็จ", `เอา ${d.assetId} ออกจากตู้แล้ว`);
  }
  async function moveDevice(d: RackDeviceView) {
    const v = await prompt({
      title: "ย้ายตำแหน่ง U", label: `ตำแหน่ง U เริ่มต้นใหม่ (1–${rack.totalU - d.heightU + 1})`, defaultValue: String(d.startU),
      description: `${d.assetId} · ${d.name} ตอนนี้อยู่ที่ ${uRange(d)} — ถ้าตำแหน่งใหม่มีอุปกรณ์ที่สูงเท่ากันอยู่ จะสลับที่กัน`, confirmLabel: "ย้าย",
    });
    if (v == null) return;
    const u = Number(v);
    if (!Number.isInteger(u) || u < 1) { toast.error("ตำแหน่ง U ต้องเป็นเลขจำนวนเต็มตั้งแต่ 1"); return; }
    if (u !== d.startU) run(() => moveRackDevice({ deviceId: d.id, targetStartU: u }), "ย้ายไม่สำเร็จ", `ย้าย ${d.assetId} ไป U${u} แล้ว`);
  }

  const jack = (p: RackPort, bottom: boolean, sfp: boolean) => {
    const dim = filter !== null && p.status !== filter;
    const cls = ["nxrk-jk", STATUS_CLASS[p.status], p.portMode ? `m-${p.portMode}` : "", sfp ? "cage" : "", bottom && !sfp ? "b" : "", dim ? "dim" : "", dragOver === `p${p.portNumber}` ? "over" : ""].filter(Boolean).join(" ");
    const num = <span>{p.portNumber}{p.status === "faulty" ? "!" : ""}</span>;
    const leds = <span className="leds" aria-hidden="true"><i /><i /></span>;
    const hole = <span className="hole" aria-hidden="true">{p.status !== "empty" && <span className="plug" />}</span>;
    return (
      <button key={p.portNumber} type="button" className={cls} draggable aria-pressed={portNo === p.portNumber} title={portTitle(p, sfp)} aria-label={portTitle(p, sfp)}
        onClick={() => pickPort(p.portNumber)}
        onDragStart={(e) => e.dataTransfer.setData("text/plain", `port:${p.portNumber}`)}
        onDragOver={(e) => e.preventDefault()} onDragEnter={() => setDragOver(`p${p.portNumber}`)}
        onDragLeave={() => setDragOver((cur) => (cur === `p${p.portNumber}` ? null : cur))}
        onDrop={(e) => onDropPort(e, p.portNumber)}>
        {bottom && !sfp ? <>{num}{hole}{leds}</> : <>{leds}{hole}{num}</>}
      </button>
    );
  };

  // ตารางพอร์ต: เรียงตามเลขพอร์ตและไม่ได้ค้นหา = ทั้งเครื่อง ช่วงที่ยังไม่บันทึกยุบเป็นแถวเดียว · นอกนั้นเฉพาะพอร์ตที่มีข้อมูล
  const fullView = !query.trim() && sort.key === "n" && sort.dir === 1;
  const tableRows = useMemo(() => {
    const list = face.cells.filter((p) => !filter || p.status === filter);
    if (fullView) return collapsePortRows(list);
    return list.filter((p) => isRecordedPort(p) && portMatches(p, query))
      .sort((a, b) => (compareText(portValue(a, sort.key), portValue(b, sort.key)) || a.portNumber - b.portNumber) * sort.dir)
      .map((port) => ({ type: "port" as const, port }));
  }, [face.cells, filter, fullView, query, sort]);
  const pages = Math.max(1, Math.ceil(tableRows.length / PAGE_SIZE)), at = Math.min(page, pages), from = (at - 1) * PAGE_SIZE;
  const part = tableRows.slice(from, from + PAGE_SIZE);

  return (
    <div className="nxrk">
      <div className="nxrk-pg nx-enter">
        <div className="nxrk-title">
          <Link className="nx-chip" href="/network/racks">‹ ตู้ Rack ทั้งหมด</Link>
          <div className="t"><b>{rack.name}</b><span>{rack.siteName}{rack.location ? ` · ${rack.location}` : ""} · {rack.totalU}U · ใช้ {used}U ว่าง {rack.totalU - used}U</span></div>
          <div className="nxrk-lcd" role="status" aria-label="สถานะของตู้">
            <span>ใช้ <b>{pad2(used)}/{pad2(rack.totalU)}U</b></span><span>อุปกรณ์ <b>{pad2(rack.devices.length)}</b></span>
            <span>พอร์ตใช้งาน <b>{pad2(rackCounts.in_use)}</b></span><span className={rackCounts.faulty ? "al" : ""}>เสีย <b>{pad2(rackCounts.faulty)}</b></span>
          </div>
          <div className="nxrk-tools"><button type="button" className="nx-chip" onClick={() => setEditRack(true)}>แก้ไขตู้</button></div>
        </div>
        {rack.notes && <p className="nxrk-notes">{rack.notes}</p>}

        <div className="nxrk-lay">
          <aside className="nxrk-side" aria-labelledby="nxrk-h-elev">
            <div className="nxrk-head">
              <h2 id="nxrk-h-elev">ผังหน้าตู้ <span>{rack.devices.length} อุปกรณ์</span></h2>
              <button type="button" className="nx-chip" onClick={() => setAddAt(1)}>+ เพิ่มอุปกรณ์เข้าตู้</button>
            </div>
            <div className={`nxrk-elev nxrk-cabx${fresh ? " fresh" : ""}${pending ? " busy" : ""}`}>
              {elevation.map((r, i) => {
                if (r.type === "band") {
                  return (
                    <button key={`b${r.toU}`} type="button" className="nxrk-band" style={{ gridRow: r.row }} aria-label={`U${r.fromU} ถึง U${r.toU} ว่าง ${r.size}U กดเพื่อกางทีละ U`}
                      onClick={() => setExpanded((cur) => new Set(cur).add(r.toU))}>
                      <span className="nxrk-mono">U{r.toU}–U{r.fromU}</span><span>ว่าง {r.size}U · กดเพื่อกาง</span>
                    </button>
                  );
                }
                const us = r.type === "device" ? r.us : [r.u];
                const rails = us.map((u, k) => (
                  <span key={`n${u}`} style={{ display: "contents" }}>
                    <span className="nxrk-un" style={{ gridRow: r.row + k, gridColumn: 1 }}>{u}</span>
                    <span className="nxrk-un" style={{ gridRow: r.row + k, gridColumn: 3 }} aria-hidden="true">{u}</span>
                  </span>
                ));
                if (r.type === "empty") {
                  return (
                    <span key={`e${r.u}`} style={{ display: "contents" }}>
                      {rails}
                      <button type="button" className={`nxrk-eu${dragOver === `u${r.u}` ? " over" : ""}`} style={{ gridRow: r.row, gridColumn: 2 }} aria-label={`วางอุปกรณ์ที่ U${r.u}`}
                        onClick={() => setAddAt(r.u)}
                        onDragOver={(e) => e.preventDefault()} onDragEnter={() => setDragOver(`u${r.u}`)}
                        onDragLeave={() => setDragOver((cur) => (cur === `u${r.u}` ? null : cur))} onDrop={(e) => onDropU(e, r.u)}>ว่าง</button>
                    </span>
                  );
                }
                const d = r.device, one = d.heightU === 1;
                return (
                  <span key={`d${d.id}`} style={{ display: "contents" }}>
                    {rails}
                    <button type="button" draggable className={`nxrk-dv${one ? " one" : ""}${dragOver === `d${d.id}` ? " over" : ""}`}
                      style={{ gridRow: `${r.row} / span ${d.heightU}`, gridColumn: 2, "--i": i } as React.CSSProperties}
                      aria-pressed={device?.assetPk === d.assetPk} aria-label={`${d.assetId} ${d.name} ตำแหน่ง ${uRange(d)}`}
                      onClick={() => pickDevice(d.assetPk)}
                      onDragStart={(e) => e.dataTransfer.setData("text/plain", `dev:${d.id}`)}
                      onDragOver={(e) => e.preventDefault()} onDragEnter={() => setDragOver(`d${d.id}`)}
                      onDragLeave={() => setDragOver((cur) => (cur === `d${d.id}` ? null : cur))} onDrop={(e) => onDropU(e, d.startU)}>
                      <span className="tx">
                        {one ? <><span className="id">{d.assetId}</span><span className="nm">{d.name}</span></> : <><span className="nm">{d.name}</span><span className="id">{d.assetId} · {d.heightU}U</span></>}
                      </span>
                      <span className={`nxrk-deco ${deviceFace(d.name, d.kind)}`} aria-hidden="true" />
                    </button>
                  </span>
                );
              })}
            </div>
          </aside>

          <div className="nxrk-main">
            {!device ? (
              <div className="nxrk-box nxrk-empty">
                <b>ยังไม่มีอุปกรณ์ในตู้นี้</b>
                <p>เพิ่มอุปกรณ์ (สวิตช์ / เซิร์ฟเวอร์) ลงในตู้ก่อน แล้วกดเลือกจากผังหน้าตู้เพื่อดูและบันทึกผังพอร์ต</p>
                <button type="button" className="nxrk-btn" onClick={() => setAddAt(1)}>+ เพิ่มอุปกรณ์เข้าตู้</button>
              </div>
            ) : (
              <>
                <div className="nxrk-dh">
                  <div className="t"><b>{device.name}</b><span><span className="nxrk-mono">{device.assetId}</span>{device.kind ? ` · ${device.kind}` : ""} · {uRange(device)} · สูง {device.heightU}U</span></div>
                  <div className="nxrk-tools">
                    <Link className="nx-chip" href={`/assets/item/${device.assetId}`}>เปิดหน้าอุปกรณ์ ›</Link>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild><button type="button" className="nxrk-ic" aria-label={`จัดการ ${device.name} ในตู้`}>⋯</button></DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onSelect={() => void moveDevice(device)}>ย้ายตำแหน่ง U…</DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => void removeDevice(device)} className="text-destructive">เอาออกจากตู้</DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </div>

                <div className="nxrk-strip" role="group" aria-label="กรองพอร์ตตามสถานะ">
                  <button type="button" aria-pressed={filter === null} onClick={() => { setFilter(null); setPage(1); }}><span className="l">ทุกพอร์ต</span><span className="v">{face.cells.length}</span></button>
                  {(["in_use", "empty", "faulty"] as const).map((k) => (
                    <button key={k} type="button" aria-pressed={filter === k} onClick={() => { setFilter(k); setPage(1); }}>
                      <span className="l"><i className={`nxrk-sw ${STATUS_CLASS[k]}`} />{PORT_STATUS_LABEL[k]}</span>
                      <span className={`v ${k === "faulty" && counts.faulty ? "bad" : ""}`}>{counts[k]}</span>
                    </button>
                  ))}
                </div>

                <section className="nxrk-box nxrk-bh nxrk-stack" aria-label={`หน้าเครื่องของ ${device.name}`}>
                  <div className="nxrk-head">
                    <h2>หน้าเครื่อง <span>เรียงเหมือนเครื่องจริง บน = เลขคี่ ล่าง = เลขคู่ · ลากสลับตำแหน่งได้</span></h2>
                    <div className="nxrk-presets" role="group" aria-label="รูปแบบหน้าเครื่อง">
                      {PORT_PRESETS.map((p) => (
                        <button key={p.total} type="button" className="nx-chip" aria-pressed={p.total === preset.total}
                          onClick={() => { setPresets((cur) => ({ ...cur, [device.assetPk]: p.total })); setPortNo(null); setPage(1); }}>{p.label}</button>
                      ))}
                    </div>
                  </div>
                  <div className="nxrk-pan" ref={panRef}>
                    <div className={`nxrk-chas${pending ? " busy" : ""}`} ref={chasRef}
                      onPointerMove={(e) => { const el = chasRef.current; if (el) el.style.setProperty("--mx", `${e.clientX - el.getBoundingClientRect().left}px`); }}>
                      <span className="ear" aria-hidden="true"><i /><i /></span>
                      <div className="body">
                        <div className="nxrk-plate" aria-hidden="true"><b>SEMED</b><span>{device.assetId}</span><em><i /><i /><i className={counts.faulty ? "alm" : "off"} /></em></div>
                        <div className="nxrk-bank">
                          {face.groups.map((g) => (
                            <div key={g[0].portNumber} className="nxrk-grp">
                              {jack(g[0], false, false)}{g[2] ? jack(g[2], false, false) : <span />}
                              {g[1] ? jack(g[1], true, false) : null}{g[3] ? jack(g[3], true, false) : null}
                            </div>
                          ))}
                        </div>
                        {face.sfp.length > 0 && (
                          <div className="nxrk-bank">
                            <div className="nxrk-sfp" role="group" aria-label={`SFP ${face.sfp[0].portNumber}–${face.sfp[face.sfp.length - 1].portNumber}`}>{face.sfp.map((p) => jack(p, false, true))}</div>
                          </div>
                        )}
                        <span className="grille" aria-hidden="true" />
                      </div>
                      <span className="ear" aria-hidden="true"><i /><i /></span>
                    </div>
                  </div>
                  <div className="nxrk-legend">
                    <span className="nxrk-cablelg"><i className="a" />สายฟ้า = Access</span>
                    <span className="nxrk-cablelg"><i className="u" />สายเหลือง = Uplink / Trunk</span>
                    <span className="nxrk-cablelg"><i className="n" />สายเทา = ไม่ระบุโหมด</span>
                    <span>ไฟส้มกะพริบ + “!” = เสีย/มีปัญหา</span>
                    {canPan && <span className="nxrk-panhint">‹ เลื่อนซ้าย-ขวาเพื่อดูทั้งเครื่อง ›</span>}
                  </div>

                  <div className="nxrk-sel" aria-live="polite">
                    {!selected ? (
                      <p className="hint">กดพอร์ตบนหน้าเครื่อง หรือแถวในตาราง เพื่อดูว่าสายเส้นนั้นไปไหน</p>
                    ) : (
                      <>
                        <div className="top">
                          <div className="p"><b>พอร์ต {selected.portNumber}</b><span>{face.sfpNumbers.has(selected.portNumber) ? "SFP" : "Gigabit RJ45"}</span><PortTag status={selected.status} /></div>
                          <div className="nxrk-tools">
                            <button type="button" className="nx-chip" onClick={() => setEditPort(selected.portNumber)}>แก้ไขพอร์ตนี้</button>
                            <button type="button" className="nxrk-ic" onClick={() => setPortNo(null)} aria-label={`ปิดข้อมูลพอร์ต ${selected.portNumber}`}>✕</button>
                          </div>
                        </div>
                        <Trace port={selected} device={device} />
                        <dl className="nxrk-facts">
                          <Fact label="ห้อง / สถานที่">{selected.roomLabel}</Fact>
                          <Fact label="โหมด / VLAN">{selected.portMode || selected.vlanIds ? <ModeTag port={selected} /> : null}</Fact>
                          <Fact label="ป้ายกำกับพอร์ต">{selected.label}</Fact>
                          <Fact label="หมายเหตุ">{selected.notes}</Fact>
                        </dl>
                      </>
                    )}
                  </div>
                </section>

                <section className="nxrk-box" aria-label="ตารางพอร์ต">
                  <div className="nxrk-head nxrk-bh">
                    <h2>ตารางพอร์ต <span>{counts.in_use + counts.faulty} จาก {face.cells.length} พอร์ตใช้อยู่หรือมีปัญหา</span></h2>
                    <div className="nxrk-tools wide">
                      <input className="nxrk-in nxrk-search" type="search" value={query} onChange={(e) => { setQuery(e.target.value); setPage(1); }}
                        placeholder="ค้น Wall Jack, ห้อง, เครื่องปลายทาง" aria-label="ค้นหาพอร์ตของเครื่องนี้" />
                    </div>
                  </div>
                  <div className="nxrk-scroll">
                    <table className="nxrk-tbl">
                      <thead>
                        <tr>
                          <SortTh k="n" label="#" sort={sort} onSort={setSort} />
                          <SortTh k="label" label="ป้ายกำกับ" sort={sort} onSort={setSort} />
                          <SortTh k="jack" label="Wall Jack" sort={sort} onSort={setSort} />
                          <SortTh k="room" label="ห้อง / สถานที่" sort={sort} onSort={setSort} />
                          <SortTh k="dev" label="เครื่องปลายทาง" sort={sort} onSort={setSort} />
                          <SortTh k="vlan" label="โหมด / VLAN" sort={sort} onSort={setSort} />
                          <SortTh k="st" label="สถานะ" sort={sort} onSort={setSort} />
                        </tr>
                      </thead>
                      <tbody>
                        {part.map((row) => {
                          if (row.type === "gap") {
                            return (
                              <tr key={`g${row.from}`} className="gap">
                                <td className="c-n">{row.from === row.to ? row.from : `${row.from}–${row.to}`}</td>
                                <td className="c-fill" colSpan={5}>ว่าง ยังไม่ได้บันทึก{row.from === row.to ? "" : ` ${row.to - row.from + 1} พอร์ต`}</td>
                                <td className="c-st"><button type="button" className="nx-chip" onClick={() => { setPortNo(row.from); setEditPort(row.from); }}>บันทึกพอร์ต {row.from}</button></td>
                              </tr>
                            );
                          }
                          const p = row.port;
                          return (
                            <tr key={p.portNumber} className={`row${portNo === p.portNumber ? " hl" : ""}`} aria-label={`พอร์ต ${p.portNumber}`} {...rowKeys(() => pickPort(p.portNumber))}>
                              <td className="c-n">{p.portNumber}</td>
                              <td className="c-hide">{p.label || "—"}</td>
                              <td className="c-main">{p.wallJack || "—"}</td>
                              <td className="c-hide">{p.roomLabel || "—"}</td>
                              <td className="c-hide">{p.connectedAssetLabel || "—"}</td>
                              <td className="c-md c-hide">{p.portMode || p.vlanIds ? <ModeTag port={p} /> : "—"}</td>
                              <td className="c-st"><PortTag status={p.status} /></td>
                              <td className="c-meta">{[p.roomLabel, p.connectedAssetLabel].filter(Boolean).join(" · ")}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  {tableRows.length === 0 && <div className="nxrk-none">ไม่พบพอร์ตที่ตรงกับตัวกรอง</div>}
                  <Pager page={at} pages={pages} from={from} count={part.length} total={tableRows.length} unit="แถว" onPage={setPage} />
                </section>
              </>
            )}
          </div>
        </div>
      </div>

      <EditRackDialog rackId={rack.id} sites={sites} hideTrigger open={editRack} onOpenChange={setEditRack}
        initial={{ name: rack.name, siteId: rack.siteId, totalU: rack.totalU, location: rack.location, notes: rack.notes }} />
      {addAt != null && (
        <AddRackDeviceDialog key={addAt} rackId={rack.id} totalU={rack.totalU} defaultStartU={addAt} hideTrigger open onOpenChange={(v) => { if (!v) setAddAt(null); }} />
      )}
      {device && editPort != null && (
        <PortEditDialog key={`${device.assetPk}-${editPort}`} switchAssetPk={device.assetPk} switchLabel={`${device.assetId} · ${device.name}`}
          port={face.cells.find((p) => p.portNumber === editPort) ?? face.cells[0]} portKind={face.sfpNumbers.has(editPort) ? "SFP" : "Gigabit RJ45"} onClose={() => setEditPort(null)} />
      )}
      {confirmDialog}
      {promptDialog}
    </div>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  const empty = children === null || children === undefined || children === "";
  return <div><dt>{label}</dt><dd className={empty ? "na" : undefined}>{empty ? "—" : children}</dd></div>;
}

/** เส้นทางสายของพอร์ต: พอร์ตสวิตช์ → Wall Jack → เครื่องปลายทาง · ช่วงที่ยังไม่ได้บันทึก (หรือพอร์ตว่าง) เป็นเส้นประ สีสายตามโหมดของพอร์ต */
function Trace({ port, device }: { port: RackPort; device: RackDeviceView }) {
  const live = port.status !== "empty";
  const label = `เส้นทางสาย: พอร์ต ${port.portNumber} ของ ${device.assetId} ไป ${port.wallJack || "Wall Jack ยังไม่ได้บันทึก"} ไป ${port.connectedAssetLabel || "เครื่องปลายทางยังไม่ได้บันทึก"}`;
  return (
    <div className={`nxrk-trace${port.portMode ? ` m-${port.portMode}` : ""}`} role="group" aria-label={label}>
      <div className="nxrk-nd">
        <svg viewBox="0 0 38 38" aria-hidden="true"><rect x="4" y="7" width="30" height="24" rx="3" /><path d="M10 12h18v9h-5v5h-8v-5h-5z" /></svg>
        <b>พอร์ต {port.portNumber}</b><small>{device.assetId} · {device.name}</small>
      </div>
      <span className={`nxrk-wire${live && port.wallJack ? "" : " na"}`} aria-hidden="true" />
      <div className={`nxrk-nd${port.wallJack ? "" : " na"}`}>
        <svg viewBox="0 0 38 38" aria-hidden="true"><rect x="8" y="3" width="22" height="32" rx="3" /><path d="M13 13h12v7h-3.5v3.5h-5V20H13z" /><circle cx="19" cy="7.5" r="1" /><circle cx="19" cy="30.5" r="1" /></svg>
        <b>{port.wallJack || "ยังไม่ได้บันทึก Wall Jack"}</b><small>{port.roomLabel ? `Wall Jack · ${port.roomLabel}` : "Wall Jack"}</small>
      </div>
      <span className={`nxrk-wire${live && port.connectedAssetLabel ? "" : " na"}`} aria-hidden="true" />
      <div className={`nxrk-nd${port.connectedAssetLabel ? "" : " na"}`}>
        <svg viewBox="0 0 38 38" aria-hidden="true"><rect x="4" y="6" width="30" height="20" rx="2.5" /><path d="M14 32h10M19 26v6" /><rect className="f" x="8" y="10" width="22" height="12" rx="1" /></svg>
        <b>{port.connectedAssetLabel || "ยังไม่ได้บันทึกเครื่องปลายทาง"}</b><small>เครื่องปลายทาง</small>
      </div>
    </div>
  );
}
