import { prisma } from "@/lib/prisma";
import { TopBar } from "@/components/layout/topbar";
import { RequestsInbox } from "./requests-inbox";

export const dynamic = "force-dynamic";

export default async function RepairRequestsPage() {
  const requests = await prisma.repairRequest.findMany({
    include: { department: true },
    orderBy: { createdAt: "desc" },
  });

  return (
    <div className="flex flex-col">
      <TopBar title="คำร้องแจ้งปัญหา (แจ้งเข้ามาใหม่)" subtitle="รายการที่พนักงานแจ้งผ่านฟอร์มสาธารณะ" />
      <div className="flex-1 p-6">
        <RequestsInbox requests={requests} />
      </div>
    </div>
  );
}
