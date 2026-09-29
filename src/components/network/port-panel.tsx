"use client";

import { useState, useEffect, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { X, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Combobox } from "@/components/ui/combobox";
import { Field } from "@/components/ui/field";
import { AssetPicker, assetHitWhere } from "@/components/assets/asset-picker";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { upsertNetworkPort, swapNetworkPortSlots } from "@/lib/actions/racks";
import { listPortRoomLabels } from "@/lib/actions/lookups";
import { ROOM, LED } from "@/lib/room-palette";
import type { NetworkPortStatus, NetworkPortMode } from "@prisma/client";

export type PortInfo = {
  portNumber: number;
  label: string | null;
  wallJack: string | null;
  roomLabel: string | null;
  connectedAssetId: number | null;
  connectedAssetLabel: string | null;
  status: NetworkPortStatus;
  portMode: NetworkPortMode | null;
  vlanIds: string | null;
  notes: string | null;
  slotIndex: number | null;
};

/** ตำแหน่งแสดงผลจริง — ถ้ายังไม่เคยลากปรับ (slotIndex เป็น null) ใช้ portNumber-1 แทน */
function resolvedSlot(p: PortInfo): number {
  return p.slotIndex ?? p.portNumber - 1;
}

function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

/** ทูลทิปพอร์ต — ให้ wall jack เป็นตัวหลัก (คำถามหน้างานคือ "สายนี้ไปไหน" ไม่ใช่ห้อง) */
function jackTooltip(portLabel: string, cell: PortInfo): string {
  if (cell.wallJack && cell.roomLabel) return `${portLabel}: ${cell.wallJack} (${cell.roomLabel})`;
  if (cell.wallJack) return `${portLabel}: ${cell.wallJack}`;
  if (cell.roomLabel) return `${portLabel}: ${cell.roomLabel}`;
  return portLabel;
}

/**
 * ช่อง RJ45 หนึ่งช่อง (ดีไซน์ 1b) — ทั้งคอลัมน์เป็นปุ่มเดียว เพื่อให้เป้ากดใหญ่พอ
 * แถวล่างพลิกแนวตั้ง (ตัวล็อกชี้ขึ้น) เหมือนเครื่องจริง โดยพลิกเฉพาะรูปช่อง ไม่พลิกตัวเลข
 *
 * เดิมนิยามซ้อนอยู่ใน PortPanel แล้วปิดคลุม selectedPort/togglePort/handleDrop จาก closure —
 * แผงมีได้ถึง 28 ช่อง ทุกครั้งที่ parent re-render (ลากสลับพอร์ต/เลือกพอร์ต) ทุกช่องจะ
 * unmount+remount ใหม่หมด ระหว่างลากค้าง state dragOver ของช่องอื่นที่ไม่เกี่ยวก็หลุดไปด้วย
 * ย้ายออกมาเป็น component ระดับโมดูล รับ active/onToggle/onDrop เป็น prop แทนการปิดคลุม
 */
function Jack({ cell, flipped = false, active, onToggle, onDrop }: {
  cell: PortInfo; flipped?: boolean; active: boolean; onToggle: () => void; onDrop: (sourcePortNumber: number) => void;
}) {
  const [dragOver, setDragOver] = useState(false);
  const led = LED_COLOR[cell.status];

  const leds = (
    <span aria-hidden="true" className="flex items-center gap-3.5">
      <span
        className="h-[5px] w-[5px] rounded-[1px]"
        style={{ background: led, boxShadow: LED_GLOW[cell.status] }}
      />
      <span className="h-[5px] w-[5px] rounded-[1px]" style={{ background: LED.off }} />
    </span>
  );
  const number = (
    <span className="font-mono text-[8px] font-semibold leading-none tabular-nums" style={{ color: cell.status === "empty" ? "hsl(var(--rk-chassis-ink-dim))" : "hsl(var(--rk-chassis-ink))" }}>
      {cell.portNumber}
      {/* เสีย/มีปัญหาต้องอ่านออกโดยไม่พึ่งสี — DESIGN.md §6 */}
      {cell.status === "faulty" && <span className="ml-0.5" style={{ color: "hsl(var(--rk-led-warn))" }}>!</span>}
    </span>
  );
  const jack = (
    <span
      aria-hidden="true"
      className="relative block h-[32px] w-[38px]"
      style={{ backgroundImage: ROOM.jackBody, clipPath: JACK_CLIP, transform: flipped ? "scaleY(-1)" : undefined }}
    >
      <span
        className="absolute left-[3px] top-[3px] block h-[26px] w-[32px]"
        style={{ backgroundImage: ROOM.jackHole, clipPath: JACK_CAVITY_CLIP }}
      />
      <span className="absolute left-[10px] top-[5px] block h-[7px] w-[18px] opacity-85" style={{ backgroundImage: GOLD_PINS }} />
    </span>
  );

  return (
    <button
      type="button"
      draggable
      onClick={onToggle}
      onDragStart={(e) => e.dataTransfer.setData("text/plain", String(cell.portNumber))}
      onDragOver={(e) => e.preventDefault()}
      onDragEnter={() => setDragOver(true)}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => { e.preventDefault(); setDragOver(false); onDrop(Number(e.dataTransfer.getData("text/plain"))); }}
      title={jackTooltip(`พอร์ต ${cell.portNumber}`, cell)}
      aria-label={`${jackTooltip(`พอร์ต ${cell.portNumber}`, cell)} — ${STATUS_LABEL[cell.status]}`}
      aria-pressed={active}
      className={`flex flex-col items-center gap-[2px] rounded-[5px] border px-[3px] py-[3px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 ${
        active ? "border-primary/70 bg-primary/10" : dragOver ? "border-primary bg-primary/10" : "border-transparent hover:border-violet/40 hover:bg-violet/[0.07]"
      }`}
    >
      {flipped ? <>{number}{jack}{leds}</> : <>{leds}{jack}{number}</>}
    </button>
  );
}

