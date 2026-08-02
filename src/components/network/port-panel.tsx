"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { X, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Combobox } from "@/components/ui/combobox";
import { Field } from "@/components/ui/field";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { upsertNetworkPort, swapNetworkPortSlots } from "@/lib/actions/racks";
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

type AssetOption = { id: number; assetId: string; label: string };

const STATUS_DOT: Record<NetworkPortStatus, string> = {
  empty: "bg-zinc-500",
  in_use: "bg-emerald-400 shadow-[0_0_4px_1px_rgba(52,211,153,0.7)]",
  faulty: "bg-red-500 shadow-[0_0_4px_1px_rgba(239,68,68,0.7)]",
};
const STATUS_LABEL: Record<NetworkPortStatus, string> = { empty: "ว่าง", in_use: "ใช้งานอยู่", faulty: "เสีย/มีปัญหา" };

/**
 * ตัวแจ็คเอง — ช่องที่ยังไม่ได้ใช้เป็นโลหะเข้มกว่า มองแวบเดียวก็เห็นว่าฝั่งไหนว่าง
 * โดยไม่ต้องไล่อ่านจุดสถานะทีละดวง (จุดยังอยู่ ทำหน้าที่แยก "ใช้งาน" กับ "เสีย")
 */
const JACK_BODY: Record<NetworkPortStatus, string> = {
  empty: "bg-gradient-to-b from-[#4a4e58] to-[#2b2e35]",
  in_use: "bg-gradient-to-b from-[#8b909c] to-[#3f434c]",
  faulty: "bg-gradient-to-b from-[#8b909c] to-[#3f434c]",
};
const STATUS_BADGE: Record<NetworkPortStatus, string> = {
  empty: "border-border bg-muted/40 text-muted-foreground",
  in_use: "border-emerald-500/40 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
  faulty: "border-red-500/40 bg-red-500/15 text-red-500",
};

