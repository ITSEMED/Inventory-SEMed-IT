import "server-only";
import { prisma } from "@/lib/prisma";
import { loadSeatConsumers } from "@/lib/software/seat-usage";
import { entitledWithAddons, toAddonRow } from "@/lib/software/addons.pure";
import { todayISOInThailand } from "@/lib/utils";
import type { Rule } from "../types";

/**
 * Software license ที่มีคนใช้ seat จริงเกินจำนวนที่ซื้อไว้ (totalSeats) — ใช้ตัวนับผู้ใช้ seat เดียวกับ
 * ที่หน้า /software/[id] แสดง (loadSeatConsumers -> consumersFor(license.id, seatSource)) เพื่อให้ตัวเลข
 * ตรงกับที่เห็นบนหน้าเว็บเป๊ะ ไม่คำนวณซ้ำเอง
 *
 * สิทธิ์ที่ซื้อ = totalSeats + ที่นั่งจากแพ็กเสริมที่ยังมีผล (entitledWithAddons — สูตรเดียวกับหน้าเว็บ)
 * ข้าม license ที่ไม่ได้ระบุจำนวนสิทธิ์เลย (เทียบไม่ได้) และที่ยกเลิกใช้งานแล้ว (cancelledAt มีค่า)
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
        where: { deletedAt: null, cancelledAt: null, OR: [{ totalSeats: { not: null } }, { addons: { some: { kind: "seats" } } }] },
        select: { id: true, softwareName: true, totalSeats: true, seatSource: true, expiryDate: true, addons: true },
        orderBy: { id: "asc" },
      }),
      loadSeatConsumers(),
    ]);

    const issues: { label: string; detail: string; href: string }[] = [];
    const todayISO = todayISOInThailand();
    for (const l of licenses) {
      const used = consumersFor(l.id, l.seatSource).length;
      const total = entitledWithAddons(l.totalSeats, l.expiryDate ? l.expiryDate.toISOString().slice(0, 10) : null, l.addons.map(toAddonRow), todayISO);
      if (total != null && used > total) {
        issues.push({
          label: l.softwareName ?? `License #${l.id}`,
          detail: `ใช้ seat จริง ${used} / ${total} ที่ซื้อไว้ (เกิน ${used - total})`,
          href: `/software/${l.id}`,
        });
      }
    }
    return issues;
  },
};
export default rule;
