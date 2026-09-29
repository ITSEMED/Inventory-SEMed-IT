"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Network, Building2, Pencil, Plus, Check, X, Layers, Copy, ChevronRight } from "lucide-react";
import { ScrollRow } from "@/components/ui/scroll-row";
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
      // เพิ่มด่วนจากหน้านี้ตั้งใจให้เป็น "สาขา" เท่านั้น (ตรงกับ default ของ schema) — ถ้าจะเพิ่ม
      // "อาคาร" ใหม่ ให้ไปที่ /settings/sites ซึ่งมี selector ประเภทให้เลือกครบ
      const r = await createSite(code, name, "branch");
      if (r.success) { toast.success("เพิ่มอาคาร/คลินิกแล้ว"); setMode(null); setCode(""); setName(""); router.refresh(); } else toast.error(r.error ?? "ผิดพลาด");
    });
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      {mode === null && (
        <>
          {active && (
            <button onClick={() => { setName(active.name); setMode("rename"); }}
              className="inline-flex min-w-0 max-w-full items-center gap-1 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground max-sm:min-h-11">
              <Pencil className="h-3 w-3 shrink-0" /> <span className="truncate">แก้ชื่อ “{active.name}”</span>
            </button>
          )}
          <button onClick={() => { setCode(""); setName(""); setMode("add"); }}
            className="inline-flex items-center gap-1 rounded-lg border border-primary/30 bg-primary/10 px-2.5 py-1.5 text-xs font-medium text-primary hover:bg-primary/15 max-sm:min-h-11">
            <Plus className="h-3 w-3" /> เพิ่มอาคาร/คลินิก
          </button>
        </>
      )}
      {mode === "rename" && (
        <div className="flex w-full items-center gap-1.5 sm:w-auto">
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") doRename(); if (e.key === "Escape") setMode(null); }}
            aria-label="ชื่ออาคาร/คลินิก" className="h-11 min-w-0 flex-1 rounded-lg sm:h-8 sm:w-56 sm:flex-none border border-border bg-background px-2.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary/50" />
          <button onClick={doRename} disabled={pending} aria-label="บันทึก" className="grid place-items-center rounded-lg bg-primary/15 p-1.5 text-primary hover:bg-primary/25 max-sm:size-11"><Check className="h-3.5 w-3.5" /></button>
          <button onClick={() => setMode(null)} aria-label="ยกเลิก" className="grid place-items-center rounded-lg p-1.5 text-muted-foreground hover:bg-muted max-sm:size-11"><X className="h-3.5 w-3.5" /></button>
        </div>
      )}
      {mode === "add" && (
        <div className="flex w-full flex-wrap items-center gap-1.5 sm:w-auto sm:flex-nowrap">
          <input autoFocus value={code} onChange={(e) => setCode(e.target.value)} placeholder="รหัส เช่น LKB"
            aria-label="รหัส" className="h-11 w-24 rounded-lg sm:h-8 border border-border bg-background px-2.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary/50" />
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="ชื่อคลินิก/อาคาร"
            onKeyDown={(e) => { if (e.key === "Enter") doAdd(); if (e.key === "Escape") setMode(null); }}
            aria-label="ชื่อคลินิก/อาคาร" className="h-11 min-w-0 flex-1 rounded-lg sm:h-8 sm:w-52 sm:flex-none border border-border bg-background px-2.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary/50" />
          <button onClick={doAdd} disabled={pending || !code.trim() || !name.trim()} aria-label="บันทึก" className="grid place-items-center rounded-lg bg-primary/15 p-1.5 text-primary hover:bg-primary/25 disabled:opacity-40 max-sm:size-11"><Check className="h-3.5 w-3.5" /></button>
          <button onClick={() => setMode(null)} aria-label="ยกเลิก" className="grid place-items-center rounded-lg p-1.5 text-muted-foreground hover:bg-muted max-sm:size-11"><X className="h-3.5 w-3.5" /></button>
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
            className="rounded-xl border border-warm/30 bg-warm/10 px-4 py-2 text-sm font-medium text-warm transition-all hover:bg-warm/12"
          >
            อุปกรณ์เครือข่าย
          </Link>
          <Link
            href="/assets/ap"
            className="rounded-xl border border-warm/30 bg-warm/10 px-4 py-2 text-sm font-medium text-warm transition-all hover:bg-warm/12"
          >
            Access Point
          </Link>
          <Link
            href="/assets/access-control"
            className="rounded-xl border border-warm/30 bg-warm/10 px-4 py-2 text-sm font-medium text-warm transition-all hover:bg-warm/12"
          >
            ระบบเข้าออก
          </Link>
        </div>
      </div>
    );
  }

  const isCombined = selectedSite === ALL_KEY;

  // ช่วง IP ว่างที่แจกได้ (.2–.253 — .1/.254 เป็น Gateway, .0/.255 จองไว้) — งานที่ทำบนมือถือบ่อยที่สุด
  // ของหน้านี้คือ "หา IP ว่างให้เครื่องใหม่" ผังแจ็ค 256 ช่องตอบคำถามนี้ได้ช้าบนจอแคบ จึงสรุปเป็นช่วงให้อ่านตรง ๆ
  const freeRanges: Array<[number, number]> = [];
  for (let i = 2; i <= 253; i++) {
    if (usedMap.has(i)) continue;
    const last = freeRanges[freeRanges.length - 1];
    if (last && last[1] === i - 1) last[1] = i;
    else freeRanges.push([i, i]);
  }
  const firstFree = freeRanges[0]?.[0] ?? null;
  const copyFirstFree = async () => {
    if (firstFree === null) return;
    const ip = `${activeSubnet}.${firstFree}`;
    try {
      await navigator.clipboard.writeText(ip);
      toast.success(`คัดลอก ${ip} แล้ว`);
    } catch {
      toast.error(`คัดลอกไม่ได้ — IP ว่างตัวแรกคือ ${ip}`);
    }
  };

  // สีตัวอย่างต้องตรงกับแจ็คจริง (getBlockStyle) — เดิมทุกช่องเป็นสีส้มเหมือนกันหมด อ่านแยกไม่ออก
  const LEGEND = [
    { swatch: "bg-[hsl(var(--rk-dev-hi))]", label: "ใช้งานอยู่" },
    { swatch: "bg-[hsl(var(--rk-jackused-hi))]", label: "Gateway (.1, .254)" },
    { swatch: "bg-[hsl(var(--rk-jackfree-lo))] opacity-60", label: "ว่าง" },
    { swatch: "bg-[hsl(var(--rk-jackoff-lo)/0.5)]", label: "Reserved (.0, .255)" },
  ];

  return (
    <div className="flex flex-col gap-5">
      {/* Site Manager — บนมือถือย้ายไปท้ายหน้า: แก้ชื่อ/เพิ่มอาคารนาน ๆ ทำที ไม่ควรกินพื้นที่จอแรก */}
      <div className="flex flex-wrap items-center justify-between gap-3 max-sm:order-last max-sm:border-t max-sm:border-border max-sm:pt-4">
        <p className="text-xs text-muted-foreground">
          <span className="sm:hidden">จัดการอาคาร/คลินิก · </span>
          {isCombined ? "รวม IP ทุกอาคาร/คลินิกในวงเดียวกัน" : "แยกตามอาคาร/คลินิก"}
        </p>
        <SiteManager siteRecords={siteRecords} activeSiteName={currentSite?.siteName ?? ""} />
      </div>

      {/* Site Selector — มือถือเป็นแถวปัดข้าง (ชิปชื่อยาวซ้อนกันหลายบรรทัดกินจอแรกไปครึ่งหนึ่ง) */}
      {sites.length > 1 && (
        <div className="border-b border-border pb-4">
          <ScrollRow label="เลือกอาคาร/คลินิก" activeKey={selectedSite} edge="page" innerClassName="flex gap-2 sm:flex-wrap">
            {sites.map((s) => (
              <button
                key={s.siteKey}
                type="button"
                aria-pressed={selectedSite === s.siteKey}
                onClick={() => {
                  setSelectedSite(s.siteKey); setListPage(1);
                  setSelectedSubnet(s.subnets[0]?.subnet ?? "");
                  setSelectedOctet(null);
                }}
                className={cn(
                  "flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border px-3.5 py-2 text-xs font-semibold font-manrope transition-all max-sm:min-h-11",
                  selectedSite === s.siteKey
                    ? "border-warm/50 bg-warm/12 text-warm shadow-sm"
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
                    selectedSite === s.siteKey ? "bg-warm/12 text-warm" : "bg-muted text-muted-foreground"
                  )}
                >
                  {s.count}
                </span>
              </button>
            ))}
          </ScrollRow>
        </div>
      )}

      {/* Subnet Selector */}
      <div className="flex flex-wrap gap-2">
        {subnets.map((s) => (
          <button
            key={s.subnet}
            type="button"
            aria-pressed={activeSubnet === s.subnet}
            onClick={() => {
              setSelectedSubnet(s.subnet); setListPage(1);
              setSelectedOctet(null);
            }}
            className={cn(
              "rounded-xl border px-3 py-1.5 text-xs font-medium font-manrope transition-all max-sm:min-h-11",
              activeSubnet === s.subnet
                ? "border-warm/40 bg-warm/12 text-warm"
                : "border-border bg-card text-muted-foreground hover:border-border/80 hover:bg-foreground/[0.04] hover:text-foreground"
            )}
          >
            {s.subnet}.0/24
            <span
              className={cn(
                "ml-1.5 rounded-md px-1 py-0.5 text-2xs tabular-nums",
                activeSubnet === s.subnet
                  ? "bg-warm/12 text-warm"
                  : "bg-muted text-muted-foreground"
              )}
            >
              {s.ips.length}
            </span>
          </button>
        ))}
      </div>

      {/* Stats Bar — มือถือตัดการ์ด Subnet (ชิปด้านบนบอกอยู่แล้ว) เหลือ 3 ตัวเลขแถวเดียว */}
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 sm:gap-3">
        {[
          { label: "Subnet", value: `${activeSubnet}.0/24`, mono: true, desktopOnly: true },
          { label: "ใช้งานอยู่", value: usedCount.toString(), accent: "text-warm" },
          { label: "ว่าง", value: freeCount.toString(), accent: "text-primary" },
          {
            label: "Utilization",
            value: `${utilPct}%`,
            accent:
              utilPct >= 80
                ? "text-destructive"
                : utilPct >= 60
                ? "text-warm"
                : "text-primary",
          },
        ].map((stat) => (
          <div
            key={stat.label}
            className={cn(
              "min-w-0 rounded-xl border border-border bg-card px-3 py-2.5 sm:px-4 sm:py-3",
              stat.desktopOnly && "hidden sm:block"
            )}
          >
            <p className="truncate text-xs text-muted-foreground">{stat.label}</p>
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
            utilPct >= 80 ? "bg-destructive" : "bg-warm"
          )}
          style={{ width: `${utilPct}%` }}
        />
      </div>

      {/* IP ว่าง — ช่วงที่แจกได้ + ปุ่มคัดลอกตัวแรก */}
      <div className="rounded-xl border border-border bg-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-manrope text-sm font-semibold text-foreground">IP ว่างที่แจกได้</h3>
          {firstFree !== null && (
            <button
              type="button"
              onClick={copyFirstFree}
              className="inline-flex items-center gap-1.5 rounded-lg border border-primary/30 bg-primary/10 px-3 py-1.5 text-xs font-medium text-primary hover:bg-primary/15 max-sm:min-h-11"
            >
              <Copy className="h-3.5 w-3.5" />
              คัดลอก <span className="font-mono">{activeSubnet}.{firstFree}</span>
            </button>
          )}
        </div>
        {freeRanges.length === 0 ? (
          <p className="mt-2 text-sm text-destructive">วงนี้เต็มแล้ว ไม่มี IP ว่าง</p>
        ) : (
          <p className="mt-2 font-mono text-xs leading-relaxed text-muted-foreground">
            {freeRanges.map(([a, b], idx) => (
              <span key={a}>
                <span className="text-foreground">.{a}{a !== b && `–${b}`}</span>
                {idx < freeRanges.length - 1 && ", "}
              </span>
            ))}
          </p>
        )}
      </div>

      {/* Legend */}
      <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
        {LEGEND.map((l) => (
          <span key={l.label} className="flex items-center gap-1.5">
            <span className={cn("inline-block h-3 w-3 rounded-sm", l.swatch)} />
            {l.label}
          </span>
        ))}
      </div>

      {/* มือถือ: ผังภาพรวม 16×16 พอดีจอ ไม่มีเลข ไม่ต้องปัดข้าง — ช่องกว้าง ~18px เล็กเกินจะกดแม่น
          จึงเป็นภาพอย่างเดียว ดูรายละเอียด/กดเข้าเครื่องจากรายการด้านล่างแทน (เดิมเป็นกริด 608px
          ต้องปัดข้างในกล่อง แจ็ค 28px ชิดกัน และกดแล้วแผงรายละเอียดโผล่ใต้กริดพ้นจอ มองไม่เห็นว่าเกิดอะไรขึ้น) */}
      <div
        className="rounded-lg border p-3 sm:hidden"
        style={{ borderColor: "hsl(var(--rk-edge))", backgroundImage: "linear-gradient(180deg, hsl(var(--rk-chassis-1)), hsl(var(--rk-chassis-3)))" }}
      >
        <p className="sr-only">
          ผังวง {activeSubnet}.0/24: ใช้งานอยู่ {usedCount} จาก 254 — รายชื่อเครื่องอยู่ในรายการด้านล่าง
        </p>
        <div aria-hidden="true" className="grid gap-[3px]" style={{ gridTemplateColumns: "repeat(16, minmax(0, 1fr))" }}>
          {Array.from({ length: 256 }, (_, i) => {
            const isUsed = usedMap.has(i) && !RESERVED_OCTETS.has(i) && !GATEWAY_OCTETS.has(i);
            return (
              <span
                key={i}
                className={cn(
                  "aspect-square rounded-[2px]",
                  RESERVED_OCTETS.has(i)
                    ? "bg-[hsl(var(--rk-jackoff-lo)/0.5)]"
                    : GATEWAY_OCTETS.has(i)
                    ? "bg-[hsl(var(--rk-jackused-hi))]"
                    : isUsed
                    ? "bg-[hsl(var(--rk-dev-hi))]"
                    : "bg-[hsl(var(--rk-jackfree-lo))] opacity-60"
                )}
              />
            );
          })}
        </div>
        <div aria-hidden="true" className="mt-1.5 flex justify-between text-2xs text-muted-foreground">
          <span>.0</span><span>.255</span>
        </div>
      </div>

      {/* Grid + Tooltip panel — เฉพาะจอ ≥sm (มือถือใช้ผังภาพรวมด้านบน + รายการด้านล่างแทน) */}
      <div className="hidden flex-wrap gap-4 sm:flex">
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
                    "relative flex h-7 items-center justify-center rounded-[3px] font-mono text-[12px] font-bold leading-none select-none",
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
            <span className="text-2xs text-muted-foreground">.0</span>
            <span className="text-2xs text-muted-foreground">← last octet →</span>
            <span className="text-2xs text-muted-foreground">.255</span>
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
                  className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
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
              <p className="text-xs text-muted-foreground">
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
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3 sm:px-5">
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
                  className="flex items-center gap-3 px-4 py-3 text-sm transition-colors hover:bg-foreground/[0.02] max-sm:min-h-14 sm:gap-4 sm:px-5"
                >
                  {/* มือถือ: 2 บรรทัด (IP + ชื่อเครื่อง / รหัส · ประเภท · แผนก) — เดิมยัด IP กับรหัสอุปกรณ์
                      ในคอลัมน์ 80px+64px ติดกันจนอ่านเป็นก้อนเดียว ชื่อเครื่องถูกตัดเหลือไม่กี่ตัวอักษร */}
                  <span className="min-w-0 flex-1 sm:hidden">
                    <span className="flex items-baseline gap-2">
                      <span className="shrink-0 font-mono text-xs font-semibold text-primary">{entry.ip}</span>
                      <span className="truncate text-xs text-foreground">{entry.deviceName ?? "—"}</span>
                    </span>
                    <span className="mt-0.5 block truncate text-2xs text-muted-foreground">
                      {[entry.assetId, entry.category, entry.dept, isCombined ? entry.siteName : null].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                  <ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0 text-muted-foreground sm:hidden" />
                  <span className="hidden w-36 shrink-0 font-mono text-xs font-semibold text-primary sm:block">
                    {entry.ip}
                  </span>
                  <span className="hidden w-28 shrink-0 truncate text-xs text-muted-foreground sm:block">
                    {entry.assetId}
                  </span>
                  <span className="hidden flex-1 truncate text-xs text-foreground sm:block">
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
          <div className="flex items-center justify-between gap-2 border-t border-border px-4 py-2.5 sm:px-5">
            <button
              type="button"
              disabled={clampedListPage === 1}
              onClick={() => setListPage(clampedListPage - 1)}
              className="rounded-lg border border-border px-2.5 py-1 text-2xs font-medium text-muted-foreground transition-colors hover:text-foreground disabled:opacity-40 disabled:hover:text-muted-foreground max-sm:min-h-11 max-sm:px-4 max-sm:text-xs"
            >
              ‹ ก่อนหน้า
            </button>
            <span className="text-2xs tabular-nums text-muted-foreground">หน้า {clampedListPage} / {listTotalPages}</span>
            <button
              type="button"
              disabled={clampedListPage === listTotalPages}
              onClick={() => setListPage(clampedListPage + 1)}
              className="rounded-lg border border-border px-2.5 py-1 text-2xs font-medium text-muted-foreground transition-colors hover:text-foreground disabled:opacity-40 disabled:hover:text-muted-foreground max-sm:min-h-11 max-sm:px-4 max-sm:text-xs"
            >
              ถัดไป ›
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
