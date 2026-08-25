export const dynamic = "force-dynamic";

import { PageShell } from "@/components/layout/page-shell";
import { RoomSubnav } from "@/components/layout/module-subnavs";
import { prisma } from "@/lib/prisma";
import { SiteMap } from "./site-map";
import type { AssetStatus } from "@prisma/client";

export interface SiteMapCategoryCount {
  code: string;
  nameTh: string;
  count: number;
}

export interface SiteMapStatusCounts {
  active: number;
  spare: number;
  repair: number;
  retired: number;
  lost: number;
}

export interface SiteMapData {
  id: number;
  code: string;
  name: string;
  latitude: number | null;
  longitude: number | null;
  total: number;
  topCategories: SiteMapCategoryCount[];
  statusCounts: SiteMapStatusCounts;
}

export default async function SiteMapPage() {
  // เฉพาะสาขาจริง — ไม่รวม site ที่เป็นแค่ "อาคาร" (111/115/123/PERFECT ไม่มี asset ผูกอยู่แล้วตั้งแต่
  // ย้าย Asset.siteId ไปรวมที่ HOSPITAL แต่กันไว้ชัดๆ ไม่ให้ปนกับสาขาบนแผนที่)
  const sites = await prisma.site.findMany({
    where: { kind: "branch" },
    include: { assets: { include: { category: true } } },
    orderBy: { code: "asc" },
  });

  const data: SiteMapData[] = sites.map((site) => {
    const total = site.assets.length;

    const categoryMap = new Map<string, SiteMapCategoryCount>();
    const statusCounts: SiteMapStatusCounts = {
      active: 0,
      spare: 0,
      repair: 0,
      retired: 0,
      lost: 0,
    };

    for (const asset of site.assets) {
      const existing = categoryMap.get(asset.category.code);
      if (existing) {
        existing.count += 1;
      } else {
        categoryMap.set(asset.category.code, {
          code: asset.category.code,
          nameTh: asset.category.nameTh,
          count: 1,
        });
      }

      const status = asset.status as AssetStatus;
      if (status in statusCounts) {
        statusCounts[status as keyof SiteMapStatusCounts] += 1;
      }
    }

    const topCategories = Array.from(categoryMap.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 3);

    return {
      id: site.id,
      code: site.code,
      name: site.name,
      latitude: site.latitude,
      longitude: site.longitude,
      total,
      topCategories,
      statusCounts,
    };
  });

  return (
    <PageShell subnav={<RoomSubnav />} title="แผนที่ทรัพย์สิน" subtitle="ภาพรวมอุปกรณ์ IT ตามสาขา/อาคาร">
      <SiteMap sites={data} />
    </PageShell>
  );
}
