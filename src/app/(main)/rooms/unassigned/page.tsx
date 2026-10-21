export const dynamic = "force-dynamic";

import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { RoomSubnav } from "@/components/layout/module-subnavs";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { UnassignedNxView } from "@/components/rooms/rooms-sub-nx-view";
import { requireAuth, hasCap } from "@/lib/actions/_session";
import { buildPlanIndex, isClueKind } from "@/lib/rooms/room-view.pure";
import { ROOM_ASSET_SELECT, toRoomAssetRow } from "@/lib/rooms/room-asset-row";
import { viewGate } from "@/components/layout/require-view";

export default async function UnassignedRoomPage({ searchParams }: { searchParams: Promise<{ clue?: string; b?: string; floor?: string }> }) {
  const denied = await viewGate("asset:view");
  if (denied) return denied;
  // เดิมหน้านี้ไม่มี auth guard เลย พึ่ง middleware อย่างเดียว (bypassable — CVE-2025-29927)
  await requireAuth();
  const sp = await searchParams;
  const canAssign = await hasCap("asset:update");

  const [assets, sites, floors, rooms] = await Promise.all([
    prisma.asset.findMany({
      where: { status: { in: ["active", "spare"] }, floorRoomId: null },
      select: ROOM_ASSET_SELECT,
      orderBy: { assetId: "asc" },
    }),
    prisma.site.findMany({ select: { id: true, code: true, name: true, kind: true } }),
    prisma.floorPlan.findMany({ select: { id: true, siteId: true, floorNo: true, name: true }, orderBy: [{ siteId: "asc" }, { floorNo: "asc" }] }),
    // ห้องที่เลือกเป็นปลายทางได้ — เงื่อนไขเดียวกับ listRoomOptions (lib/actions/asset-room.ts)
    prisma.floorRoom.findMany({
      where: { kind: "room", assignable: true },
      select: { id: true, label: true, floorPlanId: true },
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    }),
  ]);

  // กลุ่มเบาะแสของแต่ละเครื่องมาจาก lib/rooms/room-view.pure.ts ที่เดียวกับตัวเลขของหน้า /rooms
  const index = buildPlanIndex(sites, floors);
  const rows = assets.map((a) => toRoomAssetRow(a, index));
  const floorLabels = floors.map((f) => ({ id: f.id, label: `${sites.find((s) => s.id === f.siteId)?.name ?? ""} · ชั้น ${f.floorNo}` }));
  const roomPicks = floorLabels.flatMap((f) =>
    rooms.filter((r) => r.floorPlanId === f.id).map((r) => ({ id: r.id, label: r.label?.trim() || "(ไม่ตั้งชื่อ)", group: f.label })));

  // ตัวกรองตั้งต้นจากหน้า /rooms: ?clue=<กลุ่ม>[&floor=<id ผังชั้น>][&b=<รหัสอาคาร>]
  const floorId = Number(sp.floor);
  const initial = {
    kind: isClueKind(sp.clue) ? sp.clue : null,
    floorId: Number.isInteger(floorId) && floors.some((f) => f.id === floorId) ? floorId : null,
    building: sp.b || null,
  };

  return (
    <PageShell subnav={<RoomSubnav />} title="อุปกรณ์ที่ยังไม่ระบุห้อง" subtitle={`${rows.length} เครื่อง · สถานะใช้งานและสำรอง`}>
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <UnassignedNxView rows={rows} floors={floorLabels} rooms={roomPicks} canAssign={canAssign} initial={initial} />
        </div>
      </div>
    </PageShell>
  );
}
