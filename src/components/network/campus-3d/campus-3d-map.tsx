"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Search, Pencil, ExternalLink, Building2, Layers, Tag, Tags, ArrowLeft } from "lucide-react";
import type { BuildingDTO } from "@/app/(main)/network/floorplan/page";
import { toSceneBuildings, TYPES, STATUS_COLOR, type SceneBuilding, type SceneDevice } from "./scene-data";
import { CampusScene, type SceneSnapshot, type HoverPayload, type QualitySetting, type QualityTier } from "./campus-scene";

const QKEY = "campus3d_quality";
const QUALITY_OPTS: { v: QualitySetting; label: string }[] = [
  { v: "auto", label: "อัตโนมัติ" },
  { v: "high", label: "สูง" },
  { v: "balanced", label: "สมดุล" },
  { v: "low", label: "ประหยัด" },
];

function hasWebGL() {
  try { const c = document.createElement("canvas"); return !!(window.WebGLRenderingContext && (c.getContext("webgl") || c.getContext("experimental-webgl"))); }
  catch { return false; }
}

const ORB = "font-[family-name:var(--font-orbitron)]";
const CHK = "font-[family-name:var(--font-chakra)]";
const STATUS_LABEL: Record<string, string> = { online: "ONLINE", warning: "WARN", offline: "OFFLINE" };

