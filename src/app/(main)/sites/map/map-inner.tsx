"use client";

import { useRef, useState } from "react";
import { GoogleMap, Marker, InfoWindow, useJsApiLoader } from "@react-google-maps/api";
import { MapPin, Building2 } from "lucide-react";
import type { SiteMapData } from "./page";

const STATUS_TH: Record<string, string> = { active: "ใช้งาน", spare: "สำรอง", repair: "ซ่อม", retired: "ยกเลิก", lost: "สูญหาย" };
const DEFAULT_CENTER = { lat: 13.7563, lng: 100.5018 }; // กรุงเทพฯ

export default function MapInner({ sites }: { sites: SiteMapData[] }) {
  const key = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ?? "";
  const { isLoaded, loadError } = useJsApiLoader({ id: "gmap", googleMapsApiKey: key });
  const mapRef = useRef<google.maps.Map | null>(null);
  const [selected, setSelected] = useState<number | null>(null);

  const withCoords = sites.filter((s) => s.latitude != null && s.longitude != null);
  const center = withCoords[0] ? { lat: withCoords[0].latitude!, lng: withCoords[0].longitude! } : DEFAULT_CENTER;

  function focus(s: SiteMapData) {
    if (s.latitude == null || s.longitude == null || !mapRef.current) return;
    mapRef.current.panTo({ lat: s.latitude, lng: s.longitude });
    mapRef.current.setZoom(16);
    setSelected(s.id);
  }

  const notice = (msg: string) => (
    <div className="flex h-[520px] flex-col items-center justify-center gap-2 rounded-xl border border-border bg-card/40 text-center text-sm text-muted-foreground">
      <MapPin className="h-8 w-8 text-muted-foreground/40" />
      <p className="max-w-md px-6">{msg}</p>
    </div>
  );

  if (!key) return notice("ยังไม่ได้ตั้งค่า NEXT_PUBLIC_GOOGLE_MAPS_API_KEY — เพิ่มคีย์ใน .env.local (และ Vercel) แล้ว restart");
  if (loadError) return notice("โหลด Google Maps ไม่สำเร็จ — ตรวจสอบคีย์และการเปิด Maps JavaScript API + billing");
  if (!isLoaded) return notice("กำลังโหลดแผนที่...");

  const sel = selected != null ? sites.find((s) => s.id === selected) : null;

  return (
    <div className="space-y-4">
      <div className="h-[520px] overflow-hidden rounded-xl border border-border">
        <GoogleMap
          mapContainerStyle={{ width: "100%", height: "100%" }}
          center={center}
          zoom={11}
          onLoad={(m) => { mapRef.current = m; }}
          options={{ streetViewControl: false, mapTypeControl: true, fullscreenControl: true }}
        >
          {withCoords.map((s) => (
            <Marker key={s.id} position={{ lat: s.latitude!, lng: s.longitude! }} onClick={() => setSelected(s.id)} title={s.name} />
          ))}
          {sel && sel.latitude != null && (
            <InfoWindow position={{ lat: sel.latitude, lng: sel.longitude! }} onCloseClick={() => setSelected(null)}>
              <div style={{ minWidth: 180, color: "#111" }}>
                <div style={{ fontWeight: 700, marginBottom: 4 }}>{sel.name} ({sel.code})</div>
                <div style={{ fontSize: 12, marginBottom: 4 }}>อุปกรณ์ทั้งหมด: <b>{sel.total}</b> ชิ้น</div>
                <div style={{ fontSize: 11, color: "#555" }}>
                  {sel.topCategories.map((c) => `${c.nameTh} ${c.count}`).join(" · ") || "-"}
                </div>
                <div style={{ fontSize: 11, color: "#555", marginTop: 3 }}>
                  {Object.entries(sel.statusCounts).filter(([, v]) => v > 0).map(([k, v]) => `${STATUS_TH[k] ?? k} ${v}`).join(" · ")}
                </div>
              </div>
            </InfoWindow>
          )}
        </GoogleMap>
      </div>

      {/* ปุ่มสถานที่ — ใต้แผนที่ */}
      <div className="flex flex-wrap gap-2">
        {sites.map((s) => {
          const hasCoords = s.latitude != null && s.longitude != null;
          return (
            <button
              key={s.id}
              onClick={() => focus(s)}
              disabled={!hasCoords}
              className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs transition-all ${
                selected === s.id ? "border-primary/40 bg-primary/10 text-primary" : "border-border bg-card/50 text-foreground hover:border-primary/30"
              } ${!hasCoords ? "opacity-40" : ""}`}
              title={hasCoords ? "" : "ยังไม่ได้กำหนดพิกัด — ตั้งค่าที่หน้า ตั้งค่า → สาขา"}
            >
              <Building2 className="h-3.5 w-3.5" />
              <span className="font-medium">{s.name}</span>
              <span className="rounded-md bg-muted px-1.5 py-0.5 text-[10px] tabular-nums text-muted-foreground">{s.total}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
