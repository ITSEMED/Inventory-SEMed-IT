import { prisma } from "@/lib/prisma";
import { normalizeTrackToken, TRACK_TOKEN_LENGTH } from "@/lib/track-token";
import { StatusTracker } from "./status-tracker";
import { isDeclinedRequest } from "@/lib/request-declined";
import { getAppSettings } from "@/lib/actions/app-settings";
import { TICKET_FORM_TEXT_DEFAULTS } from "@/lib/ticket-form-texts";
import { getTicketConfig } from "@/lib/ticket-config";
import { PublicShell } from "@/components/public/public-shell";
import { PublicFooter } from "@/components/public/public-footer";
import { TrackNav, TrackNotFound } from "@/components/public/track-frame";
import { PUBLIC_SERVICES, type ServiceKey } from "@/lib/public-services";

export const dynamic = "force-dynamic";

const DEFAULTS = { track_title: TICKET_FORM_TEXT_DEFAULTS.track_title, track_subtitle: TICKET_FORM_TEXT_DEFAULTS.track_subtitle, track_footer: TICKET_FORM_TEXT_DEFAULTS.track_footer };

export const metadata = {
  title: "ติดตามสถานะคำร้อง — โรงพยาบาลซีเมดลีฟวิ่งแคร์",
  description: "ตรวจสอบสถานะคำร้องแจ้งปัญหา IT (ไม่ต้องเข้าสู่ระบบ)",
};

