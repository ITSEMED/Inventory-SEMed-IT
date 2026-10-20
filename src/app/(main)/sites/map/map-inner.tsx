"use client";

import { useRef, useState } from "react";
import { GoogleMap, Marker, InfoWindow, useJsApiLoader } from "@react-google-maps/api";
import { MapPin, Building2 } from "lucide-react";
import type { SiteMapData } from "./page";
import { ASSET_STATUS_LABEL, ASSET_STATUS_COLOR } from "@/lib/asset-status";

/** ธีม nx (2569-10-20) — หน้าตาอยู่ที่ site-map-nx.css (.nxsm-) */
const STATUS_TH: Record<string, string> = ASSET_STATUS_LABEL;
const STATUS_COLOR: Record<string, string> = ASSET_STATUS_COLOR;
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
    <div className="nxsm-note" role="status">
      <MapPin aria-hidden="true" />
      <p>{msg}</p>
    </div>
  );

  const sel = selected != null ? sites.find((s) => s.id === selected) : null;
  const totalAll = sites.reduce((n, s) => n + s.total, 0);

  return (
    <div className="nxsm">
      {!key ? notice("ยังไม่ได้ตั้งค่า NEXT_PUBLIC_GOOGLE_MAPS_API_KEY — เพิ่มคีย์ใน .env.local (และ Vercel) แล้ว restart")
        : loadError ? notice("โหลด Google Maps ไม่สำเร็จ — ตรวจสอบคีย์และการเปิด Maps JavaScript API + billing")
        : !isLoaded ? <span className="nx-sk nxsm-map" style={{ display: "block" }} aria-label="กำลังโหลดแผนที่" />
        : (
          <div className="nxsm-map">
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
                <InfoWindow position={{ lat: sel.latitude, lng: sel.longitude! }} onCloseClick={() => setSelected(null)} options={{ maxWidth: 300 }}>
                  <div className="nxsm-iw">
                    <div className="nxsm-iw-h">
                      <i><Building2 aria-hidden="true" /></i>
                      <div><b>{sel.name}</b><small>{sel.code}</small></div>
                    </div>
                    <div className="nxsm-iw-n"><strong>{sel.total}</strong><span>อุปกรณ์ทั้งหมด</span></div>
                    {sel.topCategories.length > 0 && (
                      <div className="nxsm-iw-cat">
                        {sel.topCategories.slice(0, 5).map((c) => (
                          <span key={c.nameTh}>{c.nameTh} <b>{c.count}</b></span>
                        ))}
                      </div>
                    )}
                    <div className="nxsm-iw-st">
                      {Object.entries(sel.statusCounts).filter(([, v]) => v > 0).map(([k, v]) => (
                        <span key={k} style={{ "--dot": STATUS_COLOR[k] ?? "#a3acb9" } as React.CSSProperties}>
                          {STATUS_TH[k] ?? k} <b>{v}</b>
                        </span>
                      ))}
                    </div>
                  </div>
                </InfoWindow>
              )}
            </GoogleMap>
          </div>
        )}

      {/* ปุ่มสถานที่ — ใต้แผนที่ (กด = เลื่อนแผนที่ไปที่หมุดของสาขานั้น) */}
      <div className="nxsm-h">
        <h2>สาขาและอาคาร</h2>
        <span>{sites.length} แห่ง · {totalAll} เครื่อง</span>
      </div>
      <div className="nxsm-list">
        {sites.map((s) => {
          const hasCoords = s.latitude != null && s.longitude != null;
          return (
            <button
              key={s.id}
              type="button"
              className="nxsm-site"
              onClick={() => focus(s)}
              disabled={!hasCoords || !isLoaded}
              aria-pressed={selected === s.id}
              title={hasCoords ? undefined : "ยังไม่ได้กำหนดพิกัด — ตั้งค่าที่หน้า ตั้งค่า → สาขา"}
            >
              <i><Building2 aria-hidden="true" /></i>
              <span style={{ minWidth: 0 }}>
                <b>{s.name}</b>
                <small>{hasCoords ? s.code : "ยังไม่ได้กำหนดพิกัด"}</small>
              </span>
              <em aria-label={`${s.total} เครื่อง`}>{s.total}</em>
            </button>
          );
        })}
      </div>
    </div>
  );
}
