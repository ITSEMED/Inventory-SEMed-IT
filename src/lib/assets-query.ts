import { prisma } from "@/lib/prisma";
import type { AssetRow } from "@/components/assets/asset-list-table";

/** Fetch assets of a category, mapped to the client table row shape, + departments. */
export async function getCategoryAssets(code: string): Promise<{
  rows: AssetRow[];
  departments: { id: number; name: string }[];
  stats: { total: number; active: number; spare: number; repair: number; retired: number };
}> {
  const [assets, departments] = await Promise.all([
    prisma.asset.findMany({
      where: { category: { code } },
      include: {
        department: { select: { name: true } },
        assignedEmployee: { select: { fullName: true } },
        upsDetails: { select: { nextBatteryChangeDate: true } },
        parentAsset: { select: { assetId: true } },
      },
      orderBy: { assetId: "asc" },
    }),
    prisma.department.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);

  const rows: AssetRow[] = assets.map((a) => ({
    id: a.id,
    assetId: a.assetId,
    itemType: a.itemType,
    deviceName: a.deviceName,
    brand: a.brand,
    series: a.series,
    serialNo: a.serialNo,
    location: a.location,
    status: a.status,
    warrantyEnd: a.warrantyEnd,
    assignedDate: a.assignedDate,
    purchasePrice: a.purchasePrice ? Number(a.purchasePrice) : null,
    remark: a.remark,
    assignedEmployee: a.assignedEmployee,
    department: a.department,
    upsNextBattery: a.upsDetails?.nextBatteryChangeDate ?? null,
    parentComputer: a.parentAsset ? { assetId: a.parentAsset.assetId } : null,
  }));

  const stats = {
    total: rows.length,
    active: rows.filter((r) => r.status === "active").length,
    spare: rows.filter((r) => r.status === "spare").length,
    repair: rows.filter((r) => r.status === "repair").length,
    retired: rows.filter((r) => r.status === "retired").length,
  };

  return { rows, departments, stats };
}
