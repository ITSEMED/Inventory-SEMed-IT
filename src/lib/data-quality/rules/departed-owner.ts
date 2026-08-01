import "server-only";
import { prisma } from "@/lib/prisma";
import type { Rule } from "../types";

/**
 * ของที่ยังใช้งานอยู่ แต่ผู้ถือครองลาออก/ถูกลบไปแล้ว
 *
 * ต่างจาก orphan-owner ตรงทิศทาง:
 *   orphan-owner  = สถานะบอกว่าเลิกใช้แล้ว (spare/retired/lost) แต่ยังค้างเจ้าของ
 *   departed-owner = สถานะบอกว่ายังใช้อยู่ (active) แต่เจ้าของไม่อยู่แล้ว
 *
 * critical เพราะเป็นของที่ "หายไปจากเรดาร์" จริง ๆ — ไม่มีคนรับผิดชอบแต่ระบบยังนับว่าใช้งานอยู่
 * เป็นช่องทางที่อุปกรณ์หายแล้วไม่มีใครรู้ตัวจนถึงรอบตรวจนับประจำปี
 */
const rule: Rule = {
  id: "departed-owner",
  title: "ผู้ถือครองลาออกแล้ว แต่ของยังใช้งานอยู่",
  description: "อุปกรณ์สถานะใช้งาน แต่พนักงานที่ถือครองถูกปิดใช้งานหรือลบออกจากระบบแล้ว (ต้องตามคืนหรือโอนให้คนใหม่)",
  severity: "critical",
  scope: "asset",
  async run() {
    const rows = await prisma.asset.findMany({
      where: {
        status: "active",
        assignedTo: { not: null },
        assignedEmployee: { OR: [{ isActive: false }, { deletedAt: { not: null } }] },
      },
      select: {
        assetId: true,
        deviceName: true,
        brand: true,
        assignedEmployee: { select: { fullName: true, isActive: true, deletedAt: true } },
      },
      orderBy: { assetId: "asc" },
    });

    return rows.map((a) => {
      const emp = a.assignedEmployee;
      const why = emp?.deletedAt ? "ถูกลบออกจากระบบ" : "ถูกปิดใช้งาน";
      return {
        assetId: a.assetId,
        label: `${a.assetId} · ${a.deviceName ?? a.brand ?? "-"}`,
        detail: `ถือครองโดย ${emp?.fullName ?? "-"} ซึ่ง${why}แล้ว`,
        href: `/assets/item/${a.assetId}`,
      };
    });
  },
};
export default rule;