export default function Campus3DMap({
  buildings,
  onEdit2D,
  fallback,
}: {
  buildings: BuildingDTO[];
  onEdit2D: (siteId: number, floorIndex: number) => void;
  fallback?: React.ReactNode;
}) {
  const scene = useMemo(() => toSceneBuildings(buildings), [buildings]);
  const contRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<CampusScene | null>(null);
  const [ok, setOk] = useState<boolean | null>(null);
  const [snap, setSnap] = useState<SceneSnapshot | null>(null);
  const [hover, setHover] = useState<{ p: HoverPayload; x: number; y: number } | null>(null);
  const [qSetting, setQSetting] = useState<QualitySetting>("auto");
  const [qActive, setQActive] = useState<QualityTier>("balanced");
  const [labelScale, setLabelScaleState] = useState(1);

  useEffect(() => {
    if (!hasWebGL()) { setOk(false); return; }
    setOk(true);
    const cont = contRef.current!;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const saved = (localStorage.getItem(QKEY) as QualitySetting | null) ?? "auto";
    setQSetting(saved);
    const s = new CampusScene(cont, scene, {
      reduced,
      quality: saved,
      onState: (st) => setSnap({ ...st }),
      onHover: (p, x, y) => setHover(p ? { p, x, y } : null),
      onQuality: (t) => setQActive(t),
    });
    sceneRef.current = s;
    setSnap({ ...s.state });
    const ls = Number(localStorage.getItem("campus3d_labelscale")) || 1;
    setLabelScaleState(ls); s.setLabelScale(ls);
    const ro = new ResizeObserver(() => s.resize());
    ro.observe(cont);
    return () => { ro.disconnect(); s.dispose(); sceneRef.current = null; };
  }, [scene]);

  const changeQuality = (v: QualitySetting) => {
    setQSetting(v);
    try { localStorage.setItem(QKEY, v); } catch { /* ignore */ }
    sceneRef.current?.applySetting(v);
  };

  const changeLabelScale = (v: number) => {
    const clamped = Math.round(Math.max(0.5, Math.min(2, v)) * 100) / 100;
    setLabelScaleState(clamped);
    try { localStorage.setItem("campus3d_labelscale", String(clamped)); } catch { /* ignore */ }
    sceneRef.current?.setLabelScale(clamped);
  };

  if (ok === false) {
    return <div className="flex min-h-[60vh] flex-col items-center justify-center gap-2 bg-[#04140d] p-8 text-center text-slate-400">
      <Layers className="h-10 w-10 text-slate-600" />
      <p className="text-sm">เบราว์เซอร์ไม่รองรับ WebGL — แสดงมุมมองสำรอง</p>
      {fallback}
    </div>;
  }

  const S = sceneRef.current;
  const curB = snap?.buildingId ? scene.find((b) => b.id === snap.buildingId) ?? null : null;
  const curDev: SceneDevice | null = snap?.deviceId && curB ? curB.devices.find((d) => d.id === snap.deviceId) ?? null : null;
  const view = snap?.view ?? "campus";

  return (
    <div className={`relative min-h-[calc(100vh-9rem)] overflow-hidden bg-[radial-gradient(1200px_820px_at_68%_8%,#06251a_0%,#03140c_46%,#020e08_100%)] text-[#e8f7ee] ${CHK}`}>
      {/* WebGL canvas mount */}
      <div ref={contRef} className="absolute inset-0" aria-label="แผนผังเครือข่าย 3 มิติ (WebGL) — ใช้แผงด้านซ้ายเพื่อนำทางด้วยคีย์บอร์ด" role="img" />
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_62%,transparent_42%,rgba(2,14,9,0.55)_100%)]" />

      {/* tooltip */}
      {hover?.p && (
        <div className="pointer-events-none fixed z-[60] min-w-[150px] -translate-y-1/2 translate-x-4 border border-[#4ade80] border-l-4 border-l-[#4ade80] bg-[rgba(3,20,12,0.94)] px-3 py-2 shadow-[0_0_18px_rgba(74,222,128,0.45)]"
          style={{ left: hover.x, top: hover.y }}>
          <div className={`mb-1 text-[12px] font-bold tracking-wide text-[#86efac] ${CHK}`}>{hover.p.title}</div>
          <div className={`text-[10px] leading-relaxed tracking-wide text-[#cbd5e1] ${ORB}`}>
            {hover.p.lines.filter(Boolean).map((l, i) => <div key={i}>{l}</div>)}
          </div>
        </div>
      )}

      {/* HUD */}
      <div className="pointer-events-none absolute inset-0 z-20 flex flex-col p-4 md:p-5">
        {/* header */}
        <header className="pointer-events-auto flex items-start justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center border border-[#4ade80]/50 bg-gradient-to-br from-[#16a34a]/25 to-[#020e08]/60 shadow-[0_0_14px_rgba(74,222,128,0.25)]">
              <Building2 className="h-5 w-5 text-[#4ade80]" />
            </div>
            <div>
              <div className={`text-[19px] font-black italic leading-none [transform:skewX(-8deg)] tracking-wide ${CHK}`}>
                <span className="text-[#4ade80]">SEMED</span> <span className="font-normal text-[#bbf7d0]">visual management</span>
              </div>
              <div className={`mt-1 text-[9px] tracking-[3px] text-[#4ade80] ${ORB}`}>NETWORK INFRASTRUCTURE · 3D CAMPUS MAP</div>
            </div>
          </div>
          {/* breadcrumb */}
          <div className={`flex items-center gap-2 border border-[#4ade80]/25 bg-[rgba(3,20,12,0.7)] px-3 py-2 text-[10px] tracking-[1.5px] backdrop-blur ${ORB}`}>
            <button onClick={() => S?.backToCampus()} className={view === "campus" ? "text-[#4ade80]" : "text-[#94a3b8] hover:text-[#e8f7ee]"}>CAMPUS</button>
            {curB && <><span className="text-[#475569]">/</span><button onClick={() => S?.backToBuilding()} className={view === "building" ? "text-[#4ade80]" : "text-[#94a3b8] hover:text-[#e8f7ee]"}>อาคาร {curB.code}</button></>}
            {view === "floor" && snap?.floorId != null && <><span className="text-[#475569]">/</span><span className="text-[#e8f7ee]">ชั้น {snap.floorId + 1}</span></>}
          </div>
          {/* quality selector */}
          <div className={`pointer-events-auto flex items-center gap-1.5 border border-[#4ade80]/25 bg-[rgba(3,20,12,0.7)] px-2.5 py-1.5 text-[10px] backdrop-blur ${ORB}`}>
            <span className="tracking-[1.5px] text-[#4ade80]">คุณภาพ</span>
            <select aria-label="คุณภาพภาพ 3D" value={qSetting} onChange={(e) => changeQuality(e.target.value as QualitySetting)}
              className="cursor-pointer border border-[#4ade80]/30 bg-[rgba(3,20,12,0.92)] px-1.5 py-0.5 text-[#e8f7ee] outline-none">
              {QUALITY_OPTS.map((o) => <option key={o.v} value={o.v}>{o.label}</option>)}
            </select>
            {qSetting === "auto" && <span className="text-[#64748b]">({qActive === "high" ? "สูง" : qActive === "balanced" ? "สมดุล" : "ประหยัด"})</span>}
          </div>
        </header>

        <div className="mt-3 flex min-h-0 flex-1 justify-between gap-4">
          {/* LEFT aside */}
          <aside className="pointer-events-auto flex w-72 min-h-0 flex-col gap-3">
            {view !== "campus" && (
              <button
                onClick={() => (view === "floor" ? S?.backToBuilding() : S?.backToCampus())}
                className={`flex items-center gap-2 rounded-lg border border-[#4ade80]/40 bg-[#4ade80]/10 px-3 py-2.5 text-left text-[13px] font-semibold text-[#bbf7d0] transition-colors hover:border-[#4ade80]/70 hover:bg-[#4ade80]/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4ade80] ${CHK}`}
              >
                <ArrowLeft className="h-4 w-4" />
                {view === "floor" ? `กลับอาคาร ${curB?.code ?? ""}` : "กลับหน้ารวม (Campus)"}
              </button>
            )}
            {view === "campus" && (
              <Panel title="อาคารทั้งหมด · Buildings">
                <div className="flex flex-col gap-2 overflow-auto">
                  {scene.map((b) => <BuildingRow key={b.id} b={b} onEnter={() => S?.enterBuilding(b.id)} />)}
                </div>
              </Panel>
            )}

            {view === "building" && curB && (
              <Panel title={curB.name} sub="เลือกชั้นเพื่อดูอุปกรณ์ · SELECT A FLOOR">
                <div className="flex flex-col-reverse gap-1.5 overflow-auto">
                  {Array.from({ length: curB.floors }, (_, f) => {
                    const dv = curB.devices.filter((d) => d.floor === f);
                    return (
                      <button key={f} onClick={() => S?.enterFloor(curB.id, f)}
                        className="flex items-center gap-3 rounded-md border border-[#4ade80]/15 bg-[#4ade80]/[0.05] px-3 py-2 text-left hover:border-[#4ade80]/50 hover:bg-[#4ade80]/[0.14] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4ade80]">
                        <span className={`flex h-7 min-w-8 items-center justify-center rounded-sm border border-[#4ade80]/40 text-[13px] font-bold text-[#86efac] ${ORB}`}>{f + 1}</span>
                        <span className="flex-1"><span className="block text-[11px] font-semibold">ชั้น {f + 1}</span><span className={`block text-[8px] tracking-wide text-[#64748b] ${ORB}`}>{dv.length} อุปกรณ์</span></span>
                      </button>
                    );
                  })}
                </div>
              </Panel>
            )}

            {view === "floor" && curB && snap?.floorId != null && (
              <Panel title={`ชั้น ${snap.floorId + 1} · อุปกรณ์`} flex
                right={<div className="pointer-events-auto flex items-center gap-1.5">
                  <button onClick={() => S?.toggleLabels()} aria-pressed={snap.showLabels} title={snap.showLabels ? "ซ่อนป้ายชื่อ" : "แสดงป้ายชื่อ"}
                    className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[9px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4ade80] ${ORB} ${snap.showLabels ? "border-[#4ade80]/50 bg-[#4ade80]/15 text-[#bbf7d0]" : "border-[#4ade80]/20 text-[#64748b] hover:text-[#bbf7d0]"}`}>
                    {snap.showLabels ? <Tags className="h-3 w-3" /> : <Tag className="h-3 w-3" />} ป้าย
                  </button>
                  {snap.showLabels && (
                    <div className="flex items-center gap-0.5 rounded border border-[#4ade80]/20 px-0.5" title="ขนาดตัวอักษรชื่อห้อง">
                      <button onClick={() => changeLabelScale(labelScale - 0.15)} aria-label="ตัวอักษรเล็กลง" className="px-1.5 py-1 text-[9px] text-[#bbf7d0] hover:text-white">A−</button>
                      <button onClick={() => changeLabelScale(labelScale + 0.15)} aria-label="ตัวอักษรใหญ่ขึ้น" className="px-1.5 py-1 text-[11px] font-bold text-[#bbf7d0] hover:text-white">A+</button>
                    </div>
                  )}
                  <button onClick={() => onEdit2D(curB.siteId, snap.floorId!)}
                    className={`inline-flex items-center gap-1 rounded border border-emerald-400/40 bg-emerald-400/10 px-2 py-1 text-[9px] text-emerald-200 hover:bg-emerald-400/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${ORB}`}>
                    <Pencil className="h-3 w-3" /> แก้ไขแปลน 2D
                  </button>
                </div>}>
                <div className="relative mb-2">
                  <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#4ade80]" />
                  <input value={snap.search} onChange={(e) => S?.setSearch(e.target.value)} placeholder="ค้นหาอุปกรณ์ / IP…"
                    className={`w-full rounded-md border border-[#4ade80]/25 bg-[rgba(2,14,8,0.7)] py-2 pl-8 pr-2 text-[11px] text-[#e8f7ee] placeholder:text-[#475569] focus:border-[#4ade80] focus:outline-none ${CHK}`} />
                </div>
                <div className="flex flex-col gap-1 overflow-auto">
                  {(() => {
                    const q = snap.search.trim().toLowerCase();
                    const list = curB.devices.filter((d) => d.floor === snap.floorId).filter((d) => !q || d.name.toLowerCase().includes(q) || d.ip.toLowerCase().includes(q) || d.assetIdStr.toLowerCase().includes(q));
                    if (list.length === 0) return <p className="py-6 text-center text-[11px] text-[#475569]">ไม่มีอุปกรณ์บนชั้นนี้</p>;
                    return list.map((d) => (
                      <button key={d.id} onClick={() => S?.selectDevice(d.id)}
                        className={`flex items-center gap-2 rounded-md border px-2 py-1.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4ade80] ${snap.deviceId === d.id ? "border-[#4ade80]/50 bg-[#4ade80]/[0.16]" : "border-[#4ade80]/10 bg-[#4ade80]/[0.03] hover:bg-[#4ade80]/[0.1]"}`}>
                        <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: STATUS_COLOR[d.status], boxShadow: `0 0 6px ${STATUS_COLOR[d.status]}` }} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[11px] font-semibold">{d.name}</span>
                          <span className={`block truncate text-[8px] ${ORB}`}>
                            <span style={{ color: STATUS_COLOR[d.status] }}>{STATUS_LABEL[d.status]}</span>
                            <span className="text-[#64748b]"> · {TYPES[d.type].short} · {d.ip || d.assetIdStr}</span>
                          </span>
                        </span>
                      </button>
                    ));
                  })()}
                </div>
              </Panel>
            )}
          </aside>

          {/* RIGHT: device detail */}
          {view === "floor" && curDev && (
            <aside className="pointer-events-auto w-64">
              <Panel title={curDev.name}>
                <div className={`space-y-1.5 text-[10px] ${ORB}`}>
                  <Row k="ประเภท" v={TYPES[curDev.type].label} color={TYPES[curDev.type].color} />
                  <Row k="สถานะ" v={curDev.status.toUpperCase()} color={STATUS_COLOR[curDev.status]} />
                  <Row k="IP" v={curDev.ip || "—"} />
                  <Row k="Asset" v={curDev.assetIdStr} />
                  {curDev.brand && <Row k="ยี่ห้อ" v={[curDev.brand, curDev.model].filter(Boolean).join(" ")} />}
                </div>
                <Link href={`/assets/item/${curDev.assetIdStr}`}
                  className={`mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded border border-[#4ade80]/40 bg-[#4ade80]/10 px-2 py-1.5 text-[10px] text-[#bbf7d0] hover:bg-[#4ade80]/20 ${ORB}`}>
                  <ExternalLink className="h-3 w-3" /> ดูรายละเอียดอุปกรณ์
                </Link>
              </Panel>
            </aside>
          )}
        </div>

        {/* floor rail */}
        {view === "floor" && curB && snap?.floorId != null && (
          <div className="pointer-events-auto absolute left-[300px] top-1/2 z-30 flex -translate-y-1/2 flex-col items-center gap-1.5 rounded-3xl border border-[#4ade80]/25 bg-[rgba(3,20,12,0.82)] p-2 backdrop-blur">
            <div className={`text-[9px] tracking-widest text-[#4ade80] ${ORB}`}>{curB.code}</div>
            <div className="flex flex-col-reverse gap-1.5">
              {Array.from({ length: curB.floors }, (_, f) => {
                const active = f === snap.floorId;
                return <button key={f} onClick={() => S?.enterFloor(curB.id, f)} aria-label={`ไปชั้น ${f + 1}`}
                  className={`flex h-9 w-9 items-center justify-center rounded-full border text-[14px] font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4ade80] ${ORB} ${active ? "border-[#4ade80] bg-[#4ade80] text-[#03140c]" : "border-[#4ade80]/20 bg-[#4ade80]/[0.06] text-[#bbf7d0] hover:bg-[#4ade80]/20"}`}>{f + 1}</button>;
              })}
            </div>
            <div className={`text-[7px] tracking-widest text-[#475569] ${ORB}`}>FLOOR</div>
          </div>
        )}
      </div>
    </div>
  );
}

