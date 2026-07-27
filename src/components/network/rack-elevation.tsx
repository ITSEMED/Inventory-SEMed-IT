"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { removeRackDevice } from "@/lib/actions/racks";
import { PortGridDialog, type PortInfo } from "./port-grid-dialog";

export type RackDeviceItem = {
  id: number;
  assetId: number;
  assetLabel: string; // "01234567 · Switch ชั้น 2"
  startU: number;
  heightU: number;
  /** พอร์ตที่เคยตั้งค่าไว้แล้ว (ถ้ามี) — ปุ่มผังพอร์ตกดได้ทุกอุปกรณ์ ไม่จำกัดเฉพาะสวิตช์ */
  ports: PortInfo[];
  defaultPortCount: number;
};

type AssetOption = { id: number; assetId: string; label: string };

/** ผังหน้าปัดตู้ Rack (U-grid) วาดจากบนลงล่าง — U สูงสุดอยู่บนสุดตามธรรมเนียมตู้ Rack จริง */
export function RackElevation({ totalU, devices, assets }: { totalU: number; devices: RackDeviceItem[]; assets: AssetOption[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();

  const byStartU = new Map(devices.map((d) => [d.startU, d]));
  const occupied = new Set<number>();
  for (const d of devices) for (let u = d.startU; u < d.startU + d.heightU; u++) occupied.add(u);

  function onRemove(id: number) {
    if (!confirm("เอาอุปกรณ์นี้ออกจากตู้ Rack?")) return;
    start(async () => {
      const r = await removeRackDevice(id);
      if (r.success) { toast.success("เอาออกแล้ว"); router.refresh(); } else toast.error(r.error ?? "ผิดพลาด");
    });
  }

  const rows: React.ReactNode[] = [];
  for (let u = totalU; u >= 1; u--) {
    const device = byStartU.get(u);
    if (device) {
      rows.push(
        <div key={`d${device.id}`} className="flex items-stretch gap-2 rounded-lg border border-primary/25 bg-primary/[0.04] px-2 py-1.5" style={{ minHeight: `${device.heightU * 28}px` }}>
          <span className="w-8 shrink-0 self-center text-2xs tabular-nums text-muted-foreground">U{u}</span>
          <div className="flex min-w-0 flex-1 items-center justify-between gap-2">
            <span className="min-w-0 truncate text-xs font-medium text-foreground">{device.assetLabel}</span>
            <div className="flex shrink-0 items-center gap-1.5">
              <PortGridDialog switchAssetId={device.assetId} switchLabel={device.assetLabel} portCount={Math.max(device.defaultPortCount, device.ports.length)} ports={device.ports} assets={assets} />
              <button onClick={() => onRemove(device.id)} disabled={pending} aria-label={`เอา ${device.assetLabel} ออกจากตู้`} className="rounded p-1 text-muted-foreground hover:text-destructive">
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      );
      u -= device.heightU - 1; // ข้ามช่อง U ที่ถูกใช้ไปแล้ว
      continue;
    }
    if (occupied.has(u)) continue;
    rows.push(
      <div key={`e${u}`} className="flex items-center gap-2 rounded-lg border border-dashed border-border/60 px-2 py-1" style={{ minHeight: "28px" }}>
        <span className="w-8 shrink-0 text-2xs tabular-nums text-muted-foreground/60">U{u}</span>
        <span className="text-2xs text-muted-foreground/40">ว่าง</span>
      </div>
    );
  }

  return <div className="space-y-1">{rows}</div>;
}
