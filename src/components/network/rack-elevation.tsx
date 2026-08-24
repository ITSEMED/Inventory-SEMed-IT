"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { removeRackDevice, moveRackDevice } from "@/lib/actions/racks";
import { DEVICE_FACE } from "./rack-cabinet";
import { ROOM } from "@/lib/room-palette";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";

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

  // ยืนยันด้วย <ConfirmDialog> ไม่ใช่ window.confirm — กล่องเบราว์เซอร์ไม่เข้าธีมและปิดถาวรได้
  const [toRemove, setToRemove] = useState<RackDeviceItem | null>(null);
  function confirmRemove() {
    const target = toRemove;
    if (!target) return;
    start(async () => {
      const r = await removeRackDevice(target.id);
      if (r.success) { toast.success(`เอา ${target.assetLabel} ออกจากตู้แล้ว`); setToRemove(null); router.refresh(); }
      else toast.error(r.error ?? "ผิดพลาด");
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
          className={`group relative flex w-full cursor-grab items-stretch gap-2 rounded border px-2.5 py-1.5 text-left transition-shadow active:cursor-grabbing ${
            selected
              ? "outline outline-2 outline-offset-1 outline-primary shadow-[0_0_0_4px_hsl(var(--primary)/0.15),0_2px_4px_rgba(0,0,0,0.55)]"
              : "shadow-[0_2px_4px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,255,255,0.18)]"
          } ${dragOverU === u ? "ring-2 ring-primary" : ""} ${pending ? "opacity-70" : ""}`}
          style={{ minHeight: `${device.heightU * 30}px`, background: DEVICE_FACE, borderColor: "hsl(var(--rk-edge) / 0.5)" }}
        >
          {/* สกรูยึดอุปกรณ์เข้าราง — หัวน็อตโลหะจริง ไม่ใช่จุดสีแบน */}
          <span className="absolute left-1 top-1/2 h-1.5 w-1.5 -translate-y-1/2 rounded-full shadow-[inset_0_0_0_0.5px_rgba(0,0,0,0.4)]" style={{ backgroundImage: ROOM.screw }} />
          <span className="absolute right-1 top-1/2 h-1.5 w-1.5 -translate-y-1/2 rounded-full shadow-[inset_0_0_0_0.5px_rgba(0,0,0,0.4)]" style={{ backgroundImage: ROOM.screw }} />
          {/* ข้อความบนแผ่นหน้าอุปกรณ์เป็นสีเข้ม เพราะพื้นเป็นโลหะสีอ่อน */}
          <span className="ml-2 w-11 shrink-0 self-center font-mono text-2xs tabular-nums" style={{ color: "hsl(var(--rk-dev-ink) / var(--rk-dev-ink-dim-a))" }}>
            {device.heightU > 1 ? `U${u}-${u + device.heightU - 1}` : `U${u}`}
          </span>
          <div className="flex min-w-0 flex-1 items-center justify-between gap-2">
            <span className="min-w-0 truncate text-xs font-semibold" style={{ color: "hsl(var(--rk-dev-ink))" }}>
              {device.assetLabel}
              {device.heightU > 1 && <span className="ml-1.5 rounded bg-black/15 px-1 py-0.5 text-2xs font-medium" style={{ color: "hsl(var(--rk-dev-ink))" }}>{device.heightU}U</span>}
            </span>
            <Trash2
              onClick={(e) => { e.stopPropagation(); setToRemove(device); }}
              aria-label={`เอา ${device.assetLabel} ออกจากตู้`}
              className={`mr-2 h-3.5 w-3.5 shrink-0 text-[hsl(var(--rk-dev-ink)/0.5)] opacity-0 transition-opacity hover:text-destructive group-hover:opacity-100 [@media(hover:none)]:opacity-100 ${pending ? "pointer-events-none opacity-50" : ""}`}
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
        className={`flex items-center gap-2 rounded border border-dashed border-border px-2.5 py-1 transition-colors ${dragOverU === u ? "border-primary bg-primary/10" : ""}`}
        style={{ minHeight: "30px" }}
      >
        <span className="ml-2 w-11 shrink-0 font-mono text-2xs tabular-nums text-muted-foreground">U{u}</span>
        <span className="text-2xs text-muted-foreground">ว่าง</span>
      </div>
    );
  }

  return (
    <div className="rounded-lg border p-2.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_12px_24px_-16px_rgba(0,0,0,0.7)]" style={{ borderColor: "hsl(var(--rk-edge))", backgroundImage: "linear-gradient(180deg, hsl(var(--rk-chassis-1)), hsl(var(--rk-chassis-3)))" }}>
      <div className="space-y-1">{rows}</div>

      <ConfirmDialog
        open={toRemove !== null}
        onOpenChange={(v) => { if (!v) setToRemove(null); }}
        title="เอาอุปกรณ์ออกจากตู้?"
        description={
          <>
            <p>{toRemove?.assetLabel}</p>
            <p className="mt-2 text-xs">ถอดออกจากตำแหน่ง U เท่านั้น — ตัวอุปกรณ์ยังอยู่ในระบบ และผังพอร์ตไม่ถูกลบ</p>
          </>
        }
        confirmLabel="เอาออกจากตู้"
        pending={pending}
        onConfirm={confirmRemove}
      />
    </div>
  );
}