function Panel({ title, sub, right, children, flex }: { title: string; sub?: string; right?: React.ReactNode; children: React.ReactNode; flex?: boolean }) {
  return (
    <div className={`flex min-h-0 flex-col rounded-[10px] border border-[#4ade80]/22 bg-gradient-to-br from-[rgba(3,20,12,0.82)] to-[rgba(2,14,8,0.9)] p-4 shadow-[0_0_20px_rgba(0,0,0,0.5),inset_0_0_15px_rgba(74,222,128,0.05)] backdrop-blur ${flex ? "flex-1" : ""}`}>
      <div className="mb-2 flex items-start justify-between gap-2">
        <div className="border-l-2 border-[#4ade80] pl-2">
          <div className={`text-[11px] font-bold uppercase italic tracking-wide ${CHK}`}>{title}</div>
          {sub && <div className={`mt-0.5 text-[8px] tracking-wide text-[#64748b] ${ORB}`}>{sub}</div>}
        </div>
        {right}
      </div>
      {children}
    </div>
  );
}

function BuildingRow({ b, onEnter }: { b: SceneBuilding; onEnter: () => void }) {
  const off = b.devices.filter((d) => d.status === "offline").length;
  const warn = b.devices.filter((d) => d.status === "warning").length;
  const col = off ? "#f43f5e" : warn ? "#fbbf24" : "#34d399";
  return (
    <button onClick={onEnter} aria-label={`เข้าอาคาร ${b.name}`}
      className="flex items-center gap-3 rounded-lg border border-[#4ade80]/15 bg-[#4ade80]/[0.05] px-3 py-2.5 text-left hover:border-[#4ade80]/50 hover:bg-[#4ade80]/[0.14] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4ade80]">
      <div className={`flex h-10 min-w-10 items-center justify-center rounded-md border border-[#4ade80]/45 bg-[#4ade80]/[0.08] text-[16px] font-black text-[#4ade80] ${ORB}`}>{b.code}</div>
      <div className="min-w-0 flex-1">
        <div className={`truncate text-[12px] font-semibold ${CHK}`}>{b.name}</div>
        <div className={`mt-0.5 text-[9px] tracking-wide text-[#64748b] ${ORB}`}>{b.floors} ชั้น · {b.devices.length} อุปกรณ์</div>
      </div>
      <div className="text-right">
        <div className="ml-auto h-2.5 w-2.5 rounded-full" style={{ background: col, boxShadow: `0 0 8px ${col}` }} />
        <div className={`mt-1 text-[8px] text-[#64748b] ${ORB}`}>{off ? `${off} ALERT` : "OK"}</div>
      </div>
    </button>
  );
}

function Row({ k, v, color }: { k: string; v: string; color?: string }) {
  return <div className="flex items-baseline justify-between gap-2"><span className="text-[#64748b]">{k}</span><span className="truncate text-right" style={{ color: color ?? "#e8f7ee" }}>{v}</span></div>;
}
