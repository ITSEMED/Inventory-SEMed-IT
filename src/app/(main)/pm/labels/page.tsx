import { prisma } from "@/lib/prisma";
import { TopBar } from "@/components/layout/topbar";
import { PmLabelPicker, type PmLabelAssetRow } from "./pm-label-picker";

export const dynamic = "force-dynamic";

const PM_CATEGORY_CODES = ["01", "14", "10", "11", "13", "12"]; // computer/printer/access-control/ap/network/cctv

export default async function PmLabelsPage() {
  const assets = await prisma.asset.findMany({
    where: { category: { code: { in: PM_CATEGORY_CODES } }, status: { in: ["active", "spare", "repair"] } },
    select: {
      id: true, assetId: true, deviceName: true, pmPublicToken: true,
      category: { select: { nameTh: true } },
      department: { select: { name: true } },
    },
    orderBy: { assetId: "asc" },
  });

  const rows: PmLabelAssetRow[] = assets.map((a) => ({
    id: a.id,
    assetId: a.assetId,
    deviceName: a.deviceName ?? a.assetId,
    categoryName: a.category.nameTh,
    departmentName: a.department?.name ?? null,
    hasToken: a.pmPublicToken != null,
  }));

  return (
    <div className="flex flex-col">
      <TopBar
        title="พิมพ์สติ๊กเกอร์ QR (PM)"
        subtitle="เลือกอุปกรณ์แล้วพิมพ์สติ๊กเกอร์ QR ประวัติการตรวจเช็ค — ติดครั้งเดียวตลอดชีพเครื่อง"
      />
      <PmLabelPicker rows={rows} />
    </div>
  );
}
