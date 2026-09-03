"use client";

import Link from "next/link";
import { Server, Trash2, Pencil, Network } from "lucide-react";
import { ROOM, LED } from "@/lib/room-palette";

export type RackCabinetItem = {
  id: number; name: string; siteId: number; siteName: string; totalU: number; location: string | null;
  notes: string | null;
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
 * ไฟทำงานสีอำพัน/ส้มสาดจากมุมซ้ายบน + แสงเขียวจาง ๆ จากไฟสถานะอุปกรณ์ฝั่งขวา
 * แล้วไล่ลงพื้นห้อง — สีมาจาก --rk-* ทั้งหมด (ตามธีมสว่าง/มืดของแอป) ดู src/lib/room-palette.ts
 */
export const ROOM_BG = ROOM.backdrop;

/** ตัวตู้: หน้าบนสว่างแล้วไล่มืดลงล่าง เหมือนแสงจากเพดานตกกระทบขอบบนของแผ่นเหล็ก */
const CABINET_FACE = ROOM.cabinetFace;

/**
 * แผ่นหน้าอุปกรณ์ที่ติดตั้งในตู้ — โลหะพ่นสีอ่อนกว่าตัวตู้ จึงอ่านออกว่าเป็นของคนละชิ้น
 * ใช้ร่วมกับผัง U ในหน้ารายละเอียดตู้ (rack-elevation) ให้อุปกรณ์ตัวเดียวกันหน้าตาเหมือนกันทั้งสองหน้า
 * ⚠️ พื้นอ่อน = ข้อความบนแผ่นนี้ต้องเป็นสีเข้ม (--rk-dev-ink) ไม่ใช่ text-foreground ของธีม
 */
export const DEVICE_FACE = ROOM.deviceFace;

function glowColor(summary: RackCabinetItem["portSummary"]) {
  const total = summary.in_use + summary.empty + summary.faulty;
  if (total === 0)
    return { ring: "shadow-[0_0_18px_2px_hsl(var(--rk-led-idle)/0.35)]", dot: "", dotStyle: { backgroundColor: LED.idle }, ledGlow: "shadow-[0_0_6px_2px_hsl(var(--rk-led-idle)/0.6)]", pool: "hsl(var(--rk-led-idle) / 0.35)" };
  const faultyRatio = summary.faulty / total;
  if (faultyRatio > 0.15)
    return { ring: "shadow-[0_0_18px_2px_hsl(var(--rk-led-err)/0.45)]", dot: "", dotStyle: { backgroundColor: LED.err }, ledGlow: "shadow-[0_0_6px_2px_hsl(var(--rk-led-err)/0.7)]", pool: "hsl(var(--rk-led-err) / 0.4)" };
  if (summary.faulty > 0)
    return { ring: "shadow-[0_0_18px_2px_hsl(var(--rk-led-warn)/0.4)]", dot: "", dotStyle: { backgroundColor: LED.warn }, ledGlow: "shadow-[0_0_6px_2px_hsl(var(--rk-led-warn)/0.7)]", pool: "hsl(var(--rk-led-warn) / 0.35)" };
  return { ring: "shadow-[0_0_18px_2px_hsl(var(--rk-led-ok)/0.4)]", dot: "", dotStyle: { backgroundColor: LED.ok }, ledGlow: "shadow-[0_0_6px_2px_hsl(var(--rk-led-ok)/0.7)]", pool: "hsl(var(--rk-led-ok) / 0.3)" };
}

/** ตู้ Rack วาดเป็นภาพมุมหน้าตรง เหมือนยืนอยู่ในห้องเซิร์ฟเวอร์ — สีวัสดุมาจาก --rk-* ตามธีมสว่าง/มืด */
export function RackCabinet({ rack, onEdit, onDelete }: { rack: RackCabinetItem; onEdit: (e: React.MouseEvent) => void; onDelete: (e: React.MouseEvent) => void }) {
  const height = Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, rack.totalU * PX_PER_U));
  const glow = glowColor(rack.portSummary);
  const totalPorts = rack.portSummary.in_use + rack.portSummary.empty + rack.portSummary.faulty;
  const usedPct = totalPorts > 0 ? Math.round((rack.portSummary.in_use / totalPorts) * 100) : 0;

  return (
    <Link href={`/network/racks/${rack.id}`} className="group relative shrink-0" style={{ width: CABINET_WIDTH }}>
      {/* สายแพตช์เคเบิลห้อยจากรางเคเบิลด้านบน — สีเดียวกับไฟทำงานในห้องเซิร์ฟเวอร์ (--primary) */}
      <div className="absolute -top-5 left-1/2 h-5 w-px -translate-x-1/2" style={{ background: "linear-gradient(180deg, hsl(var(--primary) / 0.8), hsl(var(--primary) / 0.1))" }} />

      <div className="absolute -top-2 right-1 z-10 flex items-center gap-0.5 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
        <button
          type="button"
          onClick={(e) => { e.preventDefault(); e.stopPropagation(); onEdit(e); }}
          aria-label={`แก้ไขตู้ ${rack.name}`}
          className="rounded p-1.5 text-muted-foreground hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
        >
          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={(e) => { e.preventDefault(); e.stopPropagation(); onDelete(e); }}
          aria-label={`ลบตู้ ${rack.name}`}
          className="rounded p-1.5 text-muted-foreground hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive/50"
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      {/* ตัวตู้ */}
      <div
        className={`relative overflow-hidden rounded-md border shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_14px_22px_-12px_rgba(0,0,0,0.7)] transition-transform group-hover:-translate-y-1 ${glow.ring}`}
        style={{ height, background: CABINET_FACE, borderColor: "hsl(var(--rk-edge))" }}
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
          <span className={`h-1.5 w-1.5 rounded-full ${glow.ledGlow}`} style={glow.dotStyle} />
        </div>

        {/* ป้ายชื่อฐานตู้ */}
        <div className="absolute inset-x-1.5 bottom-1.5 rounded-sm border px-1.5 py-1 shadow-inner" style={{ borderColor: "hsl(var(--rk-edge) / 0.4)", background: "hsl(var(--rk-recess-2) / 0.9)" }}>
          <p className="truncate text-[10px] font-semibold" style={{ color: "hsl(var(--rk-chassis-ink))" }}>{rack.name}</p>
          <p className="truncate text-[9px]" style={{ color: "hsl(var(--rk-chassis-ink-dim))" }}>{rack.totalU}U · {rack.deviceCount} ชิ้น</p>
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
          <p className="text-2xs text-muted-foreground">ยังไม่ตั้งค่าพอร์ต</p>
        )}
      </div>
    </Link>
  );
}

