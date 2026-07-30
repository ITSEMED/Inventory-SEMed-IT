"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { removeRackDevice, moveRackDevice } from "@/lib/actions/racks";

export type RackDeviceItem = {
  id: number;
  assetId: number;
  assetLabel: string; // "01234567 · Switch ชั้น 2"
  startU: number;
  heightU: number;
};

/**
 * ผังหน้าปัดตู้ Rack (U-grid) วาดจากบนลงล่าง — U สูงสุดอยู่บนสุดตามธรรมเนียมตู้ Rack จริง
 * คลิกอุปกรณ์เพื่อเลือก (ให้คอลัมน์ข้างๆ แสดงผังพอร์ตของอุปกรณ์นั้น) — ไม่ได้เปิด dialog ในตัวเองอีกต่อไป
 * ลากอุปกรณ์ไปวางตำแหน่ง U อื่นได้ — ช่องว่างจะย้ายเข้าไป ถ้าลากทับอุปกรณ์อื่นที่สูง U เท่ากันจะสลับตำแหน่งกัน
 */
export function RackElevation({
  totalU, devices, selectedAssetId, onSelect,
}: {
  totalU: number; devices: RackDeviceItem[]; selectedAssetId: number | null; onSelect: (assetId: number) => void;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [dragOverU, setDragOverU] = useState<number | null>(null);

  const byStartU = new Map(devices.map((d) => [d.startU, d]));
  const occupied = new Set<number>();
  for (const d of devices) for (let u = d.startU; u < d.startU + d.heightU; u++) occupied.add(u);

  function onRemove(e: React.MouseEvent, id: number) {
    e.stopPropagation();
    if (!confirm("เอาอุปกรณ์นี้ออกจากตู้ Rack?")) return;
    start(async () => {
      const r = await removeRackDevice(id);
      if (r.success) { toast.success("เอาออกแล้ว"); router.refresh(); } else toast.error(r.error ?? "ผิดพลาด");
    });
  }

  function onDrop(e: React.DragEvent, targetStartU: number) {
    e.preventDefault();
    setDragOverU(null);
    const deviceId = Number(e.dataTransfer.getData("text/plain"));
    if (!deviceId) return;
    start(async () => {
      const r = await moveRackDevice({ deviceId, targetStartU });
      if (r.success) { router.refresh(); } else toast.error(r.error ?? "ย้ายไม่สำเร็จ");
    });
  }

  const rows: React.ReactNode[] = [];
  for (let u = totalU; u >= 1; u--) {
    const device = byStartU.get(u);
    if (device) {
      const selected = device.assetId === selectedAssetId;
      rows.push(
        <button
          key={`d${device.id}`}
          type="button"
          draggable
          onDragStart={(e) => e.dataTransfer.setData("text/plain", String(device.id))}
          onDragOver={(e) => e.preventDefault()}
          onDragEnter={() => setDragOverU(u)}
          onDragLeave={() => setDragOverU((prev) => (prev === u ? null : prev))}
          onDrop={(e) => onDrop(e, u)}
          onClick={() => onSelect(device.assetId)}
          style={{ minHeight: `${device.heightU * 30}px` }}
          className={`group relative flex w-full cursor-grab items-stretch gap-2 rounded-lg border px-2 py-1.5 text-left transition-colors active:cursor-grabbing ${
            selected
              ? "border-orange-400/70 bg-orange-400/10 shadow-[0_0_0_1px_rgba(251,146,60,0.4),0_0_16px_-2px_rgba(251,146,60,0.5)]"
              : "border-primary/25 bg-primary/[0.04] hover:border-primary/40 hover:bg-primary/[0.08]"
          } ${dragOverU === u ? "ring-2 ring-amber-400" : ""} ${pending ? "opacity-70" : ""}`}
        >
          {/* หมุดยึด — ตกแต่งเฉยๆ เลียนแบบสกรูยึดอุปกรณ์เข้าราง */}
          <span className="absolute left-0.5 top-1/2 h-1 w-1 -translate-y-1/2 rounded-full bg-foreground/20" />
          <span className="absolute right-0.5 top-1/2 h-1 w-1 -translate-y-1/2 rounded-full bg-foreground/20" />
          <span className="w-10 shrink-0 self-center text-2xs tabular-nums text-muted-foreground">
            {device.heightU > 1 ? `U${u}-${u + device.heightU - 1}` : `U${u}`}
          </span>
          <div className="flex min-w-0 flex-1 items-center justify-between gap-2">
            <span className="min-w-0 truncate text-xs font-medium text-foreground">
              {device.assetLabel}
              {device.heightU > 1 && <span className="ml-1.5 rounded bg-primary/10 px-1 py-0.5 text-2xs font-normal text-primary">{device.heightU}U</span>}
            </span>
            <Trash2
              onClick={(e) => onRemove(e, device.id)}
              aria-label={`เอา ${device.assetLabel} ออกจากตู้`}
              className={`h-3.5 w-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity hover:text-destructive group-hover:opacity-100 ${pending ? "pointer-events-none opacity-50" : ""}`}
            />
          </div>
        </button>
      );
      continue;
    }
    if (occupied.has(u)) continue;
    rows.push(
      <div
        key={`e${u}`}
        onDragOver={(e) => e.preventDefault()}
        onDragEnter={() => setDragOverU(u)}
        onDragLeave={() => setDragOverU((prev) => (prev === u ? null : prev))}
        onDrop={(e) => onDrop(e, u)}
        className={`flex items-center gap-2 rounded-lg border border-dashed border-border/60 px-2 py-1 transition-colors ${dragOverU === u ? "border-amber-400 bg-amber-400/10" : ""}`}
        style={{ minHeight: "30px" }}
      >
        <span className="w-10 shrink-0 text-2xs tabular-nums text-muted-foreground/60">U{u}</span>
        <span className="text-2xs text-muted-foreground/40">ว่าง</span>
      </div>
    );
  }

  return (
    <div className="rounded-xl border-2 border-border bg-gradient-to-b from-muted/30 to-transparent p-2">
      <div className="space-y-1">{rows}</div>
    </div>
  );
}
