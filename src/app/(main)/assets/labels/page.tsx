import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { nxFontVars } from "@/styles/nx-fonts";
import { NxFx } from "@/components/nx/nx-fx";
import { LabelGenerator, type LabelAssetRow } from "./label-generator";
import { viewGate } from "@/components/layout/require-view";

export const dynamic = "force-dynamic";

export default async function AssetLabelsPage() {
  const denied = await viewGate("asset:view");
  if (denied) return denied;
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

  // ธีม nx — แบบที่อนุมัติ: docs/mockups/asset-labels-nx-minimal.html (แบบ A "เทปที่กำลังจะออกจากเครื่อง")
  return (
    <PageShell title="พิมพ์ป้าย Barcode (Code 39)" subtitle={`ทั้งทะเบียน ${rows.length} ชิ้น · เทป Brother 40×18 มม.`}>
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <LabelGenerator rows={rows} categories={categoryOptions} />
        </div>
      </div>
    </PageShell>
  );
}
