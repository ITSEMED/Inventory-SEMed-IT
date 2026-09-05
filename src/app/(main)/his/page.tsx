import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { loadProgrammerRequests } from "@/lib/programmer-requests";
import { ProgrammerInbox } from "@/components/programmer/programmer-inbox";

export const dynamic = "force-dynamic";

/**
 * บอร์ดคำร้องระบบ HIS — แยกจาก /repairs/requests เต็มรูปแบบ (ตกลงกับผู้ใช้ 2569-09-05: HIS/CRM มี
 * เจ้าของคนละคนคนละระบบ ไม่มีทางเห็นงานปนกัน ไม่ใช่แค่ตัวกรอง) กรอง stream="his" ตายตัวตั้งแต่ query
 * ไม่มีตัวเลือกสลับ stream ในหน้านี้เลย — มุมมองรวมทั้ง 3 stream ดูที่ /service-desk-overview แทน
 */
export default async function HisRequestsPage() {
  const [{ rows, now }, staff] = await Promise.all([
    loadProgrammerRequests("his"),
    prisma.appUser.findMany({ where: { isActive: true }, orderBy: { fullName: "asc" }, select: { email: true, fullName: true, team: true, level: true } }),
  ]);

  return (
    <PageShell title="คำร้องระบบ HIS" subtitle="บั๊ก/ปัญหาการใช้งานโปรแกรมโรงพยาบาล (HIS) ที่พนักงานแจ้งเข้ามา">
      <ProgrammerInbox requests={rows} staff={staff} serverNow={now} />
    </PageShell>
  );
}
