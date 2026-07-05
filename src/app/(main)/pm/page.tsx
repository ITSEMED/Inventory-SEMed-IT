import { prisma } from "@/lib/prisma";
import { TopBar } from "@/components/layout/topbar";
import { PmTable, type PmRow } from "@/components/pm/pm-table";

export const dynamic = "force-dynamic";

export default async function PmPage() {
  const assets = await prisma.asset.findMany({
    where: { status: { notIn: ["retired", "lost"] } },
    include: { category: { select: { nameTh: true, code: true } }, inspections: { select: { fiscalYear: true } } },
    orderBy: { assetId: "asc" },
  });

  const rows: PmRow[] = assets.map((a) => ({
    id: a.id,
    assetId: a.assetId,
    deviceName: a.deviceName,
    brand: a.brand,
    categoryName: a.category.nameTh,
    categoryCode: a.category.code,
    location: a.location,
    inspectedYears: a.inspections.map((i) => i.fiscalYear),
  }));

  const nowBE = new Date().getFullYear() + 543;
  const years = [nowBE, nowBE - 1, nowBE - 2, nowBE - 3];

  return (
    <div className="flex flex-col">
      <TopBar title="ตรวจเช็คประจำปี (PM)" subtitle={`${rows.length} อุปกรณ์ · บันทึกผลตรวจรายปี`} />
      <div className="flex-1 p-6">
        <PmTable rows={rows} years={years} />
      </div>
    </div>
  );
}
