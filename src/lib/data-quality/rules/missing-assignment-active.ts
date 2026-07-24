import "server-only";
import { prisma } from "@/lib/prisma";
import type { Rule } from "../types";

/** active แต่ไม่มีแผนก/สถานที่ */
const rule: Rule = {
  id: "missing-assignment-active",
  title: "ใช้งานอยู่แต่ไม่ระบุแผนก/ที่ตั้ง",
  description: "อุปกรณ์ active ที่ไม่มี department หรือ location",
  severity: "warning",
  scope: "asset",
  async run() {
    const rows = await prisma.asset.findMany({
      where: {
        status: "active",
        OR: [{ departmentId: null }, { location: null }, { location: "" }],
      },
      select: { assetId: true, deviceName: true, brand: true, departmentId: true, location: true },
      orderBy: { assetId: "asc" },
    });
    return rows.map((a) => {
      const missing = [
        a.departmentId == null ? "แผนก" : null,
        !a.location ? "ที่ตั้ง" : null,
      ].filter(Boolean);
      return {
        assetId: a.assetId,
        label: `${a.assetId} · ${a.deviceName ?? a.brand ?? "-"}`,
        detail: `ไม่ระบุ: ${missing.join(", ")}`,
        href: `/assets/item/${a.assetId}`,
      };
    });
  },
};
export default rule;
