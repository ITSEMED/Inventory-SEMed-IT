export const dynamic = "force-dynamic";

import { PageShell } from "@/components/layout/page-shell";
import { RoomSubnav } from "@/components/layout/module-subnavs";
import { prisma } from "@/lib/prisma";
import { SiteMap } from "./site-map";
import { nxFontVars } from "@/styles/nx-fonts";
import "@/styles/nx-theme.css";
import "./site-map-nx.css";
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
  //
  // เดิมดึง asset ทุกชิ้นทุกคอลัมน์ (include ทั้งแถว) ของทุกสาขามาทั้งหมดแค่เพื่อนับจำนวนแยกตาม
  // หมวด/สถานะ — โตไม่มีเพดานตามจำนวนทรัพย์สินทั้งฟลีต ทั้งที่หน้านี้ต้องการแค่ตัวเลขสรุป ใช้
  // groupBy นับที่ DB แทน ส่งกลับมาแค่แถวสรุป (ไม่เกิน จำนวนสาขา × จำนวนหมวด/สถานะ) ไม่ใช่ทุกแถว asset
  const [sites, catCounts, statusCountRows, categories] = await Promise.all([
    prisma.site.findMany({ where: { kind: "branch" }, orderBy: { code: "asc" } }),
    prisma.asset.groupBy({ by: ["siteId", "categoryId"], where: { siteId: { not: null } }, _count: true }),
    prisma.asset.groupBy({ by: ["siteId", "status"], where: { siteId: { not: null } }, _count: true }),
    prisma.assetCategory.findMany({ select: { id: true, code: true, nameTh: true } }),
  ]);
  const catById = new Map(categories.map((c) => [c.id, c]));

  const data: SiteMapData[] = sites.map((site) => {
    const categoryMap = new Map<string, SiteMapCategoryCount>();
    let total = 0;
    for (const row of catCounts) {
      if (row.siteId !== site.id) continue;
      const cat = catById.get(row.categoryId);
      if (!cat) continue;
      total += row._count;
      categoryMap.set(cat.code, { code: cat.code, nameTh: cat.nameTh, count: row._count });
    }

    const statusCounts: SiteMapStatusCounts = { active: 0, spare: 0, repair: 0, retired: 0, lost: 0 };
    for (const row of statusCountRows) {
      if (row.siteId !== site.id) continue;
      const status = row.status as AssetStatus;
      if (status in statusCounts) statusCounts[status as keyof SiteMapStatusCounts] = row._count;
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
      <div className={nxFontVars}>
        <div className="nasx">
          <SiteMap sites={data} />
        </div>
      </div>
    </PageShell>
  );
}
