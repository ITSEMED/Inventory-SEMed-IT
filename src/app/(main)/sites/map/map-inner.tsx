"use client";

import { useEffect } from "react";
import { MapContainer, TileLayer, Marker, Popup, useMap } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { SiteMapData } from "./page";

// react-leaflet + webpack does not resolve the default marker icon images correctly —
// point them at the CDN copies instead.
delete (L.Icon.Default.prototype as unknown as { _getIconUrl?: unknown })._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",
  iconUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
  shadowUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
});

const STATUS_LABELS: { key: "active" | "spare" | "repair" | "retired" | "lost"; label: string; className: string }[] = [
  { key: "active", label: "ใช้งาน", className: "text-emerald-600" },
  { key: "spare", label: "สำรอง", className: "text-sky-600" },
  { key: "repair", label: "ซ่อม", className: "text-amber-600" },
  { key: "retired", label: "เลิกใช้", className: "text-zinc-500" },
  { key: "lost", label: "สูญหาย", className: "text-red-600" },
];

const DEFAULT_CENTER: [number, number] = [13.7563, 100.5018];

function FitBounds({ points }: { points: [number, number][] }) {
  const map = useMap();

  useEffect(() => {
    if (points.length === 0) return;
    if (points.length === 1) {
      map.setView(points[0], 16);
      return;
    }
    const bounds = L.latLngBounds(points);
    map.fitBounds(bounds, { padding: [40, 40] });
  }, [map, points]);

  return null;
}

/** แถบปุ่มเลือกสาขา — กดแล้วแผนที่บินไปยังตำแหน่งของสาขานั้น */
function SiteQuickJump({ sites }: { sites: (SiteMapData & { latitude: number; longitude: number })[] }) {
  const map = useMap();
  return (
    <div className="absolute left-3 top-3 z-[1000] flex flex-wrap gap-1.5 max-w-[calc(100%-24px)]">
      {sites.map((s) => (
        <button
          key={s.id}
          type="button"
          onClick={() => map.flyTo([s.latitude, s.longitude], 16, { duration: 1 })}
          className="rounded-lg border border-gray-300 bg-white/95 px-2.5 py-1.5 text-xs font-medium text-gray-700 shadow-sm backdrop-blur transition-colors hover:bg-white hover:text-primary"
        >
          {s.name}
        </button>
      ))}
    </div>
  );
}

export default function MapInner({ sites }: { sites: SiteMapData[] }) {
  const validSites = sites.filter(
    (s): s is SiteMapData & { latitude: number; longitude: number } =>
      typeof s.latitude === "number" && typeof s.longitude === "number"
  );

  const points: [number, number][] = validSites.map((s) => [s.latitude, s.longitude]);
  const center = points[0] ?? DEFAULT_CENTER;

  return (
    <MapContainer center={center} zoom={15} style={{ height: "100%", width: "100%" }}>
      <TileLayer
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
      />
      <FitBounds points={points} />
      <SiteQuickJump sites={validSites} />

      {validSites.map((site) => (
        <Marker key={site.id} position={[site.latitude, site.longitude]}>
          <Popup>
            <div className="min-w-[200px] space-y-2 text-sm">
              <div>
                <div className="font-semibold">{site.name}</div>
                <div className="text-xs text-gray-500">รหัสอาคาร: {site.code}</div>
              </div>

              <div className="text-sm">
                ทรัพย์สินทั้งหมด: <span className="font-semibold">{site.total}</span> ชิ้น
              </div>

              {site.topCategories.length > 0 && (
                <div>
                  <div className="text-xs font-medium text-gray-600">ประเภทหลัก</div>
                  <ul className="mt-0.5 space-y-0.5">
                    {site.topCategories.map((c) => (
                      <li key={c.code} className="flex justify-between text-xs">
                        <span>{c.nameTh}</span>
                        <span className="font-medium">{c.count}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div>
                <div className="text-xs font-medium text-gray-600">สถานะ</div>
                <ul className="mt-0.5 grid grid-cols-2 gap-x-2 text-xs">
                  {STATUS_LABELS.map(({ key, label, className }) => (
                    <li key={key} className={`flex justify-between ${className}`}>
                      <span>{label}</span>
                      <span className="font-medium">{site.statusCounts[key]}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <a
                href={`/assets/computers?site=${site.code}`}
                className="mt-1 inline-block text-xs font-medium text-sky-600 underline"
              >
                ดูรายการทรัพย์สิน
              </a>
            </div>
          </Popup>
        </Marker>
      ))}
    </MapContainer>
  );
}
