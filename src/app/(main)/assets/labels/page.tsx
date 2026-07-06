import { prisma } from "@/lib/prisma";
import { TopBar } from "@/components/layout/topbar";
import { LabelGenerator, type LabelAssetRow } from "./label-generator";

export const dynamic = "force-dynamic";

export default async function AssetLabelsPage() {
  const [assets, categories] = await Promise.all([
    prisma.asset.findMany({
      include: {
        category: true,
        department: true,
        assignedEmployee: true,
        site: true,
      },
      orderBy: { assetId: "asc" },
    }),
    prisma.assetCategory.findMany({ orderBy: { code: "asc" } }),
  ]);

  const rows: LabelAssetRow[] = assets.map((a) => ({
    assetId: a.assetId,
    deviceName: a.deviceName ?? "",
    brand: a.brand ?? "",
    series: a.series ?? "",
    serialNo: a.serialNo ?? "",
    location: a.location ?? "",
    status: a.status,
    warrantyEnd: a.warrantyEnd ? a.warrantyEnd.toISOString().slice(0, 10) : "",
    purchasePrice: a.purchasePrice != null ? Number(a.purchasePrice) : null,
    category: a.category?.nameTh ?? "",
    department: a.department?.name ?? "",
    assignedTo: a.assignedEmployee?.fullName ?? "",
    site: a.site?.name ?? "",
  }));

  const categoryOptions = categories.map((c) => c.nameTh);

  return (
    <div className="flex flex-col">
      <TopBar
        title="พิมพ์ป้าย Barcode (Code 39)"
        subtitle="สร้าง Barcode Code 39 สำหรับติดอุปกรณ์ + Export สำหรับ Brother P-touch"
      />
      <LabelGenerator rows={rows} categories={categoryOptions} />
    </div>
  );
}
