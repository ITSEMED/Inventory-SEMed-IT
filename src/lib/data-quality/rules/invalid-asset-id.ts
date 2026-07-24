import "server-only";
import { prisma } from "@/lib/prisma";
import type { Rule } from "../types";
import { isValidAssetId } from "../predicates";

/** asset_id ผิดฟอร์แมต SSCCNNNN */
const rule: Rule = {
  id: "invalid-asset-id",
  title: "รหัสอุปกรณ์ผิดฟอร์แมต",
  description: "asset_id ไม่ตรงรูปแบบ SSCCNNNN (ตัวเลขล้วนอย่างน้อย 6 หลัก)",
  severity: "warning",
  scope: "asset",
  async run() {
    const rows = await prisma.asset.findMany({
      where: { status: { in: ["active", "spare"] } },
      select: { assetId: true, deviceName: true, brand: true },
      orderBy: { assetId: "asc" },
    });
    return rows
      .filter((a) => !isValidAssetId(a.assetId))
      .map((a) => ({
        assetId: a.assetId,
        label: `${a.assetId} · ${a.deviceName ?? a.brand ?? "-"}`,
        detail: "รหัสไม่ตรงรูปแบบ SSCCNNNN",
        href: `/assets/item/${a.assetId}`,
      }));
  },
};
export default rule;
