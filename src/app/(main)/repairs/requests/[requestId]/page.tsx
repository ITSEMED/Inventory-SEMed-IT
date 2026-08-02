import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { TopBar } from "@/components/layout/topbar";
import { BackButton } from "@/components/assets/back-button";
import { getSignedUrls } from "@/lib/media";
import { getTicketConfig } from "@/lib/ticket-config";
import { getOperator } from "@/lib/actions/_session";
import { toRow } from "../row-mapper";
import { RequestDetailPanel } from "../request-detail-panel";
import { STATUS_META, PRIORITY_META } from "../shared";

export const dynamic = "force-dynamic";

export default async function RequestDetailPage({ params }: { params: Promise<{ requestId: string }> }) {
  const { requestId } = await params;
  const id = Number(requestId);
  if (!Number.isFinite(id)) notFound();

  const cfg = await getTicketConfig();

  const [request, staff, vendors, operator] = await Promise.all([
    prisma.repairRequest.findUnique({
      where: { id },
      include: {
        department: { select: { name: true } },
        convertedTicket: { select: { ticketNo: true, status: true } },
        comments: { orderBy: { createdAt: "asc" } },
      },
    }),
    prisma.appUser.findMany({ where: { isActive: true }, orderBy: { fullName: "asc" }, select: { email: true, fullName: true, team: true, level: true } }),
    prisma.vendor.findMany({ select: { name: true }, orderBy: { name: "asc" } }),
    getOperator(),
  ]);
  if (!request || request.deletedAt) notFound();

  const now = Date.now();
  const signed = await getSignedUrls(request.attachments ?? []);
  const row = toRow(request, cfg, now, signed);

  const comments = request.comments.map((c) => ({ id: c.id, body: c.body, authorEmail: c.authorEmail, createdAt: c.createdAt.toISOString(), internal: c.internal }));

  const sm = STATUS_META[row.status] ?? STATUS_META.new;
  const pm = PRIORITY_META[row.priority] ?? PRIORITY_META.medium;

  return (
    <div className="flex flex-col">
      <TopBar
        title={`คำร้อง ${row.requestNo}`}
        subtitle={`${cfg.statusLabels[row.status as keyof typeof cfg.statusLabels] ?? sm.label} · ${cfg.priorityLabels[row.priority as keyof typeof cfg.priorityLabels] ?? pm.short}`}
      />
      <div className="flex-1 space-y-4 p-6">
        {/* จำเป็นหลังตัด panel ขวาออก — หน้านี้กลายเป็นทางเดียวที่ดูรายละเอียดได้
            ถ้าไม่มีปุ่มกลับ ผู้ใช้จะต้องพึ่งปุ่มย้อนกลับของเบราว์เซอร์อย่างเดียว
            router.back() พาไปลิสต์พร้อมตัวกรอง/หน้าเดิม เพราะ tab/page/q อยู่ใน URL อยู่แล้ว */}
        <BackButton fallback="/repairs/requests" label="กลับหน้าคำร้อง" />
        <RequestDetailPanel
          request={row}
          staff={staff}
          vendorNames={vendors.map((v) => v.name)}
          comments={comments}
          currentEmail={operator.email}
          variant="full"
        />
      </div>
    </div>
  );
}