/** ช่อง SFP — กรงโลหะมีโมดูลสีเข้มอยู่ข้างใน (ดีไซน์ 1b) — เหตุผลที่ย้ายออกมาเหมือน Jack ข้างบน */
function SfpCage({ cell, active, onToggle, onDrop }: {
  cell: PortInfo; active: boolean; onToggle: () => void; onDrop: (sourcePortNumber: number) => void;
}) {
  const [dragOver, setDragOver] = useState(false);
  const led = LED_COLOR[cell.status];
  return (
    <button
      type="button"
      draggable
      onClick={onToggle}
      onDragStart={(e) => e.dataTransfer.setData("text/plain", String(cell.portNumber))}
      onDragOver={(e) => e.preventDefault()}
      onDragEnter={() => setDragOver(true)}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => { e.preventDefault(); setDragOver(false); onDrop(Number(e.dataTransfer.getData("text/plain"))); }}
      title={jackTooltip(`SFP ${cell.portNumber}`, cell)}
      aria-label={`${jackTooltip(`SFP ${cell.portNumber}`, cell)} — ${STATUS_LABEL[cell.status]}`}
      aria-pressed={active}
      className={`flex flex-col items-center gap-[3px] rounded-[5px] border px-[3px] py-[3px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 ${
        active ? "border-primary/70 bg-primary/10" : dragOver ? "border-primary bg-primary/10" : "border-transparent hover:border-violet/40 hover:bg-violet/[0.07]"
      }`}
    >
      <span aria-hidden="true" className="flex h-[30px] w-[52px] items-center justify-center rounded-[2px] shadow-[inset_0_0_0_2px_hsl(var(--rk-bezel-hi))]" style={{ backgroundImage: ROOM.bezel }}>
        <span className="block h-[18px] w-[42px] rounded-[1px] border shadow-[inset_0_2px_5px_rgba(0,0,0,0.9)]" style={{ borderColor: "hsl(var(--rk-chassis-3))", backgroundImage: "linear-gradient(180deg, hsl(var(--rk-recess-1)), hsl(var(--rk-recess-2)))" }} />
      </span>
      <span className="flex items-center gap-1.5">
        <span
          aria-hidden="true"
          className="h-[5px] w-[5px] rounded-[1px]"
          style={{ background: led, boxShadow: LED_GLOW[cell.status] }}
        />
        <span className="font-mono text-[8px] font-semibold leading-none tabular-nums" style={{ color: cell.status === "empty" ? "hsl(var(--rk-chassis-ink-dim))" : "hsl(var(--rk-chassis-ink))" }}>
          {cell.portNumber}
          {cell.status === "faulty" && <span className="ml-0.5" style={{ color: "hsl(var(--rk-led-warn))" }}>!</span>}
        </span>
      </span>
    </button>
  );
}


/**
 * สีไฟ LED บนหน้าปัดสวิตช์ (ดีไซน์ 1b) — มาจาก --rk-led-* ตามธีมสว่าง/มืดของแอป
 * ไฟ "ไม่ติด" ต้องเป็นสีตัวเครื่อง ไม่ใช่สีเทากลาง ๆ ไม่งั้นจะดูเหมือนไฟที่ติดจาง ๆ
 */
const LED_COLOR: Record<NetworkPortStatus, string> = {
  empty: LED.off,
  in_use: LED.ok,
  faulty: LED.warn,
};
// glow แยกจากสีตัวไฟ — ผ่าน --rk-glow-a จริง ไม่ใช่สีทึบเต็มแบบเดิม (เดิมไฟ "ติด" ในโหมดสว่าง
// ดูเป็นจุดสีทึบแบน ๆ ไม่เรือง เพราะ boxShadow ใช้สีเดียวกับตัวไฟตรง ๆ ไม่มี alpha เลย)
const LED_GLOW: Record<NetworkPortStatus, string> = {
  empty: LED.glow.off,
  in_use: LED.glow.ok,
  faulty: LED.glow.warn,
};

