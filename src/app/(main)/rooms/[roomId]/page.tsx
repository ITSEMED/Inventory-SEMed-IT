export const dynamic = "force-dynamic";

import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { RoomRosterTable, type RosterRow } from "@/components/rooms/room-roster-table";
import { RoomNxView } from "@/components/rooms/rooms-sub-nx-view";
import { formatDateTime } from "@/lib/utils";
import { requireAuth, hasCap } from "@/lib/actions/_session";
import { buildPlanIndex, floorNote } from "@/lib/rooms/room-view.pure";
import { ROOM_ASSET_SELECT, toRoomAssetRow } from "@/lib/rooms/room-asset-row";
import { viewGate } from "@/components/layout/require-view";

export default async function RoomRosterPage({ params }: { params: Promise<{ roomId: string }> }) {
  const denied = await viewGate("asset:view");
  if (denied) return denied;
  // เดิมหน้านี้ไม่มี auth guard เลย พึ่ง middleware อย่างเดียว (bypassable — CVE-2025-29927)
  await requireAuth();
  const { roomId } = await params;
  const id = Number(roomId);
  if (!Number.isInteger(id) || id <= 0) notFound();

  const room = await prisma.floorRoom.findUnique({
    where: { id },
    select: {
      id: true, label: true, floorPlanId: true,
      floorPlan: { select: { id: true, siteId: true, floorNo: true, name: true, site: { select: { code: true, name: true } } } },
    },
  });
  if (!room) notFound();

  const [canAssign, assets, waiting, sites, siblings] = await Promise.all([
    hasCap("asset:update"),
    prisma.asset.findMany({ where: { floorRoomId: id }, select: ROOM_ASSET_SELECT, orderBy: { assetId: "asc" } }),
    // เครื่องที่ยังไม่ระบุห้อง — คัดเฉพาะที่ช่องสถานที่เดิมชี้มาชั้นนี้ด้วย placeAsset ข้างล่าง
    prisma.asset.findMany({
      where: { status: { in: ["active", "spare"] }, floorRoomId: null },
      select: ROOM_ASSET_SELECT,
      orderBy: { assetId: "asc" },
    }),
    prisma.site.findMany({ select: { id: true, code: true, name: true, kind: true } }),
    // ห้องของชั้นเดียวกัน ตามลำดับเดินตรวจ — เรียงแบบเดียวกับหน้า /rooms
    prisma.floorRoom.findMany({
      where: { floorPlanId: room.floorPlanId, kind: "room" },
      select: { id: true, label: true },
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    }),
  ]);

  const fp = room.floorPlan;
  const index = buildPlanIndex(sites, [{ id: fp.id, siteId: fp.siteId, floorNo: fp.floorNo, name: fp.name }]);
  const inRoom = assets.map((a) => toRoomAssetRow(a, index));
  const candidates = waiting.map((a) => toRoomAssetRow(a, index)).filter((r) => r.kind === "floor" && r.floorId === fp.id);

  const name = (label: string | null) => label?.trim() || "(ไม่ตั้งชื่อ)";
  const at = siblings.findIndex((r) => r.id === id);
  const near = (r: (typeof siblings)[number] | undefined) => (r ? { id: r.id, label: name(r.label) } : null);
  const roomTitle = name(room.label);
  // ชื่อห้องส่วนใหญ่ขึ้นต้นด้วย "ห้อง" อยู่แล้ว — ไม่เติมซ้ำเป็น "ห้อง ห้องเวชระเบียน"
  const roomHeading = roomTitle.startsWith("ห้อง") ? roomTitle : `ห้อง ${roomTitle}`;
  const note = floorNote(fp.name);
  const place = `${fp.site.name} · ชั้น ${fp.floorNo}${note ? ` · ${note}` : ""}`;

  // ใบตรวจนับบนกระดาษ: ตารางมีช่องติ๊กแบบเดิม (แสดงเฉพาะตอนพิมพ์)
  const printRows: RosterRow[] = inRoom.map((r) => ({
    assetId: r.assetId, deviceName: r.deviceName, brand: r.model || null, serialNo: r.serialNo,
    categoryName: r.category, departmentName: r.department, ownerName: r.owner, location: r.location,
    status: assets.find((a) => a.assetId === r.assetId)?.status ?? "active",
  }));

  return (
    <PageShell title={roomHeading} subtitle={`${place} · ${inRoom.length} เครื่อง`}>
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <RoomNxView
            room={{ id, label: roomTitle, place, order: at + 1, total: siblings.length, prev: near(siblings[at - 1]), next: near(siblings[at + 1]) }}
            inRoom={inRoom} candidates={candidates} canAssign={canAssign}
          />
        </div>
      </div>

      <div className="print-only print-root space-y-3">
        <div>
          <h1 className="font-manrope text-lg font-bold">ใบตรวจนับอุปกรณ์ · {roomHeading}</h1>
          <p className="text-xs text-muted-foreground">{place} · พิมพ์เมื่อ {formatDateTime(new Date())}</p>
        </div>
        <RoomRosterTable rows={printRows} />
      </div>
    </PageShell>
  );
}
