export const dynamic = "force-dynamic";

import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { RoomSubnav } from "@/components/layout/module-subnavs";
import { BackLink } from "@/components/ui/back-link";
import { RoomRosterTable, type RosterRow } from "@/components/rooms/room-roster-table";
import { requireAuth } from "@/lib/actions/_session";
import { employeeDisplayName } from "@/lib/utils";
import { CLUE_LABEL, buildPlanIndex, floorNote, isClueKind, matchesUnassignedFilter, placeAsset, type UnassignedFilter } from "@/lib/rooms/room-view.pure";

export default async function UnassignedRoomPage({ searchParams }: { searchParams: Promise<{ clue?: string; b?: string; floor?: string }> }) {
  // เดิมหน้านี้ไม่มี auth guard เลย พึ่ง middleware อย่างเดียว (bypassable — CVE-2025-29927)
  await requireAuth();
  const sp = await searchParams;
  // ตัวกรองจากหน้า /rooms (แถบเบาะแส · ชั้นในผังตึก · "ไม่บอกชั้น" ของอาคาร) — กลุ่มมาจาก lib/rooms/room-view.pure.ts ที่เดียว
  const floorId = Number(sp.floor);
  const filter: UnassignedFilter | null = isClueKind(sp.clue)
    ? { clue: sp.clue, building: sp.b || undefined, floorId: Number.isInteger(floorId) && floorId > 0 ? floorId : undefined }
    : null;

  const [assets, sites, floors] = await Promise.all([
    prisma.asset.findMany({
      where: { status: { in: ["active", "spare"] }, floorRoomId: null },
      select: {
        assetId: true, deviceName: true, brand: true, serialNo: true, location: true, status: true, siteId: true,
        category: { select: { nameTh: true } },
        department: { select: { name: true } },
        assignedEmployee: { select: { fullName: true, nickname: true } },
      },
      orderBy: [{ departmentId: "asc" }, { assetId: "asc" }],
    }),
    filter ? prisma.site.findMany({ select: { id: true, code: true, name: true, kind: true } }) : [],
    filter ? prisma.floorPlan.findMany({ select: { id: true, siteId: true, floorNo: true, name: true } }) : [],
  ]);

  const index = filter ? buildPlanIndex(sites, floors) : null;
  const shown = filter && index ? assets.filter((a) => matchesUnassignedFilter(placeAsset(a, index), filter)) : assets;

  const rows: RosterRow[] = shown.map((a) => ({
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

  let filterLabel: string | null = null;
  if (filter) {
    const floor = filter.floorId != null ? floors.find((f) => f.id === filter.floorId) : undefined;
    const site = floor ? sites.find((s) => s.id === floor.siteId) : undefined;
    if (floor && site) {
      const note = floorNote(floor.name);
      filterLabel = `${site.name} · ชั้น ${floor.floorNo}${note ? ` · ${note}` : ""}`;
    } else {
      filterLabel = filter.building ? `${CLUE_LABEL[filter.clue]} · อาคาร ${filter.building}` : CLUE_LABEL[filter.clue];
    }
  }

  return (
    <PageShell subnav={<RoomSubnav />} title="อุปกรณ์ที่ยังไม่ระบุห้อง"
      subtitle={filterLabel
        ? `${filterLabel} · ${rows.length} จาก ${assets.length} เครื่อง`
        : `${rows.length} เครื่อง · เรียงตามแผนกเพื่อใช้กับเครื่องมือกรอกทีเดียวทั้งแผนก`}>
      <BackLink href="/rooms" label="กลับรายการห้อง" className="no-print" />
      {filterLabel && (
        <p className="no-print text-xs text-muted-foreground">
          กำลังแสดงเฉพาะกลุ่ม <span className="font-medium text-foreground">{filterLabel}</span> ·{" "}
          <Link href="/rooms/unassigned" className="text-primary hover:underline">แสดงทั้งหมด {assets.length} เครื่อง</Link>
        </p>
      )}
      <p className="text-xs text-muted-foreground">
        ข้อความในวงเล็บหลังชื่ออุปกรณ์คือช่อง &quot;สถานที่&quot; แบบข้อความเดิม — ใช้เป็นเบาะแสว่าควรผูกกับห้องไหน
      </p>
      <RoomRosterTable rows={rows} />
    </PageShell>
  );
}
