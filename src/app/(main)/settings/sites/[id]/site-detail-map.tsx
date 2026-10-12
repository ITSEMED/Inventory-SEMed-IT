"use client";

import dynamic from "next/dynamic";

const MapInner = dynamic(() => import("./site-detail-map-inner"), {
  ssr: false,
  loading: () => (
    <div className="nxloc-map msg">
      กำลังโหลดแผนที่…
    </div>
  ),
});

export function SiteDetailMap({ name, latitude, longitude }: { name: string; latitude: number | null; longitude: number | null }) {
  return <MapInner name={name} latitude={latitude} longitude={longitude} />;
}
