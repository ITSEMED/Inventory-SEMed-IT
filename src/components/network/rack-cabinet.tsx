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

function glowColor(summary: RackCabinetItem["portSummary"]) {
  const total = summary.in_use + summary.empty + summary.faulty;
  if (total === 0) return { ring: "shadow-[0_0_18px_2px_rgba(113,113,122,0.35)]", dot: "bg-zinc-500" };
  const faultyRatio = summary.faulty / total;
  if (faultyRatio > 0.15) return { ring: "shadow-[0_0_18px_2px_rgba(239,68,68,0.45)]", dot: "bg-red-500" };
  if (summary.faulty > 0) return { ring: "shadow-[0_0_18px_2px_rgba(245,158,11,0.4)]", dot: "bg-amber-400" };
  return { ring: "shadow-[0_0_18px_2px_rgba(52,211,153,0.4)]", dot: "bg-emerald-400" };
}

/** ตู้ Rack วาดเป็นภาพมุมหน้าตรง เหมือนยืนอยู่ในห้องเซิร์ฟเวอร์ — สีเข้มคงที่ไม่ผูกกับ light/dark theme */
export function RackCabinet({ rack, onDelete }: { rack: RackCabinetItem; onDelete: (e: React.MouseEvent) => void }) {
  const height = Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, rack.totalU * PX_PER_U));
  const glow = glowColor(rack.portSummary);
  const totalPorts = rack.portSummary.in_use + rack.portSummary.empty + rack.portSummary.faulty;
  const usedPct = totalPorts > 0 ? Math.round((rack.portSummary.in_use / totalPorts) * 100) : 0;

  return (
    <Link href={`/network/racks/${rack.id}`} className="group relative shrink-0" style={{ width: CABINET_WIDTH }}>
      <button
        type="button"
        onClick={onDelete}
        aria-label={`ลบตู้ ${rack.name}`}
        className="absolute -top-2 right-1 z-10 rounded p-1 text-zinc-500 opacity-0 transition-opacity hover:text-red-400 group-hover:opacity-100"
      >
        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
      </button>

      {/* ตัวตู้ */}
      <div
        className={`relative overflow-hidden rounded-md border border-zinc-700 bg-gradient-to-b from-zinc-700 via-zinc-800 to-zinc-950 transition-transform group-hover:-translate-y-1 ${glow.ring}`}
        style={{ height }}
      >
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
                className="absolute inset-x-0 rounded-[2px] bg-zinc-400/70"
                style={{ bottom: `${bottomPct}%`, height: `${Math.max(heightPct, 2)}%` }}
              />
            );
          })}
        </div>

        {/* สถานะไฟบนตู้ */}
        <div className="absolute right-2 top-2 flex items-center gap-1">
          <span className={`h-1.5 w-1.5 rounded-full ${glow.dot}`} />
        </div>

        {/* ป้ายชื่อฐานตู้ */}
        <div className="absolute inset-x-1.5 bottom-1.5 rounded-sm border border-black/40 bg-zinc-900/90 px-1.5 py-1 shadow-inner">
          <p className="truncate text-[10px] font-semibold text-zinc-200">{rack.name}</p>
          <p className="truncate text-[9px] text-zinc-500">{rack.totalU}U · {rack.deviceCount} ชิ้น</p>
        </div>
      </div>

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

export function RackAisleEmpty() {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-border p-16 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10">
        <Server className="h-6 w-6 text-primary" />
      </div>
      <p className="font-manrope text-sm font-semibold text-foreground">ยังไม่มีตู้ Rack</p>
      <p className="max-w-md text-xs text-muted-foreground">เพิ่มตู้ Rack แล้ววางอุปกรณ์ (สวิตช์/เซิร์ฟเวอร์) ลงไปตามตำแหน่ง U จริง</p>
    </div>
  );
}
