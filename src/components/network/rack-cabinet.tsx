"use client";

import Link from "next/link";
import { Server, Trash2, Network } from "lucide-react";

export type RackCabinetItem = {
  id: number; name: string; siteId: number; siteName: string; totalU: number; location: string | null;
  deviceCount: number; portSummary: { in_use: number; empty: number; faulty: number };
  devices: { startU: number; heightU: number }[];
};

const CABINET_WIDTH = 128; // px
const MIN_HEIGHT = 160; // px
const MAX_HEIGHT = 420; // px
const PX_PER_U = 6;

/**
 * พื้นหลังห้องเซิร์ฟเวอร์ — ใช้ร่วมกันระหว่างทางเดินที่มีตู้ กับสถานะว่าง และหน้ารายละเอียดตู้
 * เพื่อให้เดินเข้าออกระหว่างหน้าแล้วรู้สึกว่าเป็นห้องเดียวกัน ไม่ใช่คนละที่
 *
 * ไฟทำงานสีส้มโซเดียมสาดจากมุมซ้ายบน + แสงเขียวจาง ๆ จากไฟสถานะอุปกรณ์ฝั่งขวา
 * แล้วไล่ลงพื้นห้องสีเกือบดำ
 */
export const ROOM_BG =
  "radial-gradient(ellipse 60% 40% at 30% 0%, rgba(255,138,61,0.10), transparent 60%)," +
  "radial-gradient(ellipse 50% 35% at 80% 10%, rgba(61,220,151,0.06), transparent 60%)," +
  "linear-gradient(180deg, #0b0c10, #07070a 75%)";

/** ตัวตู้: หน้าบนสว่างแล้วไล่มืดลงล่าง เหมือนแสงจากเพดานตกกระทบขอบบนของแผ่นเหล็ก */
const CABINET_FACE =
  "linear-gradient(180deg, #565b66 0%, #2b2e35 12%, #16181d 60%, #0a0b0e 100%)";

/**
 * แผ่นหน้าอุปกรณ์ที่ติดตั้งในตู้ — โลหะพ่นสีอ่อนกว่าตัวตู้ จึงอ่านออกว่าเป็นของคนละชิ้น
 * ใช้ร่วมกับผัง U ในหน้ารายละเอียดตู้ (rack-elevation) ให้อุปกรณ์ตัวเดียวกันหน้าตาเหมือนกันทั้งสองหน้า
 * ⚠️ พื้นอ่อน = ข้อความบนแผ่นนี้ต้องเป็นสีเข้ม (#111318) ไม่ใช่ text-foreground ของธีม
 */
export const DEVICE_FACE = "linear-gradient(180deg, #8b909c, #4b4f58)";

function glowColor(summary: RackCabinetItem["portSummary"]) {
  const total = summary.in_use + summary.empty + summary.faulty;
  if (total === 0)
    return { ring: "shadow-[0_0_18px_2px_rgba(113,113,122,0.35)]", dot: "bg-zinc-500", ledGlow: "shadow-[0_0_6px_2px_rgba(113,113,122,0.6)]", pool: "rgba(113,113,122,0.35)" };
  const faultyRatio = summary.faulty / total;
  if (faultyRatio > 0.15)
    return { ring: "shadow-[0_0_18px_2px_rgba(239,74,74,0.45)]", dot: "bg-[#ef4a4a]", ledGlow: "shadow-[0_0_6px_2px_rgba(239,74,74,0.7)]", pool: "rgba(239,74,74,0.4)" };
  if (summary.faulty > 0)
    return { ring: "shadow-[0_0_18px_2px_rgba(242,181,68,0.4)]", dot: "bg-[#f2b544]", ledGlow: "shadow-[0_0_6px_2px_rgba(242,181,68,0.7)]", pool: "rgba(242,181,68,0.35)" };
  return { ring: "shadow-[0_0_18px_2px_rgba(61,220,151,0.4)]", dot: "bg-[#3ddc97]", ledGlow: "shadow-[0_0_6px_2px_rgba(61,220,151,0.7)]", pool: "rgba(61,220,151,0.3)" };
}

