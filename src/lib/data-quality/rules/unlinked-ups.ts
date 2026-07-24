import "server-only";
import { prisma } from "@/lib/prisma";
import type { Rule } from "../types";

/** คอมพิวเตอร์ (หมวด 01) active ที่ไม่มี UPS (หมวด 05) ผูกเป็นลูก */
const rule: Rule = {
  id: "unlinked-ups",
  title: "คอมพิวเตอร์ไม่ผูก UPS",
  description: "เครื่องคอมพิวเตอร์ที่ใช้งานอยู่ แต่ไม่มีเครื่องสำรองไฟ (UPS) ผูกไว้",
  severity: "info",
  scope: "computer",
  async run() {
    const rows = await prisma.asset.findMany({
      where: {
        status: "active",
        category: { code: "01" },
        linkedChildren: { none: { category: { code: "05" } } },
      },
      select: { assetId: true, deviceName: true, brand: true },
      orderBy: { assetId: "asc" },
    });
    return rows.map((a) => ({
      assetId: a.assetId,
      label: `${a.assetId} · ${a.deviceName ?? a.brand ?? "คอมพิวเตอร์"}`,
      detail: "ไม่มี UPS ผูกกับเครื่องนี้",
      href: `/assets/item/${a.assetId}`,
    }));
  },
};
export default rule;
