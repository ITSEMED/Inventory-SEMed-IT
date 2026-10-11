export const dynamic = "force-dynamic";

import { notFound } from "next/navigation";
import Link from "next/link";
import { TopBar } from "@/components/layout/topbar";
import { BackButton } from "@/components/assets/back-button";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { prisma } from "@/lib/prisma";
import { requireCap } from "@/lib/actions/_session";
import { getSignedUrls } from "@/lib/media";
import { ASSET_STATUS_LABEL, ASSET_STATUS_BADGE_VARIANT } from "@/lib/asset-status";
import type { AssetStatus } from "@prisma/client";
import { SiteDetailMap } from "./site-detail-map";
import { SiteDetailForm } from "./site-detail-form";
import { SitePhotoGallery } from "./site-photo-gallery";
import { BranchLocationManager } from "../branch-location-manager";
import { RoomManager } from "./room-manager";
import { listSiteFloorsWithRooms } from "@/lib/actions/site-rooms";

const KIND_LABEL: Record<string, string> = { branch: "สาขา", building: "อาคาร" };

export default async function SiteDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await requireCap("network:view");
  const { id } = await params;
  const siteId = Number(id);
  if (!Number.isFinite(siteId)) notFound();

  const site = await prisma.site.findUnique({ where: { id: siteId } });
  if (!site) notFound();

  const [photoUrls, assetSummary, floorRows] = await Promise.all([
    getSignedUrls(site.photos),
    site.kind === "branch"
      ? prisma.asset.groupBy({ by: ["categoryId", "status"], where: { siteId: site.id }, _count: { _all: true } })
      : Promise.resolve(null),
    listSiteFloorsWithRooms(site.id),
  ]);
  const floors = floorRows.map((f) => ({
    id: f.id,
    floorNo: f.floorNo,
    name: f.name,
    rooms: f.rooms.map((r) => ({ id: r.id, label: r.label, kind: r.kind, accent: r.accent, assignable: r.assignable, assetCount: r._count.assets })),
  }));
  const photos = site.photos.map((path) => ({ path, url: photoUrls[path] ?? null }));

  let categorySummary: { code: string; nameTh: string; count: number }[] = [];
  const statusSummary: Record<string, number> = {};
  let total = 0;
  if (assetSummary) {
    const categories = await prisma.assetCategory.findMany({ select: { id: true, code: true, nameTh: true } });
    const catById = new Map(categories.map((c) => [c.id, c]));
    const byCategory = new Map<string, { code: string; nameTh: string; count: number }>();
    for (const row of assetSummary) {
      const count = row._count._all;
      total += count;
      statusSummary[row.status] = (statusSummary[row.status] ?? 0) + count;
      const cat = catById.get(row.categoryId);
      if (!cat) continue;
      const existing = byCategory.get(cat.code);
      if (existing) existing.count += count;
      else byCategory.set(cat.code, { code: cat.code, nameTh: cat.nameTh, count });
    }
    categorySummary = Array.from(byCategory.values()).sort((a, b) => b.count - a.count);
  }

  return (
    <div className="flex flex-col">
      <TopBar title={site.name} subtitle={`รหัส ${site.code} — ${KIND_LABEL[site.kind] ?? site.kind}`} />
      <div className="px-6 pt-4"><BackButton fallback="/settings/sites" label="กลับไปรายการสาขา/อาคาร" /></div>
      <div className="flex-1 space-y-4 p-6">
        <Card>
          <CardHeader><CardTitle className="text-sm">แผนที่ &amp; พิกัด</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <SiteDetailMap name={site.name} latitude={site.latitude} longitude={site.longitude} />
            <SiteDetailForm
              siteId={site.id}
              latitude={site.latitude}
              longitude={site.longitude}
              address={site.address}
              contactName={site.contactName}
              contactPhone={site.contactPhone}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-sm">รูปสถานที่</CardTitle></CardHeader>
          <CardContent>
            <SitePhotoGallery siteId={site.id} siteName={site.name} photos={photos} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-sm">จัดการห้อง</CardTitle></CardHeader>
          <CardContent>
            <RoomManager siteId={site.id} floors={floors} />
          </CardContent>
        </Card>

        {site.kind === "branch" && (
          <Card>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0">
              <CardTitle className="text-sm">อุปกรณ์ในสาขานี้</CardTitle>
              <div className="flex flex-wrap items-center gap-3">
                <BranchLocationManager branchId={site.id} branchName={site.name} />
                <Link href="/sites/map" className="text-xs font-medium text-primary hover:underline">ดูบนแผนที่รวม</Link>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              {total === 0 ? (
                <p className="text-sm text-muted-foreground">ยังไม่มีอุปกรณ์ในสาขานี้</p>
              ) : (
                <>
                  <p className="text-sm">
                    <span className="text-2xl font-manrope font-bold text-primary">{total}</span>
                    <span className="ml-1.5 text-muted-foreground">อุปกรณ์ทั้งหมด</span>
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {categorySummary.map((c) => (
                      <span key={c.code} className="rounded-md bg-muted px-2 py-1 text-2xs text-muted-foreground">
                        {c.nameTh} <b className="text-foreground">{c.count}</b>
                      </span>
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-3 border-t border-border pt-3">
                    {Object.entries(statusSummary).map(([status, count]) => (
                      <Badge key={status} variant={ASSET_STATUS_BADGE_VARIANT[status as AssetStatus] ?? "secondary"}>
                        {ASSET_STATUS_LABEL[status as AssetStatus] ?? status}: {count}
                      </Badge>
                    ))}
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
