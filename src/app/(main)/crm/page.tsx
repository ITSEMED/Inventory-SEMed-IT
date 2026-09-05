import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { loadProgrammerRequests } from "@/lib/programmer-requests";
import { ProgrammerInbox } from "@/components/programmer/programmer-inbox";

export const dynamic = "force-dynamic";

/** บอร์ดคำร้องระบบ CRM — มิเรอร์ /his ทุกประการ ต่างแค่ stream (ดูคอมเมนต์เต็มที่ his/page.tsx) */
export default async function CrmRequestsPage() {
  const [{ rows, now }, staff] = await Promise.all([
    loadProgrammerRequests("crm"),
    prisma.appUser.findMany({ where: { isActive: true }, orderBy: { fullName: "asc" }, select: { email: true, fullName: true, team: true, level: true } }),
  ]);

  return (
    <PageShell title="คำร้องระบบ CRM" subtitle="บั๊ก/ปัญหาการใช้งานระบบลูกค้าสัมพันธ์ (CRM) ที่พนักงานแจ้งเข้ามา">
      <ProgrammerInbox requests={rows} staff={staff} serverNow={now} />
    </PageShell>
  );
}
