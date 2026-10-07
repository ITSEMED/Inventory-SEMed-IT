import { prisma } from "@/lib/prisma";
import { normalizeTrackToken, TRACK_TOKEN_LENGTH } from "@/lib/track-token";
import { Cpu, SearchX, Search } from "lucide-react";
import { StatusTracker } from "./status-tracker";
import { isDeclinedRequest } from "@/lib/request-declined";
import { getAppSettings } from "@/lib/actions/app-settings";
import { getTicketConfig } from "@/lib/ticket-config";
import { PublicShell } from "@/components/public/public-shell";
import { PublicFooter } from "@/components/public/public-footer";
import { TrackPill } from "@/components/public/track-pill";

export const dynamic = "force-dynamic";

const DEFAULTS = {
  track_title: "โรงพยาบาลซีเมดลีฟวิ่งแคร์ — ติดตามสถานะแจ้งซ่อม",
  track_subtitle: "ตรวจสอบความคืบหน้าของคำร้องแจ้งปัญหา IT ด้วยรหัสติดตาม 8 ตัว",
  track_footer: "ระบบนี้ไม่ต้องเข้าสู่ระบบ",
};

export const metadata = {
  title: "ติดตามสถานะแจ้งซ่อม — โรงพยาบาลซีเมดลีฟวิ่งแคร์",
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
            createdAt: true, updatedAt: true,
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

  return (
    <PublicShell width="2xl" service="repair">
      {/* Logo / header */}
      <div className="mb-8 flex flex-col items-center gap-4">
        <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10">
          <div className="absolute inset-0 rounded-2xl bg-primary/15 blur-md" />
          <Cpu className="relative z-10 h-8 w-8 text-primary" />
        </div>
        <div className="text-center">
          <h1 className="font-manrope text-2xl font-bold tracking-tight text-display">{t.track_title}</h1>
          <p className="mt-1 text-xs tracking-wide text-muted-foreground">{t.track_subtitle}</p>
        </div>

        {/* ย้อนกลับไปหน้าค้นหารหัสอื่น — ใช้ /service ที่ค้นหาได้ทั้งซ่อม/เบิก/ยืมในช่องเดียว ไม่ใช่แค่แจ้งซ่อม */}
        <TrackPill label="ค้นหาด้วยรหัสอื่น" direction="back" />
      </div>

      {/* Card */}
      <div className="surface hairline-top relative overflow-hidden rounded-2xl p-6 sm:p-8">
        <div className="pointer-events-none absolute -top-16 -right-16 h-40 w-40 rounded-full bg-primary/10 blur-3xl" />
        <div className="pointer-events-none absolute top-0 left-0 h-px w-1/2 bg-gradient-to-r from-transparent via-primary to-transparent animate-beam-x" />

        {requestView ? (
          <StatusTracker request={requestView} assignedToName={assignedToName} waitingPartsLabel={ticketCfg.statusLabels.waiting_parts} comments={publicComments} />
        ) : (
          <div className="flex flex-col items-center gap-4 py-10 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-destructive/25 bg-destructive/10">
              <SearchX className="h-8 w-8 text-destructive" />
            </div>
            <div>
              <h2 className="font-manrope text-lg font-semibold text-foreground">ไม่พบคำร้องนี้</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                กรุณาตรวจสอบรหัสติดตามอีกครั้ง
              </p>
            </div>
            <p className="break-all font-mono text-xs text-muted-foreground">{token.slice(0, 40)}</p>
            {/* ไม่ทำทางตัน — เปิดทางกลับไปค้นหาใหม่ หรือแจ้งปัญหาใหม่ */}
            <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
              <a href="/service" className="inline-flex items-center gap-1.5 rounded-xl border border-primary/30 bg-primary/10 px-4 py-2 text-sm font-medium text-primary transition-colors hover:bg-primary/15">
                <Search className="h-3.5 w-3.5" /> ลองใส่รหัสใหม่
              </a>
              <a href="/report-issue" className="inline-flex items-center gap-1.5 rounded-xl border border-border px-4 py-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground">
                แจ้งปัญหาใหม่ →
              </a>
            </div>
          </div>
        )}
      </div>

      {/* Footer */}
      <PublicFooter note={t.track_footer}>
        <a href="/report-issue" className="mt-1 inline-flex min-h-[44px] items-center text-primary underline-offset-2 hover:underline sm:min-h-0">แจ้งปัญหาใหม่ →</a>
      </PublicFooter>
    </PublicShell>
  );
}
