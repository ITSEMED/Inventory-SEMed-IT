export const dynamic = "force-dynamic";

import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Printer } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { TopBar } from "@/components/layout/topbar";
import { RoomRosterTable, type RosterRow } from "@/components/rooms/room-roster-table";
import { formatDateTime } from "@/lib/utils";

export default async function RoomRosterPage({ params }: { params: Promise<{ roomId: string }> }) {
  const { roomId } = await params;
  const id = Number(roomId);
  if (!Number.isFinite(id)) notFound();

  const room = await prisma.floorRoom.findUnique({
    where: { id },
    select: {
      id: true, label: true,
      floorPlan: { select: { name: true, site: { select: { code: true, name: true } } } },
    },
  });
  if (!room) notFound();

  const assets = await prisma.asset.findMany({
    where: { floorRoomId: id },
    select: {
      assetId: true, deviceName: true, brand: true, serialNo: true, location: true, status: true,
      category: { select: { nameTh: true } },
      department: { select: { name: true } },
      assignedEmployee: { select: { fullName: true } },
    },
    orderBy: { assetId: "asc" },
  });

  const rows: RosterRow[] = assets.map((a) => ({
    assetId: a.assetId,
    deviceName: a.deviceName,
    brand: a.brand,
    serialNo: a.serialNo,
    categoryName: a.category.nameTh,
    departmentName: a.department?.name ?? null,
    ownerName: a.assignedEmployee?.fullName ?? null,
    location: a.location,
    status: a.status,
  }));

  const roomTitle = room.label ?? "(ไม่ตั้งชื่อ)";
  const siteLabel = `${room.floorPlan.site.code} · ${room.floorPlan.site.name}`;

  return (
    <div className="flex flex-col">
      <TopBar title={`ห้อง ${roomTitle}`} subtitle={`${siteLabel} · ${room.floorPlan.name} · ${rows.length} เครื่อง`} />
      <div className="flex-1 space-y-4 p-6">
        <div className="no-print flex flex-wrap items-center justify-between gap-3">
          <Link href="/rooms" className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-3.5 w-3.5" /> กลับรายการห้อง
          </Link>
          <span className="inline-flex items-center gap-1.5 text-2xs text-muted-foreground">
            <Printer className="h-3.5 w-3.5" /> สั่งพิมพ์หน้านี้ไปเดินตรวจนับได้ (มีช่องติ๊ก)
          </span>
        </div>

        <div className="print-root space-y-3">
          <div className="hidden print:block">
            <h1 className="font-manrope text-lg font-bold">ใบตรวจนับอุปกรณ์ · ห้อง {roomTitle}</h1>
            <p className="text-xs text-muted-foreground">{siteLabel} · {room.floorPlan.name} · พิมพ์เมื่อ {formatDateTime(new Date())}</p>
          </div>
          <RoomRosterTable rows={rows} />
        </div>
      </div>
    </div>
  );
}
