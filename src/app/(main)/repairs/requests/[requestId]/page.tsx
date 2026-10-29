import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { nxFontVars } from "@/styles/nx-fonts";
import { NxFx } from "@/components/nx/nx-fx";
import { TopBar } from "@/components/layout/topbar";
import { getSignedUrls } from "@/lib/media";
import { getTicketConfig } from "@/lib/ticket-config";
import { loadBusinessHours } from "@/lib/business-hours-server";
import { toBusinessHoursDto } from "@/lib/business-hours";
import { BusinessHoursProvider } from "@/components/business-hours-provider";
import { getOperator } from "@/lib/actions/_session";
import { toRow } from "../row-mapper";
import { RequestDetailPanel } from "../request-detail-panel";
import { STATUS_META, PRIORITY_META } from "../shared";
import { getNameMap } from "@/lib/user-names.server";
import { resolveName } from "@/lib/user-names";
import { isProgrammerStream, streamBoardHref } from "@/lib/programmer-workflow";
import { NavActiveOverride } from "@/components/layout/nav-active-override";
import { RealtimeRefresh } from "@/components/realtime/realtime-refresh";
import { viewGate } from "@/components/layout/require-view";

export const dynamic = "force-dynamic";

export default async function RequestDetailPage({ params }: { params: Promise<{ requestId: string }> }) {
  const denied = await viewGate("repair:view");
  if (denied) return denied;
  const { requestId } = await params;
  const id = Number(requestId);
  if (!Number.isFinite(id)) notFound();

  // cfg ไม่ได้ใช้กรอง query ไหนเลย (แค่ label ตอน render) — เดิมรอ sequential ก่อน ยิงคู่ขนานแทน
  const [cfg, request, staff, vendors, operator, bh, existingIncident, streams] = await Promise.all([
    getTicketConfig(),
    prisma.repairRequest.findUnique({
      where: { id },
      include: {
        department: { select: { name: true } },
        convertedTicket: { select: { ticketNo: true, status: true } },
        comments: { orderBy: { createdAt: "asc" } },
        stream: { select: { code: true, name: true, accent: true, slaResolveMinutes: true, slaRespondMinutes: true, slaDefaultMinutes: true, collectRating: true } },
        pauses: { select: { startedAt: true, endedAt: true, reason: true }, orderBy: { startedAt: "asc" } },
      },
    }),
    prisma.appUser.findMany({ where: { isActive: true }, orderBy: { fullName: "asc" }, select: { email: true, fullName: true, team: true, level: true } }),
    prisma.vendor.findMany({ select: { name: true }, orderBy: { name: "asc" } }),
    getOperator(),
    loadBusinessHours(),
    // ใบนี้เคยถูกยกระดับเป็นเหตุขัดข้องระบบไปแล้วหรือยัง (KPI M3) — กันยกระดับซ้ำ
    prisma.systemIncident.findFirst({ where: { repairRequestId: id, deletedAt: null }, select: { id: true } }),
    // ประเภทคำร้องที่ย้ายไปได้ — ให้ทีมโอนเรื่องข้ามระบบเองได้เมื่อผู้แจ้งเลือกผิดตั้งแต่หน้าฟอร์ม
    // (เคสจริง: "เข้า HIS ไม่ได้" อาจเป็นเน็ตหลุด = งาน IT หรือ database ค้าง = งานโปรแกรมเมอร์
    //  ซึ่งพยาบาลแยกไม่ออกและไม่ควรต้องแยก)
    prisma.requestStream.findMany({ where: { deletedAt: null, active: true }, orderBy: { sortOrder: "asc" }, select: { code: true, name: true } }),
  ]);
  if (!request || request.deletedAt) notFound();

  const now = Date.now();
  const signed = await getSignedUrls(request.attachments ?? []);
  const row = toRow(request, cfg, now, signed, bh.config);

  const commentNames = await getNameMap(request.comments.map((c) => c.authorEmail));
  const comments = request.comments.map((c) => ({ id: c.id, body: c.body, authorEmail: c.authorEmail, authorName: resolveName(commentNames, c.authorEmail), createdAt: c.createdAt.toISOString(), internal: c.internal }));

  const sm = STATUS_META[row.status] ?? STATUS_META.new;
  const pm = PRIORITY_META[row.priority] ?? PRIORITY_META.medium;

  return (
    <div className="flex flex-col">
      <TopBar
        title={`คำร้อง ${row.requestNo}`}
        subtitle={`${cfg.statusLabels[row.status as keyof typeof cfg.statusLabels] ?? sm.label} · ${cfg.priorityLabels[row.priority as keyof typeof cfg.priorityLabels] ?? pm.short}`}
      />
      {/* ปุ่มกลับอยู่ใน RequestDetailPanel แล้ว (ดู BackLink ในไฟล์นั้น)
          อย่าเพิ่มที่นี่อีก — จะกลายเป็นสองปุ่มซ้อนกัน */}
      <div className={`flex-1 ${nxFontVars}`}>
        <BusinessHoursProvider value={toBusinessHoursDto(bh.config)}>
        <div className="nasx">
        <NxFx />
        {/* ผู้แจ้งสแกน QR ให้คะแนน → API ยิงสัญญาณนี้ → หน้าต่าง QR ที่เปิดค้างอยู่สลับเป็น "ได้รับคะแนนแล้ว" เอง */}
        <RealtimeRefresh topics={["repair-requests"]} />
        {/* ใบ HIS/CRM ใช้ URL นี้ร่วมกับ IT — บอกแถบเมนูให้ไฮไลต์เมนูของระบบนั้นแทน "คำร้องแจ้งปัญหา" */}
        {isProgrammerStream(row.streamCode) && <NavActiveOverride href={streamBoardHref(row.streamCode)} />}
        <RequestDetailPanel
          request={row}
          staff={staff}
          vendorNames={vendors.map((v) => v.name)}
          comments={comments}
          currentEmail={operator.email}
          existingIncidentId={existingIncident?.id ?? null}
          streamOptions={streams}
          hadPause={request.pauses.some((p) => p.reason === "waiting_parts")}
          rating={request.rating != null ? { value: request.rating, comment: request.ratingComment, ratedAt: request.ratedAt?.toISOString() ?? null } : null}
          collectRating={request.stream?.collectRating ?? false}
        />
        </div>
        </BusinessHoursProvider>
      </div>
    </div>
  );
}
