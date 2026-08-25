export const dynamic = "force-dynamic";

import { notFound } from "next/navigation";
import { Printer } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { BackLink } from "@/components/ui/back-link";
import { RoomRosterTable, type RosterRow } from "@/components/rooms/room-roster-table";
import { formatDateTime, employeeDisplayName } from "@/lib/utils";
import { requireAuth } from "@/lib/actions/_session";

export default async function RoomRosterPage({ params }: { params: Promise<{ roomId: string }> }) {
  // เดิมหน้านี้ไม่มี auth guard เลย พึ่ง middleware อย่างเดียว (bypassable — CVE-2025-29927)
  await requireAuth();
  const { roomId } = await params;
  const id = Number(roomId);
  if (!Number.isFinite(id)) notFound();

  // room กับ assets ขึ้นกับ id เดียวกัน ไม่ขึ้นต่อกันเอง — ยิงคู่ขนาน
  const [room, assets] = await Promise.all([
    prisma.floorRoom.findUnique({
      where: { id },
      select: {
        id: true, label: true,
        floorPlan: { select: { name: true, site: { select: { code: true, name: true } } } },
      },
    }),
    prisma.asset.findMany({
      where: { floorRoomId: id },
      select: {
        assetId: true, deviceName: true, brand: true, serialNo: true, location: true, status: true,
        category: { select: { nameTh: true } },
        department: { select: { name: true } },
        assignedEmployee: { select: { fullName: true, nickname: true } },
      },
      orderBy: { assetId: "asc" },
    }),
  ]);
  if (!room) notFound();

  const rows: RosterRow[] = assets.map((a) => ({
    assetId: a.assetId,
    deviceName: a.deviceName,
    brand: a.brand,
    serialNo: a.serialNo,
    categoryName: a.category.nameTh,
    departmentName: a.department?.name ?? null,
    ownerName: a.assignedEmployee ? employeeDisplayName(a.assignedEmployee.fullName, a.assignedEmployee.nickname) : null,
    location: a.location,
    status: a.status,
  }));

  const roomTitle = room.label ?? "(ไม่ตั้งชื่อ)";
  const siteLabel = `${room.floorPlan.site.code} · ${room.floorPlan.site.name}`;

  return (
    <PageShell title={`ห้อง ${roomTitle}`} subtitle={`${siteLabel} · ${room.floorPlan.name} · ${rows.length} เครื่อง`}>
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <BackLink href="/rooms" label="กลับรายการห้อง" />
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
    </PageShell>
  );
}
