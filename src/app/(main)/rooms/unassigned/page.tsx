export const dynamic = "force-dynamic";

import { prisma } from "@/lib/prisma";
import { TopBar } from "@/components/layout/topbar";
import { BackLink } from "@/components/ui/back-link";
import { RoomRosterTable, type RosterRow } from "@/components/rooms/room-roster-table";

export default async function UnassignedRoomPage() {
  const assets = await prisma.asset.findMany({
    where: { status: { in: ["active", "spare"] }, floorRoomId: null },
    select: {
      assetId: true, deviceName: true, brand: true, serialNo: true, location: true, status: true,
      category: { select: { nameTh: true } },
      department: { select: { name: true } },
      assignedEmployee: { select: { fullName: true } },
    },
    orderBy: [{ departmentId: "asc" }, { assetId: "asc" }],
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

  return (
    <div className="flex flex-col">
      <TopBar title="อุปกรณ์ที่ยังไม่ระบุห้อง" subtitle={`${rows.length} เครื่อง · เรียงตามแผนกเพื่อใช้กับเครื่องมือกรอกทีเดียวทั้งแผนก`} />
      <div className="flex-1 space-y-4 p-6">
        <BackLink href="/rooms" label="กลับรายการห้อง" className="no-print" />
        <p className="text-xs text-muted-foreground">
          ข้อความในวงเล็บหลังชื่ออุปกรณ์คือช่อง &quot;สถานที่&quot; แบบข้อความเดิม — ใช้เป็นเบาะแสว่าควรผูกกับห้องไหน
        </p>
        <RoomRosterTable rows={rows} />
      </div>
    </div>
  );
}
