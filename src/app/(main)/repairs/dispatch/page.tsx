import { prisma } from "@/lib/prisma";
import { getSignedUrls } from "@/lib/media";
import { PageShell } from "@/components/layout/page-shell";
import { getTicketConfig } from "@/lib/ticket-config";
import { loadBusinessHours } from "@/lib/business-hours-server";
import { toBusinessHoursDto } from "@/lib/business-hours";
import { BusinessHoursProvider } from "@/components/business-hours-provider";
import { toRow } from "../requests/row-mapper";
import { DispatchBoardView } from "@/components/repairs/dispatch-board-view";
import { IT_SUPPORT_STREAM_ID } from "@/lib/stream-config";

export const dynamic = "force-dynamic";

export default async function DispatchBoardPage() {
  // cfg ไม่ได้ใช้กรอง query ไหนเลยในนี้ (แค่ label priority/status ตอน render) — เดิมรอ sequential
  // ก่อน Promise.all ทั้งที่เป็นอิสระต่อกัน ยิงคู่ขนานแทน
  const [cfg, requests, staff, departments, bh] = await Promise.all([
    getTicketConfig(),
    prisma.repairRequest.findMany({
      // เฉพาะงาน IT support — กระดานนี้จ่ายงานให้ "ช่าง IT" คำร้อง HIS/CRM มีเจ้าของตายตัวคนเดียว
      // ต่อระบบอยู่แล้ว (RequestStream.defaultAssigneeEmail) ไม่ต้องจ่ายงาน และมีบอร์ดของตัวเองที่ /his, /crm
      where: { deletedAt: null, streamId: IT_SUPPORT_STREAM_ID, status: { in: ["new", "reviewing", "waiting_parts"] } },
      include: { department: { select: { name: true } }, convertedTicket: { select: { ticketNo: true, status: true } }, stream: { select: { code: true, name: true, accent: true, slaResolveMinutes: true, slaRespondMinutes: true, slaDefaultMinutes: true } }, comments: { where: { authorEmail: null }, orderBy: { createdAt: "desc" }, take: 1, select: { createdAt: true, authorEmail: true } }, pauses: { select: { startedAt: true, endedAt: true }, orderBy: { startedAt: "asc" } } },
      orderBy: { createdAt: "desc" },
    }),
    prisma.appUser.findMany({ where: { isActive: true }, orderBy: { fullName: "asc" }, select: { email: true, fullName: true, team: true, level: true } }),
    prisma.department.findMany({ where: { deletedAt: null }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    loadBusinessHours(),
  ]);

  const now = Date.now();
  const signed = await getSignedUrls(requests.flatMap((r) => r.attachments ?? []));
  const rows = requests.map((r) => toRow(r, cfg, now, signed, bh.config));

  return (
    <PageShell title="กระดานมอบหมายงาน" subtitle="จ่ายงานคำร้องที่ยังไม่มีคนรับผิดชอบ · ดูภาระงานรายคน">
      <BusinessHoursProvider value={toBusinessHoursDto(bh.config)}>
        <DispatchBoardView rows={rows} staff={staff} departments={departments} labels={{ priority: cfg.priorityLabels, status: cfg.statusLabels }} />
      </BusinessHoursProvider>
    </PageShell>
  );
}
