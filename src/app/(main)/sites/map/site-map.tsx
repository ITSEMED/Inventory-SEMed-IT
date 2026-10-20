"use client";

import dynamic from "next/dynamic";
import type { SiteMapData } from "./page";

const MapInner = dynamic(() => import("./map-inner"), {
  ssr: false,
  loading: () => <span className="nx-sk nxsm-map" style={{ display: "block" }} aria-label="กำลังโหลดแผนที่" />,
});

export function SiteMap({ sites }: { sites: SiteMapData[] }) {
  return <MapInner sites={sites} />;
}
