"use client";

import { useState, useTransition } from "react";
import { Check, MapPin } from "lucide-react";
import { cn } from "@/lib/utils";
import { updateSiteCoords } from "@/lib/actions/sites";

interface SiteRow {
  id: number;
  code: string;
  name: string;
  latitude: number | null;
  longitude: number | null;
}

function SiteCoordRow({ site }: { site: SiteRow }) {
  const [lat, setLat] = useState(site.latitude?.toString() ?? "");
  const [lng, setLng] = useState(site.longitude?.toString() ?? "");
  const [isPending, startTransition] = useTransition();
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSave = () => {
    setError(null);
    setSaved(false);

    const latNum = parseFloat(lat);
    const lngNum = parseFloat(lng);

    startTransition(async () => {
      const result = await updateSiteCoords(site.id, latNum, lngNum);
      if (result.success) {
        setSaved(true);
        setTimeout(() => setSaved(false), 2500);
      } else {
        setError(result.error ?? "บันทึกไม่สำเร็จ");
      }
    });
  };

  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <div className="mb-3 flex items-center gap-2">
        <MapPin className="h-4 w-4 text-primary" />
        <span className="font-manrope font-semibold text-foreground">{site.name}</span>
        <span className="text-xs text-muted-foreground">รหัส {site.code}</span>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          ละติจูด (Latitude)
          <input
            type="number"
            step="0.000001"
            value={lat}
            onChange={(e) => setLat(e.target.value)}
            className="rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-primary"
            placeholder="13.756300"
          />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          ลองจิจูด (Longitude)
          <input
            type="number"
            step="0.000001"
            value={lng}
            onChange={(e) => setLng(e.target.value)}
            className="rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-primary"
            placeholder="100.501800"
          />
        </label>
      </div>

      <p className="mt-2 text-[11px] text-muted-foreground">
        หาพิกัดได้จาก Google Maps: คลิกขวาที่ตำแหน่ง &gt; เลือกตัวเลขพิกัดที่แสดง (เช่น 13.756300, 100.501800)
      </p>

      {error && <p className="mt-2 text-xs text-red-500">{error}</p>}

      <div className="mt-3 flex items-center gap-3">
        <button
          type="button"
          onClick={handleSave}
          disabled={isPending}
          className={cn(
            "rounded-lg border border-primary/30 bg-primary/10 px-4 py-1.5 text-xs font-medium text-primary transition-colors hover:bg-primary/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
            isPending && "opacity-60"
          )}
        >
          {isPending ? "กำลังบันทึก…" : "บันทึก"}
        </button>

        {saved && (
          <span className="flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
            <Check className="h-3.5 w-3.5" /> บันทึกแล้ว
          </span>
        )}
      </div>
    </div>
  );
}

export function SiteCoordsForm({ sites }: { sites: SiteRow[] }) {
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
      {sites.map((site) => (
        <SiteCoordRow key={site.id} site={site} />
      ))}
    </div>
  );
}
