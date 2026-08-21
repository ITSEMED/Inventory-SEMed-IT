export const dynamic = "force-dynamic";

import Link from "next/link";
import { DoorOpen, ArrowRight, PackageSearch } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { RoomSubnav } from "@/components/layout/module-subnavs";
import { BulkAssignRoom } from "@/components/rooms/bulk-assign-room";
import type { RoomOption } from "@/lib/actions/asset-room";
import { requireAuth, hasCap } from "@/lib/actions/_session";

export default async function RoomsPage() {
  // เดิมหน้านี้ไม่มี auth guard เลย พึ่ง middleware อย่างเดียว (bypassable — CVE-2025-29927)
  await requireAuth();
  const canBulkAssign = await hasCap("masterdata:manage");
  const [rooms, departments, sites, unassignedCount] = await Promise.all([
    prisma.floorRoom.findMany({
      where: { kind: "room" },
      select: {
        id: true, label: true, accent: true,
        floorPlan: { select: { name: true, floorNo: true, site: { select: { id: true, code: true, name: true } } } },
        _count: { select: { assets: true } },
      },
      orderBy: [{ floorPlan: { siteId: "asc" } }, { floorPlan: { floorNo: "asc" } }, { sortOrder: "asc" }],
    }),
    prisma.department.findMany({ where: { deletedAt: null }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.site.findMany({ select: { id: true, code: true, name: true }, orderBy: { code: "asc" } }),
    prisma.asset.count({ where: { status: { in: ["active", "spare"] }, floorRoomId: null } }),
  ]);

  const roomOptions: RoomOption[] = rooms.map((r) => ({
    id: r.id,
    label: `${r.floorPlan.name} · ${r.label ?? "(ไม่ตั้งชื่อ)"}`,
    siteId: r.floorPlan.site.id,
    floorNo: r.floorPlan.floorNo,
  }));

  // จัดกลุ่มตามอาคาร → ชั้น เพื่อให้ไล่เดินตรวจได้ตามลำดับจริง
  const bySite = new Map<string, typeof rooms>();
  for (const r of rooms) {
    const k = `${r.floorPlan.site.code} · ${r.floorPlan.site.name}`;
    bySite.set(k, [...(bySite.get(k) ?? []), r]);
  }

  const totalAssigned = rooms.reduce((s, r) => s + r._count.assets, 0);

  return (
    <PageShell subnav={<RoomSubnav />}
      title="อุปกรณ์ตามห้อง"
      subtitle={`${rooms.length} ห้อง · ระบุห้องแล้ว ${totalAssigned} เครื่อง · ยังไม่ระบุ ${unassignedCount} เครื่อง`}
      // ระยะห่างเดิมของหน้านี้ต่างจากมาตรฐาน (space-y-4) — คงไว้ก่อนเพื่อไม่ให้หน้าตาเปลี่ยนพร้อมการกวาด
      className="space-y-5 p-4 md:p-6"
    >
        {canBulkAssign && <BulkAssignRoom departments={departments} sites={sites} rooms={roomOptions} />}

        {rooms.length === 0 ? (
          <div className="surface p-8 text-center">
            <p className="text-sm text-muted-foreground">
              ยังไม่มีห้องในระบบ — วาดห้องบนแผนผังชั้นก่อนที่หน้า{" "}
              <Link href="/network/floorplan" className="text-primary hover:underline">แผนผัง 3D อาคาร</Link>
            </p>
          </div>
        ) : (
          Array.from(bySite.entries()).map(([siteName, list]) => (
            <section key={siteName} className="space-y-3">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{siteName}</h2>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {list.map((r) => (
                  <Link key={r.id} href={`/rooms/${r.id}`}
                    className="surface surface-interactive flex items-center justify-between gap-3 p-4">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-primary/20 bg-primary/[0.06] text-primary">
                        <DoorOpen className="h-[18px] w-[18px]" />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-foreground">{r.label ?? "(ไม่ตั้งชื่อ)"}</p>
                        <p className="truncate text-2xs text-muted-foreground">{r.floorPlan.name}</p>
                      </div>
                    </div>
                    <span className="shrink-0 font-manrope text-xl font-bold tabular-nums text-foreground">{r._count.assets}</span>
                  </Link>
                ))}
              </div>
            </section>
          ))
        )}

        {unassignedCount > 0 && (
          <Link href="/rooms/unassigned" className="surface surface-interactive flex items-center justify-between p-4">
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-warm/30 bg-warm/10 text-warm">
                <PackageSearch className="h-[18px] w-[18px]" />
              </span>
              <span className="text-xs font-medium text-foreground">อุปกรณ์ที่ยังไม่ระบุห้อง</span>
            </div>
            <span className="flex items-center gap-2">
              <span className="font-manrope text-xl font-bold tabular-nums text-foreground">{unassignedCount}</span>
              <ArrowRight className="h-4 w-4 text-muted-foreground" />
            </span>
          </Link>
        )}
    </PageShell>
  );
}
