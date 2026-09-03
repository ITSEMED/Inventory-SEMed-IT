"use client";

import { useState } from "react";
import { Server } from "lucide-react";
import { AddRackDeviceDialog } from "./add-rack-device-dialog";
import { RackElevation, type RackDeviceItem } from "./rack-elevation";
import { PortPanel, type PortInfo } from "./port-panel";

type AssetOption = { id: number; assetId: string; label: string };
export type RackDetailDevice = RackDeviceItem & { ports: PortInfo[]; defaultPortCount: number };

export function RackDetailView({
  rackId, totalU, devices, assets,
}: {
  rackId: number; totalU: number; devices: RackDetailDevice[]; assets: AssetOption[];
}) {
  const [selectedAssetId, setSelectedAssetId] = useState<number | null>(devices[0]?.assetId ?? null);
  const selected = devices.find((d) => d.assetId === selectedAssetId) ?? null;

  return (
    /* แผงทึบสนิท ไม่ใช่ ROOM_BG ซ้อนอีกชั้น — ตัวหน้าถูกครอบด้วย .room-scope ที่วาดห้องให้แล้ว
       ถ้าเอา gradient ห้องมาซ้อนข้างในอีก จะเห็นเป็นชั้น ๆ โปร่ง ๆ ทับกันแทนที่จะเป็นแผงเดียว */
    <div className="rounded-2xl border border-border p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]" style={{ backgroundColor: "hsl(var(--rk-recess-1))" }}>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)] lg:items-start">
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-muted-foreground">อุปกรณ์ในตู้ ({devices.length})</p>
            <AddRackDeviceDialog rackId={rackId} totalU={totalU} assets={assets} />
          </div>
          <div className="max-h-[720px] overflow-y-auto">
            <RackElevation totalU={totalU} devices={devices} selectedAssetId={selectedAssetId} onSelect={setSelectedAssetId} />
          </div>
        </div>

        <div className="min-w-0">
          {selected ? (
            <PortPanel
              switchAssetId={selected.assetId}
              switchLabel={selected.assetLabel}
              portCount={Math.max(selected.defaultPortCount, selected.ports.length)}
              ports={selected.ports}
              assets={assets}
            />
          ) : (
            <div className="flex flex-col items-center justify-center gap-3 rounded-lg border p-16 text-center shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]" style={{ borderColor: "hsl(var(--rk-edge))", backgroundImage: "linear-gradient(180deg, hsl(var(--rk-chassis-1)), hsl(var(--rk-chassis-2)))" }}>
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-primary/30 bg-primary/10 dark:shadow-[0_0_18px_-2px_hsl(var(--primary)/0.35)]">
                <Server className="h-6 w-6 text-primary" />
              </div>
              <p className="font-manrope text-sm font-semibold text-foreground">ยังไม่มีอุปกรณ์ในตู้นี้</p>
              <p className="max-w-md text-xs text-muted-foreground">เพิ่มอุปกรณ์ (สวิตช์/เซิร์ฟเวอร์) ลงในตู้ก่อน แล้วคลิกเลือกจากผังด้านซ้ายเพื่อดู/แก้ผังพอร์ต</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
