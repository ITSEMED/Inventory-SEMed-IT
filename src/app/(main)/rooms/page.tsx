export const dynamic = "force-dynamic";

import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { RoomSubnav } from "@/components/layout/module-subnavs";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { RoomsNxView } from "@/components/rooms/rooms-nx-view";
import { buildRoomsView } from "@/lib/rooms/room-view.pure";
import { requireAuth, hasCap } from "@/lib/actions/_session";
import { viewGate } from "@/components/layout/require-view";

export default async function RoomsPage() {
  const denied = await viewGate("asset:view");
  if (denied) return denied;
  // เดิมหน้านี้ไม่มี auth guard เลย พึ่ง middleware อย่างเดียว (bypassable — CVE-2025-29927)
  await requireAuth();
  const canBulkAssign = await hasCap("masterdata:manage");
  const [assets, sites, floors, rooms, departments] = await Promise.all([
    // เครื่องใช้งาน/สำรองทั้งหมด — เลือกเฉพาะคอลัมน์ที่ใช้อ่านเบาะแส (ไม่ถึงพันแถว)
    prisma.asset.findMany({
      where: { status: { in: ["active", "spare"] } },
      select: { siteId: true, location: true, departmentId: true, floorRoomId: true },
    }),
    prisma.site.findMany({ select: { id: true, code: true, name: true, kind: true } }),
    prisma.floorPlan.findMany({ select: { id: true, siteId: true, floorNo: true, name: true } }),
    prisma.floorRoom.findMany({
      where: { kind: "room" },
      select: { id: true, floorPlanId: true, label: true, _count: { select: { assets: true } } },
      // ลำดับห้องในชั้น = ลำดับเดินตรวจจริง
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    }),
    prisma.department.findMany({ where: { deletedAt: null }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);

  // สูตรนับทั้งหมดอยู่ที่ lib/rooms/room-view.pure.ts — action กำหนดห้องทั้งแผนกใช้ตัวเดียวกัน
  const view = buildRoomsView({
    assets, sites, floors, departments,
    rooms: rooms.map((r) => ({ id: r.id, floorPlanId: r.floorPlanId, label: r.label, count: r._count.assets })),
  });
  const roomCount = rooms.length;

  return (
    <PageShell subnav={<RoomSubnav />}
      title="อุปกรณ์ตามห้อง"
      subtitle={`${roomCount} ห้อง · ระบุห้องแล้ว ${view.assigned} เครื่อง · ยังไม่ระบุ ${view.waiting} เครื่อง`}
    >
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <RoomsNxView view={view} departments={departments} canAssign={canBulkAssign} />
        </div>
      </div>
    </PageShell>
  );
}
