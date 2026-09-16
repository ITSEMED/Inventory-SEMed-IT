import "server-only";
import { prisma } from "@/lib/prisma";
import type { Rule } from "../types";

/**
 * ใบซ่อมที่ผลออกมาเป็น "ได้ของทดแทน (S/N ใหม่)" แต่ไม่มี `replacementSerial` บันทึกไว้ —
 * แปลว่าเครื่อง/ชิ้นส่วนที่ถืออยู่จริงเป็นคนละตัวกับตอนส่งไป แต่ระบบไม่มีหลักฐานว่าตัวใหม่คือตัวไหน
 * สืบย้อนกลับไม่ได้ว่าของที่คืนร้านไปคือ S/N อะไร และทะเบียนอาจยังชี้ไปที่เครื่องที่ไม่ได้อยู่กับเราแล้ว
 *
 * ต้นเหตุเดิม: ฟอร์มรับคืนทั้ง 3 ทาง (หน้า /repairs, หน้าอุปกรณ์, หน้า BOM) ไม่มีช่องให้กรอก S/N ใหม่
 * เลยทั้งที่ตัวเลือกเขียนว่า "(S/N ใหม่)" ตรง ๆ — แก้ที่ฟอร์มไปแล้ว 2569-09-15 กฎนี้ไว้ดักของที่หลุด
 * มาก่อนหน้า และดักทางอื่นที่อาจเขียน outcome โดยไม่ผ่านฟอร์ม (เช่นสคริปต์แก้ข้อมูล)
 */
const rule: Rule = {
  id: "repair-replaced-without-serial",
  title: "ใบซ่อมผล “ได้ของทดแทน” แต่ไม่มี S/N ตัวใหม่",
  description: "ใบซ่อม/เคลมที่ปิดด้วยผล “ได้ของทดแทน (S/N ใหม่)” แต่ไม่ได้บันทึกว่าได้ S/N อะไรมา — สืบย้อนไม่ได้ว่าของที่ถืออยู่คือตัวไหน",
  severity: "warning",
  scope: "repair",
  async run() {
    const rows = await prisma.repairTicket.findMany({
      where: { deletedAt: null, outcome: "replaced", replacementSerial: null },
      select: { ticketNo: true, returnedDate: true, asset: { select: { assetId: true } } },
      orderBy: { id: "desc" },
    });
    return rows.map((t) => ({
      label: `${t.ticketNo} — ${t.asset.assetId}`,
      detail: "ปิดงานด้วยผล “ได้ของทดแทน” แต่ช่อง S/N ตัวที่ได้มาว่างอยู่ — แก้ย้อนหลังได้ที่ปุ่มแก้ไขใบซ่อม",
      href: `/repairs/${t.ticketNo}`,
    }));
  },
};
export default rule;
