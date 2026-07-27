"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { Server, Trash2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { CreateRackDialog } from "./create-rack-dialog";
import { AddRackDeviceDialog } from "./add-rack-device-dialog";
import { RackElevation, type RackDeviceItem } from "./rack-elevation";
import { deleteRack } from "@/lib/actions/racks";

type SiteOption = { id: number; name: string };
type AssetOption = { id: number; assetId: string; label: string };
export type RackItem = { id: number; name: string; siteId: number; totalU: number; location: string | null; devices: RackDeviceItem[] };

export function RacksView({ racks, sites, assets }: { racks: RackItem[]; sites: SiteOption[]; assets: AssetOption[] }) {
  const router = useRouter();
  const [siteFilter, setSiteFilter] = useState("");

  const filtered = siteFilter ? racks.filter((r) => String(r.siteId) === siteFilter) : racks;

  function onDeleteRack(id: number) {
    if (!confirm("ลบตู้ Rack นี้? (อุปกรณ์ที่วางอยู่จะถูกถอดออกด้วย)")) return;
    deleteRack(id).then((r) => {
      if (r.success) { toast.success("ลบตู้แล้ว"); router.refresh(); } else toast.error(r.error ?? "ผิดพลาด");
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Select value={siteFilter} onChange={(e) => setSiteFilter(e.target.value)} className="w-56">
          <option value="">ทุกสาขา</option>
          {sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </Select>
        <CreateRackDialog sites={sites} defaultSiteId={siteFilter ? Number(siteFilter) : undefined} />
      </div>

      {filtered.length === 0 ? (
        <Card className="flex flex-col items-center justify-center gap-3 p-16 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10">
            <Server className="h-6 w-6 text-primary" />
          </div>
          <p className="font-manrope text-sm font-semibold text-foreground">ยังไม่มีตู้ Rack</p>
          <p className="max-w-md text-xs text-muted-foreground">เพิ่มตู้ Rack แล้ววางอุปกรณ์ (สวิตช์/เซิร์ฟเวอร์) ลงไปตามตำแหน่ง U จริง</p>
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {filtered.map((r) => (
            <Card key={r.id} className="space-y-3 p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-manrope text-sm font-semibold text-foreground">{r.name}</h3>
                  <p className="text-2xs text-muted-foreground">{r.location ?? "-"} · {r.totalU}U</p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <AddRackDeviceDialog rackId={r.id} totalU={r.totalU} assets={assets} />
                  <button onClick={() => onDeleteRack(r.id)} aria-label={`ลบตู้ ${r.name}`} className="rounded p-1.5 text-muted-foreground hover:text-destructive">
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
              <div className="max-h-[480px] overflow-y-auto rounded-xl border border-border/60 p-2">
                <RackElevation totalU={r.totalU} devices={r.devices} assets={assets} />
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
