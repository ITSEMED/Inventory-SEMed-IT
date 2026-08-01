import { prisma } from "@/lib/prisma";
import { getSignedUrls } from "@/lib/media";
import { TopBar } from "@/components/layout/topbar";
import { BackButton } from "@/components/assets/back-button";
import { getTicketConfig } from "@/lib/ticket-config";
import { toRow } from "../requests/row-mapper";
import { DispatchBoardView } from "@/components/repairs/dispatch-board-view";

export const dynamic = "force-dynamic";

export default async function DispatchBoardPage() {
  const cfg = await getTicketConfig();

  const [requests, staff, departments] = await Promise.all([
    prisma.repairRequest.findMany({
      where: { deletedAt: null, status: { in: ["new", "reviewing", "on_hold"] } },
      include: { department: { select: { name: true } }, convertedTicket: { select: { ticketNo: true, status: true } } },
      orderBy: { createdAt: "desc" },
    }),
    prisma.appUser.findMany({ where: { isActive: true }, orderBy: { fullName: "asc" }, select: { email: true, fullName: true, team: true, level: true } }),
    prisma.department.findMany({ where: { deletedAt: null }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);

  const now = Date.now();
  const signed = await getSignedUrls(requests.flatMap((r) => r.attachments ?? []));
  const rows = requests.map((r) => toRow(r, cfg, now, signed));

  return (
    <div className="flex flex-col">
      <TopBar title="กระดานมอบหมายงาน" subtitle="จ่ายงานคำร้องที่ยังไม่มีคนรับผิดชอบ · ดูภาระงานรายคน" />
      <div className="flex-1 space-y-4 p-6">
        <BackButton fallback="/dashboard" label="กลับหน้า Dashboard" />
        <DispatchBoardView rows={rows} staff={staff} departments={departments} labels={{ priority: cfg.priorityLabels, status: cfg.statusLabels }} />
      </div>
    </div>
  );
}
