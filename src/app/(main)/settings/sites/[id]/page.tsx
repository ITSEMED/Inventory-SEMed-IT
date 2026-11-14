export const dynamic = "force-dynamic";

import { notFound } from "next/navigation";
import Link from "@/components/ui/link";
import { Map as MapIcon } from "lucide-react";
import { PageShell } from "@/components/layout/page-shell";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { DataPage, Tag } from "@/components/settings/nx-data-parts";
import "@/components/settings/nx-settings-sites.css";
import { prisma } from "@/lib/prisma";
import { requireCap } from "@/lib/actions/_session";
import { getSignedUrls } from "@/lib/media";
import { ASSET_STATUS_LABEL } from "@/lib/asset-status";
import type { AssetStatus } from "@prisma/client";
import { SiteDetailMap } from "./site-detail-map";
import { SiteDetailForm } from "./site-detail-form";
import { SitePhotoGallery } from "./site-photo-gallery";
import { BranchLocationManager } from "../branch-location-manager";
import { RoomManager } from "./room-manager";
import { listSiteFloorsWithRooms } from "@/lib/actions/site-rooms";

const KIND_LABEL: Record<string, string> = { branch: "สาขา", building: "อาคาร" };
/** สีของป้ายสถานะ — สีอย่างเดียวไม่พอ ป้ายมีชื่อสถานะกำกับเสมอ */
const STATUS_TONE: Partial<Record<AssetStatus, "ok" | "warn" | "bad" | "info">> = { active: "ok", spare: "info", repair: "warn", retired: "bad", lost: "bad" };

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
  const roomCount = floors.reduce((n, f) => n + f.rooms.length, 0);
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

  const kindLabel = KIND_LABEL[site.kind] ?? site.kind;
  return (
    <PageShell title={site.name} subtitle={`รหัส ${site.code} — ${kindLabel}`}>
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <DataPage
            className="nxloc"
            title={site.name}
            sub={`${kindLabel} · รหัส ${site.code} · ${floors.length} ชั้น ${roomCount} ห้อง`}
            back={{ href: "/settings/sites", label: "สาขา อาคาร" }}
            actions={site.kind === "branch" ? <BranchLocationManager branchId={site.id} branchName={site.name} triggerClassName="nxr-btn" /> : undefined}
          >
            <div className="nxdm-two">
              <div className="nxloc-col">
                <section className="nxdm-sec">
                  <h2>แผนที่และพิกัด</h2>
                  <div className="nx-card nx-still nxloc-pad">
                    <SiteDetailMap name={site.name} latitude={site.latitude} longitude={site.longitude} />
                    <SiteDetailForm
                      siteId={site.id}
                      latitude={site.latitude}
                      longitude={site.longitude}
                      address={site.address}
                      contactName={site.contactName}
                      contactPhone={site.contactPhone}
                    />
                  </div>
                </section>
              </div>

              <div className="nxloc-col">
                <section className="nxdm-sec">
                  <h2>รูปสถานที่<span>{photos.length} รูป</span></h2>
                  <div className="nx-card nx-still nxloc-pad">
                    <SitePhotoGallery siteId={site.id} siteName={site.name} photos={photos} />
                  </div>
                </section>

                {site.kind === "branch" && (
                  <section className="nxdm-sec">
                    <h2>อุปกรณ์ในสาขานี้</h2>
                    <div className="nx-card nx-still nxloc-pad">
                      {total === 0 ? (
                        <p className="nxdm-note">ยังไม่มีอุปกรณ์ในสาขานี้</p>
                      ) : (
                        <>
                          <div className="nxloc-big">{total.toLocaleString()}<span>ชิ้น</span></div>
                          <div className="nxloc-stat">
                            {Object.entries(statusSummary).map(([status, count]) => (
                              <Tag key={status} tone={STATUS_TONE[status as AssetStatus]}>
                                {ASSET_STATUS_LABEL[status as AssetStatus] ?? status} {count.toLocaleString()}
                              </Tag>
                            ))}
                          </div>
                          <div className="nxdm-assets" style={{ padding: 0 }}>
                            {categorySummary.map((c) => <span key={c.code}>{c.nameTh}<b>{c.count.toLocaleString()}</b></span>)}
                          </div>
                        </>
                      )}
                      <div className="nxloc-acts">
                        <Link className="nxr-btn" href="/sites/map"><MapIcon aria-hidden="true" />ดูบนแผนที่รวม</Link>
                      </div>
                    </div>
                  </section>
                )}
              </div>
            </div>

            <section className="nxdm-sec">
              <h2>ห้อง<span>{floors.length} ชั้น · {roomCount} ห้อง</span></h2>
              <div className="nx-card nx-still nxloc-pad">
                <RoomManager siteId={site.id} floors={floors} />
              </div>
            </section>
          </DataPage>
        </div>
      </div>
    </PageShell>
  );
}