/** รูปทรงช่อง RJ45 จริง — ตัวล็อกอยู่ด้านล่างกลาง (ดีไซน์ 1b) */
const JACK_CLIP = "polygon(0 0, 38px 0, 38px 23px, 24px 23px, 24px 32px, 14px 32px, 14px 23px, 0 23px)";
const JACK_CAVITY_CLIP = "polygon(0 0, 32px 0, 32px 18px, 21px 18px, 21px 26px, 11px 26px, 11px 18px, 0 18px)";
const GOLD_PINS = ROOM.goldPins;

const STATUS_DOT: Record<NetworkPortStatus, string> = {
  empty: "bg-[hsl(var(--rk-led-idle))]",
  in_use: "bg-[hsl(var(--rk-led-ok))] shadow-[0_0_4px_1px_hsl(var(--rk-led-ok)/0.7)]",
  faulty: "bg-[hsl(var(--rk-led-err))] shadow-[0_0_4px_1px_hsl(var(--rk-led-err)/0.7)]",
};
const STATUS_LABEL: Record<NetworkPortStatus, string> = { empty: "ว่าง", in_use: "ใช้งานอยู่", faulty: "เสีย/มีปัญหา" };

const STATUS_BADGE: Record<NetworkPortStatus, string> = {
  empty: "border-border bg-muted/40 text-muted-foreground",
  in_use: "border-primary/40 bg-primary/15 text-primary",
  faulty: "border-destructive/40 bg-destructive/15 text-destructive",
};

const PORT_MODE_LABEL: Record<NetworkPortMode, string> = { access: "Access", trunk: "Trunk", uplink: "Uplink", other: "อื่นๆ" };
const PORT_MODE_BADGE: Record<NetworkPortMode, string> = {
  access: "border-violet/40 bg-violet/15 text-violet",
  trunk: "border-violet/40 bg-violet/15 text-violet",
  uplink: "border-warm/40 bg-warm/15 text-warm",
  other: "border-border bg-muted/40 text-muted-foreground",
};

// พรีเซ็ตให้ตรงกับสวิตช์ที่ใช้จริงในองค์กร (Ruijie RG-NBS3100-24GT4SFP = 24 Gigabit + 4 SFP)
const PORT_PRESETS = [
  { total: 24, sfp: 0, label: "24 พอร์ต" },
  { total: 28, sfp: 4, label: "24 + 4 SFP" },
  { total: 48, sfp: 0, label: "48 พอร์ต" },
  { total: 52, sfp: 4, label: "48 + 4 SFP" },
];

