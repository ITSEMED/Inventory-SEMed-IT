import "server-only";
import { prisma } from "@/lib/prisma";
import type { Rule } from "../types";

/** ไม่มีวันรับเข้า — กระทบทุกอย่างที่คิดตามอายุ */
const rule: Rule = {
  id: "missing-dateadded",
  title: "ไม่มีวันรับเข้า",
  description: "ไม่มี date_added — คำนวณอายุ/ค่าเสื่อม/รอบเปลี่ยนไม่ได้",
  severity: "warning",
  scope: "asset",
  async run() {
    const rows = await prisma.asset.findMany({
      where: { status: { in: ["active", "spare"] }, dateAdded: null },
      select: { assetId: true, deviceName: true, brand: true },
      orderBy: { assetId: "asc" },
    });
    return rows.map((a) => ({
      assetId: a.assetId,
      label: `${a.assetId} · ${a.deviceName ?? a.brand ?? "-"}`,
      detail: "ไม่มีวันรับเข้า (date_added)",
      href: `/assets/item/${a.assetId}`,
    }));
  },
};
export default rule;
