import "server-only";
import { prisma } from "@/lib/prisma";
import { loadSeatConsumers } from "@/lib/software/seat-usage";
import type { Rule } from "../types";

/**
 * Software license ที่มีคนใช้ seat จริงเกินจำนวนที่ซื้อไว้ (totalSeats) — ใช้ตัวนับผู้ใช้ seat เดียวกับ
 * ที่หน้า /software/[id] แสดง (loadSeatConsumers -> consumersFor(license.id, seatSource)) เพื่อให้ตัวเลข
 * ตรงกับที่เห็นบนหน้าเว็บเป๊ะ ไม่คำนวณซ้ำเอง
 *
 * ข้าม license ที่ไม่ได้ตั้ง totalSeats ไว้ (เทียบไม่ได้) และที่ยกเลิกใช้งานแล้ว (cancelledAt มีค่า)
 */
const rule: Rule = {
  id: "software-license-overallocated",
  title: "Software license ใช้ seat เกินจำนวนที่ซื้อไว้",
  description: "จำนวนผู้ใช้ seat จริง (เครื่อง/พนักงาน/ที่นั่งเพิ่มมือ) เกิน totalSeats ที่ตั้งไว้ของลิขสิทธิ์นั้น",
  severity: "warning",
  scope: "software",
  async run() {
    const [licenses, consumersFor] = await Promise.all([
      prisma.softwareLicense.findMany({
        where: { deletedAt: null, cancelledAt: null, totalSeats: { not: null } },
        select: { id: true, softwareName: true, totalSeats: true, seatSource: true },
        orderBy: { id: "asc" },
      }),
      loadSeatConsumers(),
    ]);

    const issues: { label: string; detail: string; href: string }[] = [];
    for (const l of licenses) {
      const used = consumersFor(l.id, l.seatSource).length;
      if (l.totalSeats != null && used > l.totalSeats) {
        issues.push({
          label: l.softwareName ?? `License #${l.id}`,
          detail: `ใช้ seat จริง ${used} / ${l.totalSeats} ที่ซื้อไว้ (เกิน ${used - l.totalSeats})`,
          href: `/software/${l.id}`,
        });
      }
    }
    return issues;
  },
};
export default rule;
