import "server-only";
import { prisma } from "@/lib/prisma";
import type { Rule } from "../types";

/**
 * ใบซ่อมที่ปิดงานแล้ว (status=returned) แต่ไม่มี `outcome` เชิงโครงสร้าง — รายงานที่จัดกลุ่มตามผล
 * การซ่อม (ซ่อมสำเร็จ/ซ่อมไม่ได้/ได้ของทดแทน) จะนับใบพวกนี้ไม่ได้เลย และดูย้อนหลังไม่รู้ว่าจบยังไง
 * นอกจากอ่านข้อความอิสระในช่อง "รายละเอียดเพิ่มเติม" เอาเอง
 *
 * ต้นเหตุเดิม: ไดอะล็อก "รับกลับจากซ่อม" ที่หน้าอุปกรณ์ปิดใบได้โดยไม่ส่ง outcome ไปเลย (ช่องที่ชื่อ
 * "ผลการซ่อม" ที่นั่นเป็น Textarea = resolution คนละฟิลด์กับ Select ที่หน้า /repairs) — แก้แล้ว
 * 2569-09-15 กฎนี้ไว้ดักใบเก่าที่ปิดไปก่อนหน้า
 */
const rule: Rule = {
  id: "repair-closed-without-outcome",
  title: "ใบซ่อมปิดงานแล้วแต่ไม่ได้ระบุผลการซ่อม",
  description: "ใบซ่อมที่รับคืนแล้วแต่ไม่มีผลการซ่อมเชิงโครงสร้าง — หลุดจากรายงานที่จัดกลุ่มตามผลการซ่อมทั้งหมด",
  severity: "warning",
  scope: "repair",
  async run() {
    const rows = await prisma.repairTicket.findMany({
      where: { deletedAt: null, status: "returned", outcome: null },
      select: { ticketNo: true, asset: { select: { assetId: true } } },
      orderBy: { id: "desc" },
    });
    return rows.map((t) => ({
      label: `${t.ticketNo} — ${t.asset.assetId}`,
      detail: "ปิดงานแล้วแต่ช่อง “ผลการซ่อม” ว่าง — ระบุย้อนหลังไม่ได้ ต้องดูรายละเอียดแล้วบันทึกไว้เป็นบันทึกเพิ่มเติมแทน",
      href: `/repairs/${t.ticketNo}`,
    }));
  },
};
export default rule;
