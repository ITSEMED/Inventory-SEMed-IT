"use client";

import { useState } from "react";
import { Card } from "@/components/ui/card";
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
    <div className="grid gap-4 lg:grid-cols-[minmax(0,20rem)_1fr] lg:items-start">
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <p className="text-xs font-medium text-muted-foreground">อุปกรณ์ในตู้ ({devices.length})</p>
          <AddRackDeviceDialog rackId={rackId} totalU={totalU} assets={assets} />
        </div>
        <div className="max-h-[720px] overflow-y-auto">
          <RackElevation totalU={totalU} devices={devices} selectedAssetId={selectedAssetId} onSelect={setSelectedAssetId} />
        </div>
      </div>

      <div>
        {selected ? (
          <PortPanel
            switchAssetId={selected.assetId}
            switchLabel={selected.assetLabel}
            portCount={Math.max(selected.defaultPortCount, selected.ports.length)}
            ports={selected.ports}
            assets={assets}
          />
        ) : (
          <Card className="flex flex-col items-center justify-center gap-3 p-16 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10">
              <Server className="h-6 w-6 text-primary" />
            </div>
            <p className="font-manrope text-sm font-semibold text-foreground">ยังไม่มีอุปกรณ์ในตู้นี้</p>
            <p className="max-w-md text-xs text-muted-foreground">เพิ่มอุปกรณ์ (สวิตช์/เซิร์ฟเวอร์) ลงในตู้ก่อน แล้วคลิกเลือกจากผังด้านซ้ายเพื่อดู/แก้ผังพอร์ต</p>
          </Card>
        )}
      </div>
    </div>
  );
}
