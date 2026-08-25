export const dynamic = "force-dynamic";

import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { RoomSubnav } from "@/components/layout/module-subnavs";
import { BackLink } from "@/components/ui/back-link";
import { RoomRosterTable, type RosterRow } from "@/components/rooms/room-roster-table";
import { requireAuth } from "@/lib/actions/_session";
import { employeeDisplayName } from "@/lib/utils";

export default async function UnassignedRoomPage() {
  // เดิมหน้านี้ไม่มี auth guard เลย พึ่ง middleware อย่างเดียว (bypassable — CVE-2025-29927)
  await requireAuth();
  const assets = await prisma.asset.findMany({
    where: { status: { in: ["active", "spare"] }, floorRoomId: null },
    select: {
      assetId: true, deviceName: true, brand: true, serialNo: true, location: true, status: true,
      category: { select: { nameTh: true } },
      department: { select: { name: true } },
      assignedEmployee: { select: { fullName: true, nickname: true } },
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
    ownerName: a.assignedEmployee ? employeeDisplayName(a.assignedEmployee.fullName, a.assignedEmployee.nickname) : null,
    location: a.location,
    status: a.status,
  }));

  return (
    <PageShell subnav={<RoomSubnav />} title="อุปกรณ์ที่ยังไม่ระบุห้อง" subtitle={`${rows.length} เครื่อง · เรียงตามแผนกเพื่อใช้กับเครื่องมือกรอกทีเดียวทั้งแผนก`}>
      <BackLink href="/rooms" label="กลับรายการห้อง" className="no-print" />
      <p className="text-xs text-muted-foreground">
        ข้อความในวงเล็บหลังชื่ออุปกรณ์คือช่อง &quot;สถานที่&quot; แบบข้อความเดิม — ใช้เป็นเบาะแสว่าควรผูกกับห้องไหน
      </p>
      <RoomRosterTable rows={rows} />
    </PageShell>
  );
}
