import "server-only";
import { prisma } from "@/lib/prisma";
import type { Rule } from "../types";

/**
 * ไอเดียที่ถูกปฏิเสธแล้วแต่ยังเผยแพร่บนหน้าคลังสาธารณะอยู่ — ไม่ควรเกิดได้จริงตามโค้ดปัจจุบัน
 * (setIdeaStatus เคลียร์ published=false อัตโนมัติทุกครั้งที่เปลี่ยนเป็น rejected, assessPublishChange
 * ก็บล็อกการเปิดเผยไอเดีย rejected ไว้อีกชั้น) แต่เป็น invariant ที่ตั้งใจไว้ชัดตั้งแต่ T-E ("rejected
 * ห้ามเปิดเผยเด็ดขาด") — เช็คไว้ที่นี่เผื่อมีทางแก้ไขข้อมูลอื่นในอนาคตทำให้ค่านี้หลุดจริงเงียบๆ
 */
const rule: Rule = {
  id: "idea-rejected-still-published",
  title: "ไอเดียที่ถูกปฏิเสธแต่ยังเผยแพร่อยู่",
  description: 'ไอเดียสถานะ "ไม่ผ่าน" (rejected) แต่ published=true — ตามกติกา T-E ไอเดียที่ถูกปฏิเสธห้ามเปิดเผยบนหน้าคลังสาธารณะเด็ดขาด',
  severity: "critical",
  scope: "idea",
  async run() {
    const rows = await prisma.improvementIdea.findMany({
      where: { deletedAt: null, status: "rejected", published: true },
      select: { id: true, ideaNo: true, title: true },
    });
    return rows.map((r) => ({
      label: `${r.ideaNo} · ${r.title}`,
      detail: "ไอเดียถูกปฏิเสธแล้วแต่ยังเผยแพร่บนหน้าคลังสาธารณะอยู่",
      href: `/ideas/${r.id}`,
    }));
  },
};
export default rule;
