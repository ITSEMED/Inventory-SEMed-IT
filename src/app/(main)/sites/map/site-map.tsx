"use client";

import dynamic from "next/dynamic";
import type { SiteMapData } from "./page";

const MapInner = dynamic(() => import("./map-inner"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
      กำลังโหลดแผนที่...
    </div>
  ),
});

export function SiteMap({ sites }: { sites: SiteMapData[] }) {
  return <MapInner sites={sites} />;
}