const PORT_MODE_LABEL: Record<NetworkPortMode, string> = { access: "Access", trunk: "Trunk", uplink: "Uplink", other: "อื่นๆ" };
const PORT_MODE_BADGE: Record<NetworkPortMode, string> = {
  access: "border-sky-500/40 bg-sky-500/15 text-sky-600 dark:text-sky-400",
  trunk: "border-violet-500/40 bg-violet-500/15 text-violet-600 dark:text-violet-400",
  uplink: "border-amber-500/40 bg-amber-500/15 text-amber-600 dark:text-amber-400",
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
  switchAssetId, switchLabel, portCount, ports, assets,
}: {
  switchAssetId: number; switchLabel: string; portCount: number; ports: PortInfo[]; assets: AssetOption[];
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
  const portBlocks = chunk(portPairs, 6);

  function handleDrop(targetPortNumber: number, sourcePortNumber: number) {
    if (sourcePortNumber === targetPortNumber) return;
    start(async () => {
      const r = await swapNetworkPortSlots({ switchAssetId, portNumberA: sourcePortNumber, portNumberB: targetPortNumber });
      if (r.success) { router.refresh(); } else toast.error(r.error ?? "สลับตำแหน่งไม่สำเร็จ");
    });
  }

  function Jack({ cell }: { cell: (typeof cells)[number] }) {
    const [dragOver, setDragOver] = useState(false);
    return (
      <button
        type="button"
        draggable
        onClick={() => togglePort(cell.portNumber)}
        onDragStart={(e) => e.dataTransfer.setData("text/plain", String(cell.portNumber))}
        onDragOver={(e) => e.preventDefault()}
        onDragEnter={() => setDragOver(true)}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => { e.preventDefault(); setDragOver(false); handleDrop(cell.portNumber, Number(e.dataTransfer.getData("text/plain"))); }}
        title={jackTooltip(`พอร์ต ${cell.portNumber}`, cell)}
        aria-label={`${jackTooltip(`พอร์ต ${cell.portNumber}`, cell)} — ${STATUS_LABEL[cell.status]}`}
        className={`relative flex h-8 w-9 items-center justify-center rounded-[3px] shadow-[0_1px_2px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.2)] transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 ${JACK_BODY[cell.status]} ${
          selectedPort === cell.portNumber ? "ring-2 ring-primary ring-offset-1 ring-offset-black" : ""
        } ${dragOver ? "ring-2 ring-primary" : ""}`}
      >
        <span className="absolute -right-1 -top-1 h-1.5 w-1.5 rounded-full">
          <span className={`block h-full w-full rounded-full ${STATUS_DOT[cell.status]}`} />
        </span>
        {/* ตัวเลขบนแจ็คเป็นสีเข้ม เพราะหน้าแจ็คเป็นโลหะสีอ่อน — ช่องว่างจะจางลงตามตัวแจ็ค */}
        <span className={`text-[10px] font-bold leading-none ${cell.status === "empty" ? "text-white/45" : "text-[#1c1d20]"}`}>
          {cell.portNumber}
        </span>
      </button>
    );
  }

  function SfpCage({ cell }: { cell: (typeof cells)[number] }) {
    const [dragOver, setDragOver] = useState(false);
    return (
      <button
        type="button"
        draggable
        onClick={() => togglePort(cell.portNumber)}
        onDragStart={(e) => e.dataTransfer.setData("text/plain", String(cell.portNumber))}
        onDragOver={(e) => e.preventDefault()}
        onDragEnter={() => setDragOver(true)}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => { e.preventDefault(); setDragOver(false); handleDrop(cell.portNumber, Number(e.dataTransfer.getData("text/plain"))); }}
        title={jackTooltip(`SFP ${cell.portNumber}`, cell)}
        aria-label={`${jackTooltip(`SFP ${cell.portNumber}`, cell)} — ${STATUS_LABEL[cell.status]}`}
        className={`relative flex h-8 w-12 items-center justify-center rounded-[3px] bg-gradient-to-b from-[#a35a2e] to-[#3f2a1a] shadow-[0_1px_2px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.15)] transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 ${
          selectedPort === cell.portNumber ? "ring-2 ring-primary ring-offset-1 ring-offset-black" : ""
        } ${dragOver ? "ring-2 ring-primary" : ""}`}
      >
        <span className="absolute -right-1 -top-1 h-1.5 w-1.5 rounded-full">
          <span className={`block h-full w-full rounded-full ${STATUS_DOT[cell.status]}`} />
        </span>
        {/* ช่อง SFP เป็นทองแดง ตัวเลขจึงเป็นสีครีมอ่อนให้อ่านออกบนพื้นเข้ม */}
        <span className="text-[10px] font-bold leading-none text-[#f4d9b8]">{cell.portNumber}</span>
      </button>
    );
  }

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between space-y-0 pb-3">
        <CardTitle className="text-sm">ผังพอร์ต — {switchLabel}</CardTitle>
        <div className="flex gap-1 text-2xs">
          {PORT_PRESETS.map((p) => (
            <button key={p.total} type="button" onClick={() => setSelectedPreset(p)}
              className={`rounded-md border px-2 py-0.5 font-medium ${selectedPreset.total === p.total ? "border-orange-400/50 bg-orange-400/10 text-orange-600 dark:text-orange-400" : "border-border text-muted-foreground hover:text-foreground"}`}>
              {p.label}
            </button>
          ))}
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap gap-3 text-2xs text-muted-foreground">
          {(Object.keys(STATUS_LABEL) as NetworkPortStatus[]).map((k) => (
            <span key={k} className="flex items-center gap-1"><span className={`h-2 w-2 rounded-full ${STATUS_DOT[k]}`} /> {STATUS_LABEL[k]}</span>
          ))}
          <span className="flex items-center gap-1"><span className="h-2 w-3 rounded-sm bg-gradient-to-b from-[#8b909c] to-[#3f434c]" /> Gigabit</span>
          <span className="flex items-center gap-1"><span className="h-2 w-3 rounded-sm bg-gradient-to-b from-[#a35a2e] to-[#3f2a1a]" /> SFP</span>
          <span className="text-muted-foreground/70">· ลากพอร์ตสลับตำแหน่งได้ ถ้าไม่ตรงกับเครื่องจริง</span>
        </div>

        {/* หน้าปัดสวิตช์จำลอง — เลียนแบบตัวเครื่องจริง (2 แถว x 12 จัดกลุ่มละ 6 + ช่อง SFP)
            สีเข้มคงที่ไม่ผูกกับโหมดสว่าง/มืดของแอป เพราะจำลองวัตถุจริง
            ไม่ใส่โลโก้/รุ่นของผู้ผลิต — ใช้ชื่ออุปกรณ์ในระบบแทน */}
        <div className="overflow-x-auto rounded-md border border-black bg-gradient-to-b from-[#3a3d47] to-[#101216] p-6 shadow-[inset_0_1px_0_rgba(255,255,255,0.06),inset_0_-2px_6px_rgba(0,0,0,0.5),0_16px_30px_-18px_rgba(0,0,0,0.75)]">
          {/* ขอบบนตัวเครื่อง: ช่องระบายอากาศ + หูยึดเข้าราค 19 นิ้ว */}
          <div className="mb-4 flex w-max items-center gap-3">
            <span className="flex h-5 w-3 shrink-0 items-center justify-center rounded-sm bg-gradient-to-b from-[#5b606b] to-[#2b2e35] shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]">
              <span className="h-1.5 w-1.5 rounded-full bg-[radial-gradient(circle_at_35%_35%,#dcdfe4,#6a6e77_70%)]" />
            </span>
            <span
              aria-hidden="true"
              className="h-3 flex-1 rounded-sm opacity-70"
              style={{ backgroundImage: "repeating-linear-gradient(90deg, rgba(0,0,0,0.55) 0 2px, transparent 2px 5px)" }}
            />
            <span className="flex h-5 w-3 shrink-0 items-center justify-center rounded-sm bg-gradient-to-b from-[#5b606b] to-[#2b2e35] shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]">
              <span className="h-1.5 w-1.5 rounded-full bg-[radial-gradient(circle_at_35%_35%,#dcdfe4,#6a6e77_70%)]" />
            </span>
          </div>

          <div className="flex w-max items-stretch gap-6">
            {/* หัวเครื่องฝั่งซ้าย — วางตามหน้าเครื่องจริง: ไฟ Status แล้วปุ่ม LED Mode / Reset
                เป็นส่วนตกแต่งให้จำเครื่องได้ ไม่ผูกข้อมูลจริงและกดไม่ได้ (aria-hidden) */}
            <div aria-hidden="true" className="flex shrink-0 flex-col items-center justify-center gap-2.5 self-stretch border-r border-white/10 pr-5">
              <div className="flex flex-col items-center gap-1">
                <span className="motion-safe:animate-pulse h-2 w-2 rounded-full bg-[#3ddc97] shadow-[0_0_7px_2px_rgba(61,220,151,0.75)]" />
                <span className="text-[6.5px] uppercase tracking-[0.1em] text-[#7d818c]">Status</span>
              </div>
              <div className="flex items-end gap-2">
                {["LED Mode", "Reset"].map((t) => (
                  <span key={t} className="flex flex-col items-center gap-1">
                    {/* ปุ่มกดจริงบนเครื่อง — วงกลมจมลงไปในแผ่นหน้า */}
                    <span className="h-2.5 w-2.5 rounded-full bg-[linear-gradient(180deg,#2b2e35,#16181d)] shadow-[inset_0_1px_2px_rgba(0,0,0,0.8),0_1px_0_rgba(255,255,255,0.08)]" />
                    <span className="text-[6px] uppercase tracking-[0.08em] text-[#7d818c]">{t}</span>
                  </span>
                ))}
              </div>
            </div>

            {/* พอร์ต Gigabit — คู่คอลัมน์ บล็อกละ 6 คอลัมน์ ตามหน้าเครื่องจริง */}
            <div className="flex items-center gap-5">
              {portBlocks.map((block, bi) => {
                const first = block[0]?.[0];
                const lastPair = block[block.length - 1];
                const last = lastPair?.[lastPair.length - 1];
                return (
                  <div key={bi} className="flex flex-col gap-1">
                    <div className="flex gap-1.5 rounded bg-black/30 p-1.5 shadow-[inset_0_1px_3px_rgba(0,0,0,0.6)]">
                      {block.map((pair, pi) => (
                        <div key={pi} className="flex flex-col gap-1.5">
                          {pair.map((c) => <Jack key={c.portNumber} cell={c} />)}
                        </div>
                      ))}
                    </div>
                    {/* เลขกำกับบล็อกพิมพ์บนตัวเครื่อง — ช่วงตำแหน่งจริงบนหน้าปัด */}
                    <span className="text-center text-[7px] font-medium tabular-nums tracking-wider text-[#7d818c]">
                      {first && last && `${resolvedSlot(first) + 1}–${resolvedSlot(last) + 1}`}
                    </span>
                  </div>
                );
              })}
            </div>

            {sfpCells.length > 0 && (
              <>
                <div className="w-px self-stretch bg-white/10" />
                {/* SFP อยู่แถวเดียวเรียงขวาสุด ตามหน้าเครื่องจริง */}
                <div className="flex flex-col items-center justify-center gap-2">
                  <div className="flex gap-1.5 rounded bg-black/30 p-1.5 shadow-[inset_0_1px_3px_rgba(0,0,0,0.6)]">
                    {sfpCells.map((c) => <SfpCage key={c.portNumber} cell={c} />)}
                  </div>
                  <span className="text-[7px] uppercase tracking-[0.12em] text-[#7d818c]">SFP</span>
                </div>
              </>
            )}

            {/* แผ่นป้ายรุ่นมุมขวาของเครื่อง — ใช้ชื่ออุปกรณ์ในระบบ ไม่ใส่โลโก้ผู้ผลิต */}
            <div aria-hidden="true" className="flex shrink-0 items-center border-l border-white/10 pl-5">
              <span className="max-w-[7rem] truncate rounded-sm bg-black/35 px-2 py-1 text-center text-[7px] font-semibold uppercase tracking-[0.06em] text-[#a8adb8] shadow-[inset_0_1px_2px_rgba(0,0,0,0.65)]">
                {switchLabel.split("·").pop()?.trim() || switchLabel}
              </span>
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

            <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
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
              assets={assets}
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
        <div className="max-h-80 overflow-y-auto rounded-lg border border-border">
          <table className="w-full text-sm">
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