export function PortPanel({
  switchAssetId, switchLabel, portCount, ports,
}: {
  switchAssetId: number; switchLabel: string; portCount: number; ports: PortInfo[];
}) {
  const router = useRouter();
  // คลิกพอร์ต = ดูข้อมูล (ไม่ใช่แก้ทันที) · กดปุ่มแก้ไขถึงจะเข้าโหมดกรอก · คลิกพอร์ตเดิมซ้ำ = ยกเลิกเลือก
  const [selectedPort, setSelectedPort] = useState<number | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const togglePort = (n: number) => {
    setIsEditing(false);
    setSelectedPort((prev) => (prev === n ? null : n));
  };
  const preset = PORT_PRESETS.find((p) => p.total >= portCount) ?? PORT_PRESETS[PORT_PRESETS.length - 1];
  const [selectedPreset, setSelectedPreset] = useState(preset);
  const [pending, start] = useTransition();

  const byNumber = new Map(ports.map((p) => [p.portNumber, p]));
  const cells = Array.from({ length: selectedPreset.total }, (_, i) => i + 1).map((n) => byNumber.get(n) ?? {
    portNumber: n, label: null, wallJack: null, roomLabel: null, connectedAssetId: null, connectedAssetLabel: null,
    status: "empty" as NetworkPortStatus, portMode: null, vlanIds: null, notes: null, slotIndex: null,
  });

  const selected = selectedPort != null ? cells.find((c) => c.portNumber === selectedPort) ?? null : null;
  const gigabitCount = selectedPreset.total - selectedPreset.sfp;
  // เรียงตาม "ตำแหน่งแสดงผล" (slotIndex ที่ลากปรับได้) ไม่ใช่ portNumber ตรงๆ — รูปทรง
  // Gigabit/SFP เป็นสมบัติของ "ตำแหน่งทางกายภาพ" ไม่ใช่ของ portNumber จึงตัดตามตำแหน่งหลังเรียงแล้ว
  const slotOrder = [...cells].sort((a, b) => resolvedSlot(a) - resolvedSlot(b));
  const gigabitCells = slotOrder.slice(0, gigabitCount);
  const sfpCells = slotOrder.slice(gigabitCount);

  /**
   * เลย์เอาต์ตามหน้าเครื่องจริง (Ruijie RG-NBS3100-24GT4SFP-P)
   *
   * พอร์ตเรียงเป็น "คู่คอลัมน์" ไม่ใช่สองแถวยาว — แต่ละคอลัมน์มีสองช่อง
   * บน = เลขคี่ · ล่าง = เลขคู่ แล้วไล่คู่ไปทางขวา (1/2, 3/4, 5/6, …)
   * จากนั้นรวมเป็นบล็อกละ 6 คอลัมน์ (12 พอร์ต) เว้นช่องว่างระหว่างบล็อก
   *
   * สำคัญ: ต้องตรงกับของจริง เพราะคนใช้หน้านี้ยืนอยู่หน้าตู้แล้วเทียบกับเครื่อง
   * ถ้าเรียงไม่เหมือน ต้องแปลงตำแหน่งในหัวทุกครั้ง ซึ่งพลาดง่ายตอนไล่หาสาย
   */
  const portPairs: (typeof gigabitCells)[] = [];
  for (let i = 0; i < gigabitCells.length; i += 2) portPairs.push(gigabitCells.slice(i, i + 2));
  // จัดกลุ่มละ 2 คู่คอลัมน์ (4 พอร์ต) ตามจังหวะของดีไซน์ 1b
  const portGroups = chunk(portPairs, 2);

  function handleDrop(targetPortNumber: number, sourcePortNumber: number) {
    if (sourcePortNumber === targetPortNumber) return;
    start(async () => {
      const r = await swapNetworkPortSlots({ switchAssetId, portNumberA: sourcePortNumber, portNumberB: targetPortNumber });
      if (r.success) { router.refresh(); } else toast.error(r.error ?? "สลับตำแหน่งไม่สำเร็จ");
    });
  }


  return (
    <Card>
      {/* จอแคบ: ปุ่มเลือกจำนวนพอร์ต 4 ปุ่มเบียดหัวข้อจนชื่อสวิตช์ถูกบีบเหลือบรรทัดละคำ
          ให้หัวข้ออยู่บรรทัดบน ปุ่มตกลงมาข้างล่างได้ */}
      <CardHeader className="flex-col items-start gap-2 space-y-0 pb-3 sm:flex-row sm:items-center sm:justify-between">
        <CardTitle className="text-sm">ผังพอร์ต — {switchLabel}</CardTitle>
        <div className="flex flex-wrap gap-1 text-2xs">
          {PORT_PRESETS.map((p) => (
            <button key={p.total} type="button" onClick={() => setSelectedPreset(p)}
              className={`rounded-md border px-2 py-0.5 font-medium ${selectedPreset.total === p.total ? "border-primary/50 bg-primary/10 text-primary" : "border-border text-muted-foreground hover:text-foreground"}`}>
              {p.label}
            </button>
          ))}
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* คำอธิบายสีต้องตรงกับไฟบนหน้าปัดจริง ๆ ไม่ใช่ชุดสีอื่น — ดึงจาก LED_COLOR ที่เดียวกัน */}
        <div className="flex flex-wrap gap-3 text-2xs text-muted-foreground">
          {(Object.keys(STATUS_LABEL) as NetworkPortStatus[]).map((k) => (
            <span key={k} className="flex items-center gap-1">
              <span
                className="h-[6px] w-[6px] rounded-[1px]"
                style={{ background: LED_COLOR[k], boxShadow: LED_GLOW[k] }}
              />
              {STATUS_LABEL[k]}
              {k === "faulty" && <span style={{ color: "hsl(var(--rk-led-warn))" }}>(มี ! กำกับ)</span>}
            </span>
          ))}
          <span className="text-muted-foreground">· ลากพอร์ตสลับตำแหน่งได้ ถ้าไม่ตรงกับเครื่องจริง</span>
        </div>

        {/* หน้าปัดสวิตช์ 1U ตามดีไซน์ 1b — ตัวเครื่องสีดำด้าน หูยึดแร็คสองข้าง
            สีวัสดุมาจาก --rk-* จำลองวัตถุจริงแต่ตามธีมสว่าง/มืดของแอป (หน้านี้อยู่ใน .room-scope อยู่แล้ว)
            ไฟ LED "ไม่กระพริบ" โดยตั้งใจ — ระบบเก็บแค่ผังการเชื่อมต่อ ไม่ได้อ่านทราฟฟิกจริง
            ไฟวิ่งจะเป็นการอ้างสิ่งที่ไม่มีข้อมูลรองรับ */}
        <div className="overflow-x-auto py-2">
          <div className="flex w-max items-stretch overflow-hidden rounded-[5px] shadow-[0_22px_34px_-18px_rgba(0,0,0,0.75)]" style={{ backgroundImage: "linear-gradient(180deg, hsl(var(--rk-chassis-4)), hsl(var(--rk-chassis-3)) 45%, hsl(var(--rk-chassis-2)) 60%, hsl(var(--rk-chassis-1)))" }}>
            {/* หูยึดแร็ค 19 นิ้ว ฝั่งซ้าย */}
            <div aria-hidden="true" className="flex w-[50px] shrink-0 flex-col items-center justify-between border-r py-3" style={{ borderColor: "hsl(var(--rk-edge) / 0.6)", backgroundImage: ROOM.bezel }}>
              <span className="h-[14px] w-[14px] rounded-full shadow-[inset_0_1px_2px_rgba(0,0,0,0.9),0_1px_0_rgba(255,255,255,0.08)]" style={{ backgroundImage: ROOM.screw }} />
              <span className="h-[14px] w-[14px] rounded-full shadow-[inset_0_1px_2px_rgba(0,0,0,0.9),0_1px_0_rgba(255,255,255,0.08)]" style={{ backgroundImage: ROOM.screw }} />
            </div>

            <div className="flex flex-1 items-center gap-5 px-[18px] py-[14px]" style={{ backgroundImage: "linear-gradient(180deg, hsl(var(--rk-chassis-1)), hsl(var(--rk-chassis-2)) 55%, hsl(var(--rk-chassis-3)))" }}>
              {/* แผ่นป้ายหัวเครื่อง — ชื่อองค์กรกับชื่ออุปกรณ์ในระบบเรา ไม่ใส่โลโก้/รุ่นของผู้ผลิต
                  ไฟ PWR/SYS/ALM เป็นส่วนตกแต่งให้จำเครื่องได้ ไม่ได้ผูกกับข้อมูลจริง จึง aria-hidden */}
              <div aria-hidden="true" className="flex shrink-0 flex-col gap-[7px] border-r pr-4" style={{ borderColor: "hsl(var(--rk-edge) / 0.2)" }}>
                <span className="text-[13px] font-semibold tracking-[0.16em]" style={{ color: "hsl(var(--rk-chassis-ink))" }}>SEMED</span>
                <span className="max-w-[9rem] truncate font-mono text-[9px] font-medium tracking-[0.1em]" style={{ color: "hsl(var(--rk-chassis-ink-dim))" }}>
                  {switchLabel.split("·").pop()?.trim() || switchLabel}
                </span>
                <span className="mt-0.5 flex gap-2.5">
                  {([["PWR", LED.ok], ["SYS", LED.ok], ["ALM", LED.off]] as const).map(([t, c]) => (
                    <span key={t} className="flex flex-col items-center gap-[3px]">
                      <span className="h-[7px] w-[7px] rounded-full" style={{ background: c, boxShadow: c === LED.off ? "none" : `0 0 8px ${c}` }} />
                      <span className="font-mono text-[6.5px] font-semibold tracking-[0.08em]" style={{ color: "hsl(var(--rk-chassis-ink-dim))" }}>{t}</span>
                    </span>
                  ))}
                </span>
              </div>

              {/* พอร์ต Gigabit — คู่คอลัมน์ (บน=เลขคี่ ล่าง=เลขคู่) จัดกลุ่มละ 4 พอร์ต ในเบ้าจมลงไปในแผ่นหน้า */}
              <div className="flex gap-3.5 rounded-[4px] px-3 py-[9px] shadow-[inset_0_2px_6px_rgba(0,0,0,0.9)]" style={{ backgroundImage: "linear-gradient(180deg, hsl(var(--rk-recess-1)), hsl(var(--rk-recess-2)))" }}>
                {portGroups.map((group, gi) => (
                  <div key={gi} className="flex flex-col items-center gap-1">
                    <div className="flex gap-[5px]">
                      {group.map((pair, pi) => pair[0] && (
                        <Jack key={`t${pi}`} cell={pair[0]} active={selectedPort === pair[0].portNumber}
                          onToggle={() => togglePort(pair[0]!.portNumber)} onDrop={(src) => handleDrop(pair[0]!.portNumber, src)} />
                      ))}
                    </div>
                    <div className="flex gap-[5px]">
                      {group.map((pair, pi) => pair[1] && (
                        <Jack key={`b${pi}`} cell={pair[1]} flipped active={selectedPort === pair[1].portNumber}
                          onToggle={() => togglePort(pair[1]!.portNumber)} onDrop={(src) => handleDrop(pair[1]!.portNumber, src)} />
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              {sfpCells.length > 0 && (
                <div className="flex flex-col items-center gap-[5px] rounded-[4px] px-3 py-2 shadow-[inset_0_2px_6px_rgba(0,0,0,0.9)]" style={{ backgroundImage: "linear-gradient(180deg, hsl(var(--rk-recess-1)), hsl(var(--rk-recess-2)))" }}>
                  <span className="font-mono text-[7px] font-semibold tracking-[0.14em]" style={{ color: "hsl(var(--rk-chassis-ink-dim))" }}>
                    SFP · {sfpCells[0].portNumber}-{sfpCells[sfpCells.length - 1].portNumber}
                  </span>
                  <span className="flex gap-[7px]">
                    {sfpCells.map((c) => (
                      <SfpCage key={c.portNumber} cell={c} active={selectedPort === c.portNumber}
                        onToggle={() => togglePort(c.portNumber)} onDrop={(src) => handleDrop(c.portNumber, src)} />
                    ))}
                  </span>
                </div>
              )}

              {/* ช่องระบายอากาศเติมพื้นที่ที่เหลือของแผ่นหน้า */}
              <span
                aria-hidden="true"
                className="h-[44px] min-w-[3rem] flex-1 rounded-[3px] opacity-90 shadow-[inset_0_1px_3px_rgba(0,0,0,0.8)]"
                style={{ backgroundImage: "repeating-linear-gradient(90deg, hsl(var(--rk-recess-1)) 0 2px, hsl(var(--rk-chassis-3)) 2px 6px)" }}
              />
            </div>

            <div aria-hidden="true" className="flex w-[50px] shrink-0 flex-col items-center justify-between border-l py-3" style={{ borderColor: "hsl(var(--rk-edge) / 0.6)", backgroundImage: ROOM.bezel }}>
              <span className="h-[14px] w-[14px] rounded-full shadow-[inset_0_1px_2px_rgba(0,0,0,0.9),0_1px_0_rgba(255,255,255,0.08)]" style={{ backgroundImage: ROOM.screw }} />
              <span className="h-[14px] w-[14px] rounded-full shadow-[inset_0_1px_2px_rgba(0,0,0,0.9),0_1px_0_rgba(255,255,255,0.08)]" style={{ backgroundImage: ROOM.screw }} />
            </div>
          </div>
        </div>

        {/* เลือกพอร์ตแล้ว → แสดงข้อมูลพอร์ตนั้นอย่างเดียว การแก้ไขต้องกดปุ่มแยก
            เพราะคลิกพอร์ตเพื่อ "ดูว่าสายนี้ไปไหน" เกิดบ่อยกว่าการแก้ผังหลายเท่า
            เปิดฟอร์มกรอกทันทีทุกครั้งจึงขวางงานหลัก และเสี่ยงแก้ข้อมูลโดยไม่ได้ตั้งใจ */}
        {selected && !isEditing && (
          <div className="space-y-3 rounded-xl border border-border bg-foreground/[0.02] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold text-foreground">
                พอร์ตที่ {selected.portNumber}
                <span className="ml-2 text-2xs font-normal text-muted-foreground">
                  ({resolvedSlot(selected) >= gigabitCount ? "SFP" : "Gigabit RJ45"})
                </span>
              </p>
              <div className="flex items-center gap-2">
                <Button size="sm" variant="outline" onClick={() => setIsEditing(true)}>
                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" /> แก้ไข
                </Button>
                <button type="button" onClick={() => setSelectedPort(null)} aria-label={`ปิดข้อมูลพอร์ตที่ ${selected.portNumber}`}
                  className="rounded-lg p-1 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
              <PortFact label="สถานะ">
                <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-2xs font-medium", STATUS_BADGE[selected.status])}>
                  <span className={cn("h-1.5 w-1.5 rounded-full", STATUS_DOT[selected.status])} />
                  {STATUS_LABEL[selected.status]}
                </span>
              </PortFact>
              <PortFact label="ป้ายกำกับพอร์ต">{selected.label}</PortFact>
              <PortFact label="Wall Jack">{selected.wallJack}</PortFact>
              <PortFact label="ห้อง / สถานที่">{selected.roomLabel}</PortFact>
              <PortFact label="เครื่องปลายทาง">
                {selected.connectedAssetLabel ?? <span className="text-muted-foreground">—</span>}
              </PortFact>
              <PortFact label="โหมด / VLAN">
                {selected.portMode || selected.vlanIds ? (
                  <span className="flex flex-wrap items-center gap-1.5">
                    {selected.portMode && (
                      <span className={cn("rounded-full border px-2 py-0.5 text-2xs font-medium", PORT_MODE_BADGE[selected.portMode])}>
                        {PORT_MODE_LABEL[selected.portMode]}
                      </span>
                    )}
                    {selected.vlanIds && <span className="font-mono text-xs">VLAN {selected.vlanIds}</span>}
                  </span>
                ) : null}
              </PortFact>
              <div className="sm:col-span-2">
                <PortFact label="หมายเหตุ">{selected.notes}</PortFact>
              </div>
            </dl>
          </div>
        )}

        {selected && isEditing && (
          <div className="space-y-3 rounded-xl border border-primary/30 bg-primary/[0.04] p-4">
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold text-foreground">
                แก้ไขพอร์ตที่ {selected.portNumber}
                <span className="ml-2 text-2xs font-normal text-muted-foreground">
                  ({resolvedSlot(selected) >= gigabitCount ? "SFP" : "Gigabit RJ45"})
                </span>
              </p>
              <button type="button" onClick={() => setIsEditing(false)} aria-label="ยกเลิกการแก้ไข"
                className="rounded-lg p-1 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <PortEditForm
              key={selected.portNumber}
              port={selected}
              pending={pending}
              onSave={(values) => {
                start(async () => {
                  const r = await upsertNetworkPort({ switchAssetId, portNumber: selected.portNumber, ...values });
                  // บันทึกแล้วกลับไปโหมดดู ไม่ปิดทิ้ง — ผู้ใช้จะได้เห็นผลของสิ่งที่เพิ่งบันทึก
                  if (r.success) { toast.success("บันทึกแล้ว"); setIsEditing(false); router.refresh(); }
                  else toast.error(r.error ?? "ผิดพลาด");
                });
              }}
            />
          </div>
        )}

        {/* ตารางทั้งหมด — โผล่เมื่อไม่ได้เลือกพอร์ตไหนอยู่ (กดพอร์ตเดิมซ้ำเพื่อกลับมาหน้านี้) */}
        {!selected && (
        /* overflow-auto (ไม่ใช่แค่ -y) — 7 คอลัมน์ล้นจอมือถือแน่นอน sticky ยังทำงานปกติ ไม่ว่าจะ scroll แนวไหน */
        <div className="max-h-80 overflow-auto rounded-lg border border-border">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="sticky top-0 bg-card text-xs text-muted-foreground">
              <tr className="text-left">
                <th className="py-1.5 pl-3 pr-2">#</th>
                <th className="py-1.5 pr-2">ป้ายกำกับ</th>
                <th className="py-1.5 pr-2">Wall Jack</th>
                <th className="py-1.5 pr-2">ห้อง/สถานที่</th>
                <th className="py-1.5 pr-2">เครื่องปลายทาง</th>
                <th className="py-1.5 pr-2">โหมด / VLAN</th>
                <th className="py-1.5 pr-3">สถานะ</th>
              </tr>
            </thead>
            <tbody>
              {cells.map((c) => (
                <tr
                  key={c.portNumber}
                  onClick={() => togglePort(c.portNumber)}
                  className="cursor-pointer border-t border-border/50 hover:bg-muted/40"
                >
                  <td className="py-1.5 pl-3 pr-2 tabular-nums text-muted-foreground">{c.portNumber}</td>
                  <td className="py-1.5 pr-2">{c.label ?? "-"}</td>
                  <td className="py-1.5 pr-2">{c.wallJack ?? "-"}</td>
                  <td className="py-1.5 pr-2">{c.roomLabel ?? "-"}</td>
                  <td className="py-1.5 pr-2 text-muted-foreground">{c.connectedAssetLabel ?? "-"}</td>
                  <td className="py-1.5 pr-2">
                    {c.portMode ? (
                      <span className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-2xs ${PORT_MODE_BADGE[c.portMode]}`}>
                        {PORT_MODE_LABEL[c.portMode]}{c.vlanIds ? ` · VLAN ${c.vlanIds}` : ""}
                      </span>
                    ) : "-"}
                  </td>
                  <td className="py-1.5 pr-3">
                    <span className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-2xs ${STATUS_BADGE[c.status]}`}>
                      <span className={`h-1.5 w-1.5 rounded-full ${STATUS_DOT[c.status]}`} />
                      {STATUS_LABEL[c.status]}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        )}
      </CardContent>
    </Card>
  );
}

/** ช่องข้อมูลพอร์ตในโหมดดู — ค่าว่างต้องขึ้น "—" ไม่ใช่ปล่อยว่างจนอ่านไม่ออกว่าคือไม่มีข้อมูลหรือหลุด */
function PortFact({ label, children }: { label: string; children: React.ReactNode }) {
  const empty = children === null || children === undefined || children === "";
  return (
    <div className="min-w-0">
      <dt className="text-2xs uppercase tracking-wide text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 break-words text-sm text-foreground">
        {empty ? <span className="text-muted-foreground">—</span> : children}
      </dd>
    </div>
  );
}

function PortEditForm({ port, pending, onSave }: {
  port: PortInfo; pending: boolean;
  onSave: (v: { label: string | null; wallJack: string | null; roomLabel: string | null; connectedAssetId: number | null; status: NetworkPortStatus; portMode: NetworkPortMode | null; vlanIds: string | null; notes: string | null }) => void;
}) {
  const [label, setLabel] = useState(port.label ?? "");
  const [wallJack, setWallJack] = useState(port.wallJack ?? "");
  const [roomLabel, setRoomLabel] = useState(port.roomLabel ?? "");
  const [status, setStatus] = useState<NetworkPortStatus>(port.status);
  const [portMode, setPortMode] = useState<NetworkPortMode | "">(port.portMode ?? "");
  const [vlanIds, setVlanIds] = useState(port.vlanIds ?? "");
  const [notes, setNotes] = useState(port.notes ?? "");
  // เครื่องปลายทาง: เลือกผ่าน AssetPicker กลาง — เก็บป้ายที่จะแสดงไว้คู่กับ id (ค่าเดิมมาจาก port,
  // ค่าใหม่มาจากแถวที่เลือก ซึ่งมีสถานที่/แผนกให้ยืนยันว่าถูกเครื่อง)
  const [connected, setConnected] = useState<{ id: number; text: string; where?: string } | null>(
    port.connectedAssetId != null ? { id: port.connectedAssetId, text: port.connectedAssetLabel ?? String(port.connectedAssetId) } : null
  );
  const connectedAssetId = connected?.id ?? null;
  const [roomLabels, setRoomLabels] = useState<string[]>([]);
  useEffect(() => { listPortRoomLabels().then(setRoomLabels).catch(() => {}); }, []);

  return (
    <div className="grid gap-3">
      <div className="grid grid-cols-2 gap-3">
        <Field label="ป้ายกำกับพอร์ต" hint="ไม่บังคับ"><Input value={label} onChange={(e) => setLabel(e.target.value)} /></Field>
        <Field label="สถานะ">
          <Select value={status} onChange={(e) => setStatus(e.target.value as NetworkPortStatus)}>
            <option value="empty">ว่าง</option>
            <option value="in_use">ใช้งานอยู่</option>
            <option value="faulty">เสีย/มีปัญหา</option>
          </Select>
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Wall Jack" hint="เช่น ห้องตรวจ 3"><Input value={wallJack} onChange={(e) => setWallJack(e.target.value)} /></Field>
        <Field label="ห้อง/สถานที่" hint="ไม่บังคับ"><Combobox value={roomLabel} onChange={setRoomLabel} options={roomLabels} placeholder="เลือก/พิมพ์ห้อง" /></Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="โหมดพอร์ต" hint="ไม่บังคับ">
          <Select value={portMode} onChange={(e) => setPortMode(e.target.value as NetworkPortMode | "")}>
            <option value="">ไม่ระบุ</option>
            <option value="access">Access</option>
            <option value="trunk">Trunk</option>
            <option value="uplink">Uplink</option>
            <option value="other">อื่นๆ</option>
          </Select>
        </Field>
        <Field label="VLAN ID" hint={portMode === "trunk" ? "คั่นด้วยจุลภาค เช่น 10,20,30" : "เช่น 20"}>
          <Input value={vlanIds} onChange={(e) => setVlanIds(e.target.value)} />
        </Field>
      </div>
      <Field label="เครื่องปลายทาง" hint={connected ? undefined : "ค้นหา Asset ID, ชื่อ, สถานที่, แผนก — ไม่บังคับ"}>
        {connected ? (
          <div className="flex items-start gap-2 rounded-xl border border-primary/30 bg-primary/5 px-3 py-2">
            <div className="min-w-0 flex-1">
              <p className="text-xs text-foreground">{connected.text}</p>
              {connected.where && <p className="mt-0.5 text-2xs text-muted-foreground">{connected.where}</p>}
            </div>
            <button type="button" onClick={() => setConnected(null)} className="tap-target shrink-0 text-xs text-muted-foreground hover:text-foreground">เปลี่ยน/เอาออก</button>
          </div>
        ) : (
          <AssetPicker onPick={(a) => setConnected({ id: a.id, text: `${a.assetId} · ${a.label}`, where: assetHitWhere(a) })} />
        )}
      </Field>
      <Field label="หมายเหตุ" hint="ไม่บังคับ"><Input value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
      <div className="flex justify-end gap-2">
        <Button
          variant="primary" size="sm" loading={pending}
          onClick={() => onSave({
            label: label || null, wallJack: wallJack || null, roomLabel: roomLabel || null, connectedAssetId,
            status, portMode: portMode || null, vlanIds: vlanIds || null, notes: notes || null,
          })}
        >
          บันทึก
        </Button>
      </div>
    </div>
  );
}
