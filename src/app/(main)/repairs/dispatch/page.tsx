import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/prisma";
import { keepAttachmentPaths, signRowAttachments } from "@/lib/media";
import { PageShell } from "@/components/layout/page-shell";
import { getTicketConfig } from "@/lib/ticket-config";
import { loadBusinessHours } from "@/lib/business-hours-server";
import { toBusinessHoursDto } from "@/lib/business-hours";
import { BusinessHoursProvider } from "@/components/business-hours-provider";
import { toRow } from "../requests/row-mapper";
import { DispatchBoardView } from "@/components/repairs/dispatch-board-view";
import { IT_SUPPORT_STREAM_ID } from "@/lib/stream-config";
import { PAGE_CACHE_TAGS } from "@/lib/page-cache-tags";
import { nxFontVars } from "@/styles/nx-fonts";
import { NxFx } from "@/components/nx/nx-fx";
import { RealtimeRefresh } from "@/components/realtime/realtime-refresh";
import { viewGate } from "@/components/layout/require-view";

export const dynamic = "force-dynamic";

// ไม่มีการกรองตามผู้ใช้เลยในหน้านี้ — ปลอดภัยที่จะครอบทั้งก้อนด้วย unstable_cache แท็กเดียวกับ
// /repairs/requests, /his, /crm (อ่านตาราง RepairRequest ร่วมกัน) revalidate สั้น 20 วิ เพราะเป็น
// กระดานจ่ายงานที่หัวหน้าทีมเปิดดูระหว่างวัน
const getCachedDispatchData = unstable_cache(
  async () => {
    // cfg ไม่ได้ใช้กรอง query ไหนเลยในนี้ (แค่ label priority/status ตอน render) — เดิมรอ sequential
    // ก่อน Promise.all ทั้งที่เป็นอิสระต่อกัน ยิงคู่ขนานแทน
    const [cfg, requests, staff, bh] = await Promise.all([
      getTicketConfig(),
      prisma.repairRequest.findMany({
        // เฉพาะงาน IT support — กระดานนี้จ่ายงานให้ "ช่าง IT" คำร้อง HIS/CRM มีเจ้าของตายตัวคนเดียว
        // ต่อระบบอยู่แล้ว (RequestStream.defaultAssigneeEmail) ไม่ต้องจ่ายงาน และมีบอร์ดของตัวเองที่ /his, /crm
        where: { deletedAt: null, streamId: IT_SUPPORT_STREAM_ID, status: { in: ["new", "reviewing", "waiting_parts"] } },
        include: { department: { select: { name: true } }, convertedTicket: { select: { ticketNo: true, status: true } }, stream: { select: { code: true, name: true, accent: true, slaResolveMinutes: true, slaRespondMinutes: true, slaDefaultMinutes: true } }, comments: { where: { authorEmail: null }, orderBy: { createdAt: "desc" }, take: 1, select: { createdAt: true, authorEmail: true } }, pauses: { select: { startedAt: true, endedAt: true }, orderBy: { startedAt: "asc" } } },
        orderBy: { createdAt: "desc" },
      }),
      prisma.appUser.findMany({
        where: { isActive: true },
        orderBy: { fullName: "asc" },
        select: {
          email: true, fullName: true, team: true, level: true,
          roleAssignments: { select: { role: { select: { isSystemAdmin: true, capabilities: { where: { capability: "repair:update" }, select: { capability: true } } } } } },
        },
      }),
      loadBusinessHours(),
    ]);

    // "คนรับงาน IT" = มีสิทธิ์ repair:update (สัญญาณเดียวกับ defaultPopupCategories ที่ใช้ตัดสินว่าใครรับคิว IT)
    // และไม่ใช่เจ้าของ/สำรองของช่องอื่น (HIS/CRM...) — ปุ่มแนะนำคนว่างสุดจึงไม่ชี้ไปที่โปรแกรมเมอร์/กราฟิก
    // ที่งาน IT ไม่เกี่ยวกับเขา (เลือกมอบให้ใครก็ได้ด้วยมือเหมือนเดิม)
    const streams = await prisma.requestStream.findMany({
      where: { deletedAt: null, id: { not: IT_SUPPORT_STREAM_ID } },
      select: { defaultAssigneeEmail: true, backupAssigneeEmail: true },
    });
    const otherStreamOwners = new Set(
      streams.flatMap((s) => [s.defaultAssigneeEmail, s.backupAssigneeEmail]).filter((e): e is string => !!e).map((e) => e.trim().toLowerCase())
    );
    const itReceiverEmails = staff
      .filter((u) => u.email && !otherStreamOwners.has(u.email.toLowerCase()) && u.roleAssignments.some((a) => a.role.isSystemAdmin || a.role.capabilities.length > 0))
      .map((u) => u.email);

    const now = Date.now();
    // ⚠️ ห้ามเซ็น signed URL ของรูปแนบไว้ตรงนี้ (ข้างใน unstable_cache) — โทเคนอายุแค่ 1 ชม. แต่ cache
    // เก็บค่าข้ามคำขอแบบ stale-while-revalidate พอกระดานไม่มีคนเปิดนานเกิน 1 ชม. คำขอแรกจะได้ URL ที่
    // หมดอายุแล้ว = รูปไม่ขึ้นโดยไม่มี error (ดู keepAttachmentPaths ใน lib/media.ts) → เซ็นนอก cache แทน
    const attachmentPaths = keepAttachmentPaths(requests.flatMap((r) => r.attachments ?? []));
    const rows = requests.map((r) => toRow(r, cfg, now, attachmentPaths, bh.config));

    // ⚠️ ห้ามคืน `bh` ตรงๆ — BusinessHoursConfig.holidays เป็น Set<string> ซึ่ง unstable_cache
    // serialize ไม่ได้ (ค่าที่อ่านกลับมาตอน cache hit จะกลายเป็น {} ว่างเปล่าแล้วพังตอนใช้งาน — พบจริง
    // ตอนทดสอบ 2569-09-09) แปลงเป็น DTO (array ธรรมดา) ก่อนคืนค่าเสมอ
    const businessHoursDto = toBusinessHoursDto(bh.config);

    return { cfg, staff: staff.map((s) => ({ email: s.email, fullName: s.fullName, team: s.team, level: s.level })), itReceiverEmails, businessHoursDto, rows, now };
  },
  ["dispatch-board-data"],
  { revalidate: 20, tags: [PAGE_CACHE_TAGS.serviceRequests] }
);

export default async function DispatchBoardPage() {
  const denied = await viewGate("repair:view");
  if (denied) return denied;
  const { cfg, staff, itReceiverEmails, businessHoursDto, rows: cachedRows, now } = await getCachedDispatchData();
  // เซ็นรูปแนบนอก cache ทุกคำขอเสมอ (ดูคำเตือนด้านบน)
  const rows = await signRowAttachments(cachedRows);

  return (
    <PageShell title="กระดานมอบหมายงาน" subtitle="จ่ายงานคำร้องที่ยังไม่มีคนรับผิดชอบ · ดูภาระงานรายคน">
      <BusinessHoursProvider value={businessHoursDto}>
        <div className={nxFontVars}>
          <div className="nasx">
            <NxFx />
            <RealtimeRefresh topics={["repair-requests"]} />
            <DispatchBoardView rows={rows} staff={staff} itReceiverEmails={itReceiverEmails} serverNow={now} labels={{ priority: cfg.priorityLabels, status: cfg.statusLabels }} />
          </div>
        </div>
      </BusinessHoursProvider>
    </PageShell>
  );
}