function PortEditForm({ port, assets, pending, onSave }: {
  port: PortInfo; assets: AssetOption[]; pending: boolean;
  onSave: (v: { label: string | null; wallJack: string | null; roomLabel: string | null; connectedAssetId: number | null; status: NetworkPortStatus; portMode: NetworkPortMode | null; vlanIds: string | null; notes: string | null }) => void;
}) {
  const [label, setLabel] = useState(port.label ?? "");
  const [wallJack, setWallJack] = useState(port.wallJack ?? "");
  const [roomLabel, setRoomLabel] = useState(port.roomLabel ?? "");
  const [status, setStatus] = useState<NetworkPortStatus>(port.status);
  const [portMode, setPortMode] = useState<NetworkPortMode | "">(port.portMode ?? "");
  const [vlanIds, setVlanIds] = useState(port.vlanIds ?? "");
  const [notes, setNotes] = useState(port.notes ?? "");
  const [assetQuery, setAssetQuery] = useState(port.connectedAssetLabel ?? "");
  const [connectedAssetId, setConnectedAssetId] = useState<number | null>(port.connectedAssetId);

  const assetNames = assets.map((a) => `${a.assetId} · ${a.label}`);

  function onAssetQueryChange(v: string) {
    setAssetQuery(v);
    const match = assets.find((a) => `${a.assetId} · ${a.label}` === v);
    setConnectedAssetId(match?.id ?? null);
  }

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
        <Field label="ห้อง/สถานที่" hint="ไม่บังคับ"><Input value={roomLabel} onChange={(e) => setRoomLabel(e.target.value)} /></Field>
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
      <Field label="เครื่องปลายทาง" hint="ค้นหา Asset ID/ชื่อ — ไม่บังคับ">
        <Combobox value={assetQuery} onChange={onAssetQueryChange} options={assetNames} allowCreate={false} />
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
