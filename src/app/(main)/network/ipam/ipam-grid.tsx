"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Network, Building2, Pencil, Plus, Check, X, Layers } from "lucide-react";
import { renameSite, createSite } from "@/lib/actions/sites";
import { ROOM } from "@/lib/room-palette";

interface IpEntry {
  last: number;
  assetId: string;
  deviceName: string | null;
  category: string;
  ip: string;
  dept: string | null;
  brand: string | null;
  itemType: string | null;
  siteName: string;
}

interface SiteRecord { id: number; code: string; name: string }

interface SubnetData {
  subnet: string;
  ips: IpEntry[];
}

interface SiteData {
  siteKey: string;
  siteName: string;
  count: number;
  subnets: SubnetData[];
}

interface IpamGridProps {
  sites: SiteData[];
  siteRecords: SiteRecord[];
}

const ALL_KEY = "__all__";
const IP_LIST_PAGE_SIZE = 25;

/** แถบจัดการอาคาร/คลินิก — แก้ชื่อ + เพิ่มใหม่ */
function SiteManager({ siteRecords, activeSiteName }: { siteRecords: SiteRecord[]; activeSiteName: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [mode, setMode] = useState<null | "rename" | "add">(null);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");

  const active = siteRecords.find((s) => s.name === activeSiteName) ?? null;

  const doRename = () => {
    if (!active) return;
    start(async () => {
      const r = await renameSite(active.id, name);
      if (r.success) { toast.success("เปลี่ยนชื่อแล้ว"); setMode(null); router.refresh(); } else toast.error(r.error ?? "ผิดพลาด");
    });
  };
  const doAdd = () => {
    start(async () => {
      const r = await createSite(code, name);
      if (r.success) { toast.success("เพิ่มอาคาร/คลินิกแล้ว"); setMode(null); setCode(""); setName(""); router.refresh(); } else toast.error(r.error ?? "ผิดพลาด");
    });
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      {mode === null && (
        <>
          {active && (
            <button onClick={() => { setName(active.name); setMode("rename"); }}
              className="inline-flex items-center gap-1 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground">
              <Pencil className="h-3 w-3" /> แก้ชื่อ “{active.name}”
            </button>
          )}
          <button onClick={() => { setCode(""); setName(""); setMode("add"); }}
            className="inline-flex items-center gap-1 rounded-lg border border-primary/30 bg-primary/10 px-2.5 py-1.5 text-xs font-medium text-primary hover:bg-primary/15">
            <Plus className="h-3 w-3" /> เพิ่มอาคาร/คลินิก
          </button>
        </>
      )}
      {mode === "rename" && (
        <div className="flex items-center gap-1.5">
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") doRename(); if (e.key === "Escape") setMode(null); }}
            className="h-8 w-56 rounded-lg border border-border bg-background px-2.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary/50" />
          <button onClick={doRename} disabled={pending} className="rounded-lg bg-primary/15 p-1.5 text-primary hover:bg-primary/25"><Check className="h-3.5 w-3.5" /></button>
          <button onClick={() => setMode(null)} className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted"><X className="h-3.5 w-3.5" /></button>
        </div>
      )}
      {mode === "add" && (
        <div className="flex items-center gap-1.5">
          <input autoFocus value={code} onChange={(e) => setCode(e.target.value)} placeholder="รหัส เช่น LKB"
            className="h-8 w-24 rounded-lg border border-border bg-background px-2.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary/50" />
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="ชื่อคลินิก/อาคาร"
            onKeyDown={(e) => { if (e.key === "Enter") doAdd(); if (e.key === "Escape") setMode(null); }}
            className="h-8 w-52 rounded-lg border border-border bg-background px-2.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary/50" />
          <button onClick={doAdd} disabled={pending || !code.trim() || !name.trim()} className="rounded-lg bg-primary/15 p-1.5 text-primary hover:bg-primary/25 disabled:opacity-40"><Check className="h-3.5 w-3.5" /></button>
          <button onClick={() => setMode(null)} className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted"><X className="h-3.5 w-3.5" /></button>
        </div>
      )}
    </div>
  );
}

const GATEWAY_OCTETS = new Set([1, 254]);
const RESERVED_OCTETS = new Set([0, 255]);

/** สีมาจาก --rk-* ตามธีมสว่าง/มืดของแอป — กริดนี้จำลอง patch panel จริง เหมือน PortPanel */
/**
 * แต่ละ IP วาดเป็น "แจ็คบนแผงเทอร์มิเนตสาย" ไม่ใช่ช่องตาราง — วัสดุเดียวกับผังพอร์ตสวิตช์
 * (ดู JACK_BODY ใน port-panel.tsx) เพื่อให้ทั้งกลุ่มโครงสร้างพื้นฐานเป็นภาษาภาพเดียวกัน
 *
 * ที่ใช้งานแล้ว = โลหะสีอ่อน (ตัวเลขจึงเป็นสีเข้ม) · ว่าง = โลหะเข้มจม ๆ
 * แยกออกจากกันด้วย "ความสว่างของตัวแจ็ค" ไม่ใช่แค่สี — มองแวบเดียวเห็นว่าวงไหนเต็มแค่ไหน
 */
function getBlockStyle(octet: number, isUsed: boolean): string {
  if (RESERVED_OCTETS.has(octet)) {
    return "bg-[hsl(var(--rk-jackoff-lo)/0.5)] text-[hsl(var(--rk-jackoff-ink)/var(--rk-jackoff-ink-a))] cursor-default shadow-[inset_0_1px_2px_rgba(0,0,0,0.6)]";
  }
  if (GATEWAY_OCTETS.has(octet)) {
    return "bg-gradient-to-b from-[hsl(var(--rk-jackused-hi))] to-[hsl(var(--rk-jackused-lo))] text-[hsl(var(--rk-jackused-ink))] cursor-default shadow-[0_1px_2px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.15)]";
  }
  if (isUsed) {
    return "bg-gradient-to-b from-[hsl(var(--rk-dev-hi))] to-[hsl(var(--rk-dev-lo))] text-[hsl(var(--rk-dev-ink))] shadow-[0_1px_2px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.2)] cursor-pointer transition-transform hover:-translate-y-0.5";
  }
  return "bg-gradient-to-b from-[hsl(var(--rk-jackfree-hi))] to-[hsl(var(--rk-jackfree-lo))] text-[hsl(var(--rk-jackfree-ink)/0.55)] cursor-default opacity-60";
}

export function IpamGrid({ sites, siteRecords }: IpamGridProps) {
  const [selectedSite, setSelectedSite] = useState<string>(
    sites.length > 0 ? sites[0].siteKey : ""
  );
  const [selectedSubnet, setSelectedSubnet] = useState<string>(
    sites.length > 0 && sites[0].subnets.length > 0 ? sites[0].subnets[0].subnet : ""
  );
  const [selectedOctet, setSelectedOctet] = useState<number | null>(null);
  const [listPage, setListPage] = useState(1);

  const currentSite = useMemo(
    () => sites.find((s) => s.siteKey === selectedSite) ?? sites[0],
    [sites, selectedSite]
  );
  const subnets = currentSite?.subnets ?? [];

  const currentSubnetData =
    subnets.find((s) => s.subnet === selectedSubnet) ?? subnets[0];
  const activeSubnet = currentSubnetData?.subnet ?? "";
  const usedMap = new Map<number, IpEntry>(
    (currentSubnetData?.ips ?? []).map((ip) => [ip.last, ip])
  );

  const totalIps = 254; // .1 to .254 usable
  const usedCount = (currentSubnetData?.ips ?? []).filter(
    (ip) => !RESERVED_OCTETS.has(ip.last) && !GATEWAY_OCTETS.has(ip.last)
  ).length;
  const freeCount = totalIps - usedCount;
  const utilPct =
    totalIps > 0 ? Math.round((usedCount / totalIps) * 100) : 0;

  const selectedEntry = selectedOctet !== null ? usedMap.get(selectedOctet) : null;

  // ── รายการ IP ด้านล่าง: แบ่งหน้า ──
  // วงที่ใช้เต็มมีได้ถึง ~254 แถว ถ้าโชว์ทั้งหมดหน้าจะยาวจนเลื่อนไม่จบและ DOM หนักโดยไม่จำเป็น
  // (ย้ายมาไว้ก่อน early return ข้างล่าง — เดิม useMemo นี้อยู่หลัง return ทำให้ถูกเรียกแบบมีเงื่อนไข
  // ผิดกฎ Rules of Hooks: sites.length === 0 จะไม่เรียก useMemo นี้เลย ต่างจากตอน sites มีข้อมูล)
  const sortedIps = useMemo(
    () => [...(currentSubnetData?.ips ?? [])].sort((a, b) => a.last - b.last),
    [currentSubnetData]
  );
  const listTotalPages = Math.max(1, Math.ceil(sortedIps.length / IP_LIST_PAGE_SIZE));
  // เปลี่ยนอาคาร/subnet แล้วต้องกลับหน้า 1 ไม่งั้นค้างอยู่หน้าที่ไม่มีข้อมูลแล้ว
  const clampedListPage = Math.min(listPage, listTotalPages);
  const listStart = (clampedListPage - 1) * IP_LIST_PAGE_SIZE;
  const pagedIps = sortedIps.slice(listStart, listStart + IP_LIST_PAGE_SIZE);

  if (sites.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-xl border border-border bg-card py-20 text-center">
        <Network className="mb-4 h-12 w-12 text-muted-foreground/40" />
        <h2 className="mb-2 font-manrope text-base font-semibold text-foreground">
          ยังไม่มีข้อมูล IP Address ในระบบ
        </h2>
        <p className="mb-6 text-sm text-muted-foreground">
          กรุณา import ข้อมูลก่อน หรือเพิ่ม IP Address ให้อุปกรณ์เครือข่าย
        </p>
        <div className="flex flex-wrap justify-center gap-2">
          <Link
            href="/assets/network"
            className="rounded-xl border border-orange-400/30 bg-orange-400/10 px-4 py-2 text-sm font-medium text-orange-600 transition-all hover:bg-orange-400/15 dark:text-orange-400"
          >
            อุปกรณ์เครือข่าย
          </Link>
          <Link
            href="/assets/ap"
            className="rounded-xl border border-orange-400/30 bg-orange-400/10 px-4 py-2 text-sm font-medium text-orange-600 transition-all hover:bg-orange-400/15 dark:text-orange-400"
          >
            Access Point
          </Link>
          <Link
            href="/assets/access-control"
            className="rounded-xl border border-orange-400/30 bg-orange-400/10 px-4 py-2 text-sm font-medium text-orange-600 transition-all hover:bg-orange-400/15 dark:text-orange-400"
          >
            ระบบเข้าออก
          </Link>
        </div>
      </div>
    );
  }

  const isCombined = selectedSite === ALL_KEY;

  return (
    <div className="space-y-5">
      {/* Site Manager */}
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground">
          {isCombined ? "รวม IP ทุกอาคาร/คลินิกในวงเดียวกัน" : "แยกตามอาคาร/คลินิก"}
        </p>
        <SiteManager siteRecords={siteRecords} activeSiteName={currentSite?.siteName ?? ""} />
      </div>

      {/* Site Selector */}
      {sites.length > 1 && (
        <div className="flex flex-wrap gap-2 border-b border-border pb-4">
          {sites.map((s) => (
            <button
              key={s.siteKey}
              onClick={() => {
                setSelectedSite(s.siteKey); setListPage(1);
                setSelectedSubnet(s.subnets[0]?.subnet ?? ""); setListPage(1);
                setSelectedOctet(null);
              }}
              className={cn(
                "flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold font-manrope transition-all",
                selectedSite === s.siteKey
                  ? "border-orange-400/50 bg-orange-400/15 text-orange-600 shadow-sm dark:text-orange-400"
                  : s.siteKey === ALL_KEY
                  ? "border-[hsl(var(--rk-hud-accent)/0.4)] bg-[hsl(var(--rk-hud-accent)/0.08)] text-[hsl(var(--rk-hud-accent))] hover:bg-[hsl(var(--rk-hud-accent)/0.15)]"
                  : "border-border bg-card text-muted-foreground hover:border-border/80 hover:bg-foreground/[0.04] hover:text-foreground"
              )}
            >
              {s.siteKey === ALL_KEY ? <Layers className="h-3.5 w-3.5" /> : <Building2 className="h-3.5 w-3.5" />}
              {s.siteName}
              <span
                className={cn(
                  "ml-0.5 rounded-md px-1.5 py-0.5 text-2xs tabular-nums",
                  selectedSite === s.siteKey ? "bg-orange-400/20 text-orange-600 dark:text-orange-400" : "bg-muted text-muted-foreground"
                )}
              >
                {s.count}
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Subnet Selector */}
      <div className="flex flex-wrap gap-2">
        {subnets.map((s) => (
          <button
            key={s.subnet}
            onClick={() => {
              setSelectedSubnet(s.subnet); setListPage(1);
              setSelectedOctet(null);
            }}
            className={cn(
              "rounded-xl border px-3 py-1.5 text-xs font-medium font-manrope transition-all",
              activeSubnet === s.subnet
                ? "border-orange-400/40 bg-orange-400/15 text-orange-600 dark:text-orange-400"
                : "border-border bg-card text-muted-foreground hover:border-border/80 hover:bg-foreground/[0.04] hover:text-foreground"
            )}
          >
            {s.subnet}.0/24
            <span
              className={cn(
                "ml-1.5 rounded-md px-1 py-0.5 text-2xs tabular-nums",
                activeSubnet === s.subnet
                  ? "bg-orange-400/20 text-orange-600 dark:text-orange-400"
                  : "bg-muted text-muted-foreground"
              )}
            >
              {s.ips.length}
            </span>
          </button>
        ))}
      </div>

      {/* Stats Bar */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label: "Subnet", value: `${activeSubnet}.0/24`, mono: true },
          {
            label: "ใช้งานอยู่",
            value: usedCount.toString(),
            accent: "text-orange-500 dark:text-orange-400",
          },
          { label: "ว่าง", value: freeCount.toString(), accent: "text-emerald-400" },
          {
            label: "Utilization",
            value: `${utilPct}%`,
            accent:
              utilPct >= 80
                ? "text-red-400"
                : utilPct >= 60
                ? "text-amber-400"
                : "text-emerald-400",
          },
        ].map((stat) => (
          <div
            key={stat.label}
            className="rounded-xl border border-border bg-card px-4 py-3"
          >
            <p className="text-xs text-muted-foreground">{stat.label}</p>
            <p
              className={cn(
                "mt-0.5 font-manrope text-lg font-bold tabular-nums",
                stat.accent ?? "text-foreground",
                stat.mono && "text-sm font-mono font-semibold"
              )}
            >
              {stat.value}
            </p>
          </div>
        ))}
      </div>

      {/* Utilization Bar */}
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted/40">
        <div
          className={cn(
            "h-full rounded-full transition-all duration-500",
            utilPct >= 80
              ? "bg-red-400"
              : utilPct >= 60
              ? "bg-amber-400"
              : "bg-orange-400"
          )}
          style={{ width: `${utilPct}%` }}
        />
      </div>

      {/* Legend */}
      <div className="flex flex-wrap gap-4 text-xs text-muted-foreground">
        {[
          { color: "bg-orange-400/20 border border-orange-400/40", label: "ใช้งานอยู่" },
          { color: "bg-amber-500/20 border border-amber-500/40", label: "Gateway (.1, .254)" },
          { color: "bg-muted/30 border border-border/50", label: "ว่าง" },
          { color: "bg-muted/20 border border-border/30", label: "Reserved (.0, .255)" },
        ].map((l) => (
          <span key={l.label} className="flex items-center gap-1.5">
            <span className={cn("inline-block h-3 w-3 rounded-sm", l.color)} />
            {l.label}
          </span>
        ))}
      </div>

      {/* Grid + Tooltip panel — แผงข้อมูล w-64 shrink-0 (256px) ไม่ยอมหด บวก grid ที่หดได้เต็มที่
          ก็ยังรวมกันแคบกว่า 320px ไม่พอ (ต้องการ 256+gap อย่างน้อย) มือถือจึงต้องวางซ้อนกันแทนเรียงข้าง */}
      <div className="flex flex-wrap gap-4">
        {/* 16×16 IP Grid — จำลอง patch panel จริง สีมาจาก --rk-* ตามธีมสว่าง/มืดของแอป เหมือน PortPanel */}
        <div className="relative min-w-0 flex-1 overflow-x-auto rounded-lg border p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.06),inset_0_-2px_6px_rgba(0,0,0,0.5),0_16px_30px_-18px_rgba(0,0,0,0.75)]" style={{ borderColor: "hsl(var(--rk-edge))", backgroundImage: "linear-gradient(180deg, hsl(var(--rk-chassis-1)), hsl(var(--rk-chassis-3)))" }}>
          {/* หมุดยึดมุมแผง */}
          <span className="absolute left-2 top-2 h-[5px] w-[5px] rounded-full shadow-[inset_0_0_0_0.5px_rgba(0,0,0,0.4)]" style={{ backgroundImage: ROOM.screw }} />
          <span className="absolute right-2 top-2 h-[5px] w-[5px] rounded-full shadow-[inset_0_0_0_0.5px_rgba(0,0,0,0.4)]" style={{ backgroundImage: ROOM.screw }} />
          <span className="absolute bottom-2 left-2 h-[5px] w-[5px] rounded-full shadow-[inset_0_0_0_0.5px_rgba(0,0,0,0.4)]" style={{ backgroundImage: ROOM.screw }} />
          <span className="absolute bottom-2 right-2 h-[5px] w-[5px] rounded-full shadow-[inset_0_0_0_0.5px_rgba(0,0,0,0.4)]" style={{ backgroundImage: ROOM.screw }} />

          <div
            className="grid min-w-[38rem] gap-[5px]"
            style={{
              gridTemplateColumns: "repeat(16, minmax(1.6rem, 1fr))",
            }}
          >
            {Array.from({ length: 256 }, (_, i) => {
              const entry = usedMap.get(i);
              const isUsed = !!entry && !RESERVED_OCTETS.has(i) && !GATEWAY_OCTETS.has(i);
              const isSelected = selectedOctet === i && isUsed;

              return (
                <button
                  key={i}
                  type="button"
                  disabled={!isUsed}
                  className={cn(
                    // สัดส่วนแจ็ค RJ45 (กว้างกว่าสูง) ไม่ใช่ช่องสี่เหลี่ยมจัตุรัสของตาราง
                    "relative flex h-7 items-center justify-center rounded-[3px] font-mono text-[10px] font-bold leading-none select-none",
                    getBlockStyle(i, isUsed),
                    isSelected && "ring-2 ring-primary ring-offset-1 ring-offset-[hsl(var(--rk-chassis-2))]"
                  )}
                  onClick={() => setSelectedOctet(isUsed ? (selectedOctet === i ? null : i) : selectedOctet)}
                  title={
                    GATEWAY_OCTETS.has(i)
                      ? `${activeSubnet}.${i} — Gateway`
                      : RESERVED_OCTETS.has(i)
                      ? `${activeSubnet}.${i} — Reserved`
                      : isUsed
                      ? `${activeSubnet}.${i} — ${entry.deviceName ?? entry.assetId} (คลิกดูรายละเอียด)`
                      : `${activeSubnet}.${i} — ว่าง`
                  }
                >
                  {/* ไฟ LED มุมบนขวาเหมือนแจ็คจริง — ตัวช่วยที่สองนอกจากความสว่างของตัวแจ็ค
                      สีเขียว = มีเครื่องต่ออยู่ · สีส้ม = Gateway ของวง */}
                  {(isUsed || GATEWAY_OCTETS.has(i)) && (
                    <span
                      aria-hidden="true"
                      className={cn(
                        "absolute -right-0.5 -top-0.5 h-[5px] w-[5px] rounded-full",
                        GATEWAY_OCTETS.has(i)
                          ? "bg-[hsl(var(--rk-led-warn))] shadow-[0_0_4px_1px_hsl(var(--rk-led-warn)/0.75)]"
                          : "bg-[hsl(var(--rk-led-ok))] shadow-[0_0_4px_1px_hsl(var(--rk-led-ok)/0.75)]"
                      )}
                    />
                  )}
                  {i}
                </button>
              );
            })}
          </div>

          {/* X-axis hint */}
          <div className="mt-2 flex items-center justify-between px-0.5">
            <span className="text-2xs text-muted-foreground/70">.0</span>
            <span className="text-2xs text-muted-foreground/70">← last octet →</span>
            <span className="text-2xs text-muted-foreground/70">.255</span>
          </div>
        </div>

        {/* Info Panel */}
        <div className="w-64 shrink-0 rounded-xl border border-border bg-card p-4">
          {selectedEntry ? (
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-2xs font-semibold uppercase tracking-widest text-muted-foreground">
                    IP Address
                  </p>
                  <p className="mt-0.5 font-mono text-sm font-bold text-primary">
                    {selectedEntry.ip}
                  </p>
                </div>
                <button
                  onClick={() => setSelectedOctet(null)}
                  className="rounded-md p-1 text-muted-foreground/50 transition-colors hover:bg-muted hover:text-foreground"
                  title="ปิด"
                >
                  ✕
                </button>
              </div>
              <div className="h-px bg-border" />
              {[
                { label: "Asset ID", value: selectedEntry.assetId },
                { label: "อาคาร", value: selectedEntry.siteName },
                { label: "อุปกรณ์", value: selectedEntry.deviceName },
                { label: "ประเภท", value: selectedEntry.category },
                {
                  label: "รุ่น",
                  value: [selectedEntry.brand, selectedEntry.itemType]
                    .filter(Boolean)
                    .join(" ") || null,
                },
                { label: "แผนก", value: selectedEntry.dept },
              ].map(
                ({ label, value }) =>
                  value && (
                    <div key={label}>
                      <p className="text-2xs text-muted-foreground">{label}</p>
                      <p className="mt-0.5 text-xs font-medium text-foreground">
                        {value}
                      </p>
                    </div>
                  )
              )}
              <div className="h-px bg-border" />
              <Link
                href={`/assets/item/${selectedEntry.assetId}`}
                className="block rounded-lg border border-primary/30 bg-primary/10 px-3 py-2 text-center text-xs font-medium text-primary transition-all hover:bg-primary/15"
              >
                ดูรายละเอียด →
              </Link>
            </div>
          ) : (
            <div className="flex h-full flex-col items-center justify-center text-center">
              <Network className="mb-2 h-8 w-8 text-muted-foreground/25" />
              <p className="text-xs text-muted-foreground/50">
                คลิกที่ IP ซึ่งใช้งานอยู่
                <br />
                เพื่อดูรายละเอียด
              </p>
            </div>
          )}
        </div>
      </div>

      {/* IP List Table — แบ่งหน้า ไม่งั้นวงที่ใช้เต็มจะยาวเป็นร้อยแถวจนหน้าเลื่อนไม่จบ */}
      <div className="rounded-xl border border-border bg-card">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-3">
          <h3 className="font-manrope text-sm font-semibold text-foreground">
            รายการ IP ที่ใช้งาน — {activeSubnet}.0/24
          </h3>
          <span className="text-2xs tabular-nums text-muted-foreground">
            {sortedIps.length === 0
              ? "ไม่มีรายการ"
              : `แสดง ${listStart + 1}–${listStart + pagedIps.length} จาก ${sortedIps.length} รายการ`}
          </span>
        </div>
        <div className="divide-y divide-border">
          {sortedIps.length === 0 ? (
            <p className="px-5 py-4 text-sm text-muted-foreground">ไม่มีอุปกรณ์ใน subnet นี้</p>
          ) : (
            pagedIps.map((entry) => (
                <Link
                  key={entry.assetId}
                  href={`/assets/item/${entry.assetId}`}
                  className="flex items-center gap-4 px-5 py-3 text-sm transition-colors hover:bg-foreground/[0.02]"
                >
                  {/* w-36 + w-28 เดิม (144+112px) กิน 2 คอลัมน์คงที่บวก padding/gap ของแถวนี้
                      รวมกันเกิน 320px อยู่แล้วก่อนถึงคอลัมน์ชื่ออุปกรณ์ด้วยซ้ำ — มือถือจึงย่อความกว้างลง */}
                  <span className="w-20 shrink-0 font-mono text-xs font-semibold text-primary sm:w-36">
                    {entry.ip}
                  </span>
                  <span className="w-16 shrink-0 truncate text-xs text-muted-foreground sm:w-28">
                    {entry.assetId}
                  </span>
                  <span className="flex-1 truncate text-xs text-foreground">
                    {entry.deviceName ?? "—"}
                    {isCombined && (
                      <span className="ml-2 inline-flex items-center gap-0.5 rounded bg-[hsl(var(--rk-hud-accent)/0.1)] px-1.5 py-0.5 align-middle text-2xs font-medium text-[hsl(var(--rk-hud-accent))]">
                        <Building2 className="h-2.5 w-2.5" />{entry.siteName}
                      </span>
                    )}
                  </span>
                  <span className="hidden w-32 shrink-0 truncate text-right text-xs text-muted-foreground sm:block">
                    {entry.category}
                  </span>
                  <span className="hidden w-40 shrink-0 truncate text-right text-xs text-muted-foreground lg:block">
                    {entry.dept ?? "—"}
                  </span>
                </Link>
              ))
          )}
        </div>

        {listTotalPages > 1 && (
          <div className="flex items-center justify-between gap-2 border-t border-border px-5 py-2.5">
            <button
              type="button"
              disabled={clampedListPage === 1}
              onClick={() => setListPage(clampedListPage - 1)}
              className="rounded-lg border border-border px-2.5 py-1 text-2xs font-medium text-muted-foreground transition-colors hover:text-foreground disabled:opacity-40 disabled:hover:text-muted-foreground"
            >
              ‹ ก่อนหน้า
            </button>
            <span className="text-2xs tabular-nums text-muted-foreground">หน้า {clampedListPage} / {listTotalPages}</span>
            <button
              type="button"
              disabled={clampedListPage === listTotalPages}
              onClick={() => setListPage(clampedListPage + 1)}
              className="rounded-lg border border-border px-2.5 py-1 text-2xs font-medium text-muted-foreground transition-colors hover:text-foreground disabled:opacity-40 disabled:hover:text-muted-foreground"
            >
              ถัดไป ›
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
