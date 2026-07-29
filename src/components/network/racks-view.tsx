"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Server, Trash2, ChevronRight, Network } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { CreateRackDialog } from "./create-rack-dialog";
import { deleteRack } from "@/lib/actions/racks";

type SiteOption = { id: number; name: string };
export type RackSummaryItem = {
  id: number; name: string; siteId: number; siteName: string; totalU: number; location: string | null;
  deviceCount: number; portSummary: { in_use: number; empty: number; faulty: number };
};

export function RacksView({ racks, sites }: { racks: RackSummaryItem[]; sites: SiteOption[] }) {
  const router = useRouter();
  const [siteFilter, setSiteFilter] = useState("");

  const filtered = siteFilter ? racks.filter((r) => String(r.siteId) === siteFilter) : racks;

  function onDeleteRack(e: React.MouseEvent, id: number) {
    e.preventDefault();
    e.stopPropagation();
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
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((r) => {
            const totalPorts = r.portSummary.in_use + r.portSummary.empty + r.portSummary.faulty;
            const usedPct = totalPorts > 0 ? Math.round((r.portSummary.in_use / totalPorts) * 100) : 0;
            return (
              <Link key={r.id} href={`/network/racks/${r.id}`} className="block">
                <Card className="group space-y-3 p-4 transition-colors hover:border-primary/40">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="truncate font-manrope text-sm font-semibold text-foreground">{r.name}</h3>
                      <p className="text-2xs text-muted-foreground">{r.siteName}{r.location ? ` · ${r.location}` : ""} · {r.totalU}U</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        onClick={(e) => onDeleteRack(e, r.id)}
                        aria-label={`ลบตู้ ${r.name}`}
                        className="rounded p-1.5 text-muted-foreground hover:text-destructive"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <ChevronRight className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Server className="h-3.5 w-3.5" aria-hidden="true" /> {r.deviceCount} อุปกรณ์
                  </div>

                  {totalPorts > 0 ? (
                    <div className="space-y-1">
                      <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-muted">
                        <div className="h-full bg-emerald-500" style={{ width: `${(r.portSummary.in_use / totalPorts) * 100}%` }} />
                        <div className="h-full bg-red-500" style={{ width: `${(r.portSummary.faulty / totalPorts) * 100}%` }} />
                      </div>
                      <p className="flex items-center gap-1 text-2xs text-muted-foreground">
                        <Network className="h-3 w-3" aria-hidden="true" />
                        {usedPct}% ใช้งาน · {r.portSummary.in_use} ใช้ / {r.portSummary.empty} ว่าง{r.portSummary.faulty > 0 ? ` / ${r.portSummary.faulty} เสีย` : ""}
                      </p>
                    </div>
                  ) : (
                    <p className="text-2xs text-muted-foreground/60">ยังไม่มีการตั้งค่าพอร์ต</p>
                  )}
                </Card>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