export default async function TrackPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const normalized = normalizeTrackToken(token);

  // ลิงก์เก่าที่เป็นเลขคำร้อง (RQ-20260721-0042) จะ normalize ไม่ได้ครบ 8 ตัว
  // หรือได้ค่าที่ไม่ตรงกับ token ใด → ตกไปที่หน้า "ไม่พบคำร้อง" เอง
  // ช่องโหว่ไล่เดาเลขจึงปิดโดยไม่ต้องเขียน logic ปฏิเสธแยก
  // หน้านี้เป็นสาธารณะ (ใครถือรหัสติดตามก็เปิดได้) และ StatusTracker เป็น client component
  // → ทุกฟิลด์ที่ส่งเป็น prop จะถูก serialize ลง RSC payload ให้เปิด view-source อ่านได้หมด
  // จึงต้อง select เฉพาะที่หน้าจอใช้จริงเท่านั้น ห้าม include ทั้ง entity
  // (ที่ต้องกันไว้: ipAddress ผู้แจ้ง, assignedToEmail, resolutionNote, extraData, attachments
  //  และใบซ่อมทั้งใบ — ค่าซ่อม/ชื่อร้าน/ชื่อช่าง/เลขเคลม ล้วนเป็นข้อมูลภายใน)
  const [request, texts, ticketCfg] = await Promise.all([
    normalized.length === TRACK_TOKEN_LENGTH
      ? prisma.repairRequest.findUnique({
          where: { trackToken: normalized },
          select: {
            requestNo: true, trackToken: true, status: true,
            createdAt: true, updatedAt: true, respondedAt: true, closedAt: true, testingAt: true,
            description: true, location: true, problemTypes: true,
            reporterName: true, reporterSurname: true, reporterPhone: true,
            rating: true, ratingComment: true,
            reporterConfirmedAt: true,
            committedDueDate: true,
            resolutionNote: true, // ใช้ตัดสินว่าเป็นใบที่ไม่รับเท่านั้น ไม่ส่งข้อความลง client
            // ประเภทคำร้อง — หน้านี้ต้องรู้ว่าจะโชว์ขั้นตอนของงานซ่อมหรืองานซอฟต์แวร์ (ดู status-tracker)
            stream: { select: { code: true } },
            // เฉพาะข้อความที่ตั้งใจให้ผู้แจ้งเห็น (internal=false) — โน้ตภายในของเจ้าหน้าที่ห้ามหลุดมาที่นี่
            comments: {
              where: { internal: false },
              orderBy: { createdAt: "asc" },
              select: { id: true, body: true, createdAt: true, authorEmail: true },
            },
            assignedToEmail: true, // ใช้หาชื่อผู้ดูแลด้านล่างเท่านั้น ไม่ส่งต่อให้ client
            department: { select: { name: true } },
            // type ต้องเลือกด้วย — ไม่ใช่ข้อมูลภายใน (แค่ "ซ่อมภายนอก/ภายใน/เคลม") แต่จำเป็นเพื่อไม่ให้
            // StatusTracker บอกว่า "ส่งซ่อมอยู่" (นัยว่าออกจากตึกไปแล้ว) กับใบซ่อมภายในที่เครื่องไม่เคยออกไปไหน
            convertedTicket: { select: { status: true, type: true, sentDate: true, returnedDate: true, createdAt: true } },
          },
        })
      : Promise.resolve(null),
    getAppSettings(["track_title", "track_subtitle", "track_footer"]),
    getTicketConfig(),
  ]);
  const t = { ...DEFAULTS, ...Object.fromEntries(Object.entries(texts).filter(([, v]) => v)) };

  // ชื่อเจ้าหน้าที่ที่รับผิดชอบ (จาก assignedToEmail → AppUser)
  const assignee = request?.assignedToEmail
    ? await prisma.appUser.findUnique({ where: { email: request.assignedToEmail }, select: { fullName: true, firstName: true, lastName: true } })
    : null;
  const assignedToName = assignee ? ([assignee.firstName, assignee.lastName].filter(Boolean).join(" ").trim() || assignee.fullName || request!.assignedToEmail) : null;

  // ประกอบ object ที่ส่งลง client แบบระบุฟิลด์ทีละตัว (ไม่ใช่ ...rest) — หน้านี้เป็นหน้าสาธารณะ
  // สิ่งที่หลุดลง RSC payload คือสิ่งที่ใครก็ตามที่ถือลิงก์อ่านได้ · assignedToEmail/authorEmail ของ
  // เจ้าหน้าที่จึงห้ามส่งต่อ (ใช้หาชื่อผู้ดูแลข้างบนเสร็จแล้ว) และคอมเมนต์แปลงเป็นธง fromReporter แทน
  const requestView = request
    ? {
      requestNo: request.requestNo,
      trackToken: request.trackToken,
      status: request.status,
      createdAt: request.createdAt,
      updatedAt: request.updatedAt,
      respondedAt: request.respondedAt,
      closedAt: request.closedAt,
      testingAt: request.testingAt,
      description: request.description,
      location: request.location,
      problemTypes: request.problemTypes,
      reporterName: request.reporterName,
      reporterSurname: request.reporterSurname,
      reporterPhone: request.reporterPhone,
      rating: request.rating,
      ratingComment: request.ratingComment,
      reporterConfirmedAt: request.reporterConfirmedAt,
      committedDueDate: request.committedDueDate,
      streamCode: request.stream.code,
      declined: isDeclinedRequest(request),
      department: request.department,
      convertedTicket: request.convertedTicket,
    }
    : null;
  const publicComments = (request?.comments ?? []).map((c) => ({
    id: c.id, body: c.body, createdAt: c.createdAt, fromReporter: c.authorEmail == null,
  }));

  // ช่องรับงาน → บริการบน /service (สี ไอคอน และชื่อเดียวกับป้ายที่ผู้แจ้งกดเข้ามา) ช่องใหม่ที่ยังไม่มีป้าย = แจ้งซ่อม IT
  const serviceKey: ServiceKey = requestView?.streamCode === "his" ? "his" : requestView?.streamCode === "crm" ? "crm" : requestView?.streamCode === "facility" ? "facility" : "repair";

  // แบบ: docs/mockups/service-track-nx-minimal-b.html — คำตอบเป็นประโยคอยู่บนสุด (แทนชื่อหน้าที่ตั้งได้ใน track_title
  // ซึ่งยังใช้ที่หน้าค้นรหัส /track) ข้อความท้ายหน้า track_footer ยังใช้เหมือนเดิม
  return (
    <PublicShell width={requestView ? "form" : "md"} service={serviceKey}>
      <TrackNav />
      {requestView ? (
        <StatusTracker
          request={requestView}
          assignedToName={assignedToName}
          waitingPartsLabel={ticketCfg.statusLabels.waiting_parts}
          comments={publicComments}
          kind={PUBLIC_SERVICES[serviceKey].hubTitle}
        />
      ) : (
        <TrackNotFound token={token} newHref="/report-issue" newLabel="แจ้งปัญหาใหม่" />
      )}
      <PublicFooter note={t.track_footer} />
    </PublicShell>
  );
}