/** ตู้ Rack วาดเป็นภาพมุมหน้าตรง เหมือนยืนอยู่ในห้องเซิร์ฟเวอร์ — สีเข้มคงที่ไม่ผูกกับ light/dark theme */
export function RackCabinet({ rack, onDelete }: { rack: RackCabinetItem; onDelete: (e: React.MouseEvent) => void }) {
  const height = Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, rack.totalU * PX_PER_U));
  const glow = glowColor(rack.portSummary);
  const totalPorts = rack.portSummary.in_use + rack.portSummary.empty + rack.portSummary.faulty;
  const usedPct = totalPorts > 0 ? Math.round((rack.portSummary.in_use / totalPorts) * 100) : 0;

  return (
    <Link href={`/network/racks/${rack.id}`} className="group relative shrink-0" style={{ width: CABINET_WIDTH }}>
      {/* สายแพตช์เคเบิลห้อยจากรางเคเบิลด้านบน — สีส้มโซเดียมเหมือนไฟทำงานในห้องเซิร์ฟเวอร์ */}
      <div className="absolute -top-5 left-1/2 h-5 w-px -translate-x-1/2 bg-gradient-to-b from-orange-400/80 to-orange-400/10" />

      <button
        type="button"
        onClick={(e) => { e.preventDefault(); e.stopPropagation(); onDelete(e); }}
        aria-label={`ลบตู้ ${rack.name}`}
        className="absolute -top-2 right-1 z-10 rounded p-1 text-zinc-500 opacity-0 transition-opacity hover:text-red-400 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500/50 group-hover:opacity-100"
      >
        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
      </button>

      {/* ตัวตู้ */}
      <div
        className={`relative overflow-hidden rounded-md border border-black shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_14px_22px_-12px_rgba(0,0,0,0.7)] transition-transform group-hover:-translate-y-1 ${glow.ring}`}
        style={{ height, background: CABINET_FACE }}
      >
        {/* พื้นผิวขัดเงาแบบโลหะ — เส้นละเอียดแนวนอนให้ความรู้สึกแผ่นเหล็ก */}
        <div
          className="pointer-events-none absolute inset-0 opacity-40 mix-blend-overlay"
          style={{ backgroundImage: "repeating-linear-gradient(180deg, rgba(255,255,255,0.05) 0px, rgba(255,255,255,0.05) 1px, transparent 1px, transparent 2px)" }}
        />

        {/* ราง/รูน็อตด้านข้าง */}
        <div className="absolute inset-y-0 left-1 w-1 bg-[radial-gradient(circle,rgba(0,0,0,0.6)_1px,transparent_1.2px)] bg-[length:100%_8px] opacity-70" />
        <div className="absolute inset-y-0 right-1 w-1 bg-[radial-gradient(circle,rgba(0,0,0,0.6)_1px,transparent_1.2px)] bg-[length:100%_8px] opacity-70" />

        {/* ช่องระบายอากาศด้านบน */}
        <div className="absolute inset-x-3 top-2 space-y-[3px]">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-[2px] rounded-full bg-black/40" />
          ))}
        </div>

        {/* ผัง U mini — แถบทึบตามตำแหน่งอุปกรณ์จริง นับจากล่างขึ้นบน */}
        <div className="absolute inset-x-3 bottom-9 top-9">
          {rack.devices.map((d, i) => {
            const bottomPct = ((d.startU - 1) / rack.totalU) * 100;
            const heightPct = (d.heightU / rack.totalU) * 100;
            return (
              <div
                key={i}
                className="absolute inset-x-0 rounded-[2px] shadow-[0_1px_2px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.15)]"
                style={{ bottom: `${bottomPct}%`, height: `${Math.max(heightPct, 2)}%`, background: DEVICE_FACE }}
              />
            );
          })}
        </div>

        {/* ไฟสถานะบนตู้ — เรืองออกมาจากตัวมันเอง ไม่ใช่จุดสีแบน ๆ */}
        <div className="absolute right-2 top-2 flex items-center gap-1">
          <span className={`h-1.5 w-1.5 rounded-full ${glow.dot} ${glow.ledGlow}`} />
        </div>

        {/* ป้ายชื่อฐานตู้ */}
        <div className="absolute inset-x-1.5 bottom-1.5 rounded-sm border border-black/40 bg-zinc-900/90 px-1.5 py-1 shadow-inner">
          <p className="truncate text-[10px] font-semibold text-zinc-200">{rack.name}</p>
          <p className="truncate text-[9px] text-zinc-500">{rack.totalU}U · {rack.deviceCount} ชิ้น</p>
        </div>
      </div>

      {/* แอ่งแสงสะท้อนพื้น — เรืองสีเดียวกับสถานะไฟบนตู้ */}
      <div
        className="pointer-events-none absolute -bottom-2 left-2 right-2 h-4 rounded-[100%] opacity-60 blur-md transition-opacity group-hover:opacity-90"
        style={{ background: `radial-gradient(ellipse, ${glow.pool}, transparent 70%)` }}
      />

      {/* ข้อมูลใต้ตู้ */}
      <div className="mt-2 space-y-0.5 text-center">
        <p className="truncate text-2xs text-muted-foreground">{rack.siteName}{rack.location ? ` · ${rack.location}` : ""}</p>
        {totalPorts > 0 ? (
          <p className="flex items-center justify-center gap-1 text-2xs text-muted-foreground">
            <Network className="h-3 w-3" aria-hidden="true" /> {usedPct}% ใช้งาน
          </p>
        ) : (
          <p className="text-2xs text-muted-foreground/50">ยังไม่ตั้งค่าพอร์ต</p>
        )}
      </div>
    </Link>
  );
}

/** ห้องเซิร์ฟเวอร์ร้าง — พื้นหลังมืดเดียวกับตอนมีตู้ Rack เพื่อให้ไม่กระตุกตาตอนเพิ่มตู้แรก */
export function RackAisleEmpty() {
  return (
    <div className="relative overflow-hidden rounded-2xl border border-[#1b1d23] p-16" style={{ background: ROOM_BG }}>
      <div className="relative z-10 flex flex-col items-center justify-center gap-3 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-orange-400/30 bg-orange-400/10 shadow-[0_0_18px_-2px_rgba(251,146,60,0.35)]">
          <Server className="h-6 w-6 text-orange-400" />
        </div>
        <p className="font-manrope text-sm font-semibold text-zinc-100">ยังไม่มีตู้ Rack</p>
        <p className="max-w-md text-xs text-zinc-500">เพิ่มตู้ Rack แล้ววางอุปกรณ์ (สวิตช์/เซิร์ฟเวอร์) ลงไปตามตำแหน่ง U จริง</p>
      </div>
      {/* พื้นห้อง — เส้นเดียวกับตอนมีตู้ */}
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 h-10 border-t border-zinc-700/60"
        style={{
          background:
            "repeating-linear-gradient(90deg, rgba(255,255,255,0.03) 0px, rgba(255,255,255,0.03) 1px, transparent 1px, transparent 40px)," +
            "linear-gradient(to bottom, rgba(24,24,27,0.4), rgba(9,9,11,0.9))",
        }}
      />
    </div>
  );
}