/** ห้องเซิร์ฟเวอร์ร้าง — พื้นหลังมืดเดียวกับตอนมีตู้ Rack เพื่อให้ไม่กระตุกตาตอนเพิ่มตู้แรก */
export function RackAisleEmpty() {
  return (
    <div className="relative overflow-hidden rounded-2xl border border-border p-16" style={{ background: ROOM_BG }}>
      <div className="relative z-10 flex flex-col items-center justify-center gap-3 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl border dark:shadow-[0_0_18px_-2px_hsl(var(--primary)/0.35)]" style={{ borderColor: "hsl(var(--primary) / 0.3)", backgroundColor: "hsl(var(--primary) / 0.1)" }}>
          <Server className="h-6 w-6" style={{ color: "hsl(var(--primary))" }} />
        </div>
        <p className="font-manrope text-sm font-semibold text-foreground">ยังไม่มีตู้ Rack</p>
        <p className="max-w-md text-xs text-muted-foreground">เพิ่มตู้ Rack แล้ววางอุปกรณ์ (สวิตช์/เซิร์ฟเวอร์) ลงไปตามตำแหน่ง U จริง</p>
      </div>
      {/* พื้นห้อง — เส้นเดียวกับตอนมีตู้ */}
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 h-10 border-t"
        style={{
          borderColor: "hsl(var(--rk-floor-line) / calc(var(--rk-floor-line-a) * 2))",
          background:
            "repeating-linear-gradient(90deg, hsl(var(--rk-floor-line) / var(--rk-floor-line-a)) 0px, hsl(var(--rk-floor-line) / var(--rk-floor-line-a)) 1px, transparent 1px, transparent 40px)," +
            "linear-gradient(to bottom, hsl(var(--rk-recess-2) / 0.4), hsl(var(--rk-backdrop) / 0.9))",
        }}
      />
    </div>
  );
}
