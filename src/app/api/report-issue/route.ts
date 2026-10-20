import { computePriority } from "@/lib/request-priority";
import { getClientIp, PUBLIC_FORM_HOURLY_CAP } from "@/lib/client-ip";
import { NextResponse, type NextRequest, after } from "next/server";
import { revalidateTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import { postDiscord, departmentName, discordFields, DISCORD_CATEGORY_COLOR } from "@/lib/notify";
import { Prisma } from "@prisma/client";
import { generateTrackToken } from "@/lib/track-token-server";
import { getTicketConfig, PRIORITY_KEYS } from "@/lib/ticket-config";
import { getRequestStreamByCode } from "@/lib/stream-config";
import { parseDateInput } from "@/lib/utils";
import { PAGE_CACHE_TAGS } from "@/lib/page-cache-tags";
import { sendPopupPush } from "@/lib/send-popup-push";
import { scheduleRefresh } from "@/lib/realtime/broadcast";
import { STREAM_CODE_TO_POPUP_CATEGORY } from "@/lib/notify-popup";
import { resolveScannedDevice, SCANNED_DEVICE_EXTRA_KEY, SCANNED_DEVICE_EXTRA_LABEL } from "@/lib/pm/scanned-device";

export const runtime = "nodejs";

// อิงจาก ticket-config.ts แหล่งเดียว — TicketField.options ของฟิลด์ priority ถูกล็อกให้ตรงกับ
// รายการนี้เสมอ (ดู lockedTicketFieldOptions) กันค่าที่ผู้แจ้งเลือกไม่ตรงกับที่นี่แล้วโดนเด้งผิดๆ
const VALID_PRIORITIES = PRIORITY_KEYS;

interface ReportIssueBody {
  reporterName?: string;
  reporterSurname?: string;
  reporterPhone?: string;
  departmentId?: number;
  problemTypes?: string[];
  description?: string;
  incidentDate?: string;
  location?: string;
  priority?: string;
  extraData?: Record<string, unknown>;
  attachments?: string[];
  website?: string; // honeypot
  /** RequestStream.code ปลายทาง — ไม่ส่งมา/ไม่ตรงกับ stream ที่ active = fallback "it_support" */
  streamCode?: string;
  /** รหัสสติ๊กเกอร์ของเครื่องที่ผู้แจ้งสแกนมา (Asset.pmPublicToken) — หาเครื่องเองที่นี่ ไม่รับชื่อเครื่องจากเบราว์เซอร์ */
  assetToken?: string;
}

/** prefix ของวันนี้: <STREAM_PREFIX>-YYYYMMDD- — เลขที่ใบแยกสายกันตาม stream (RQ/HIS/CRM) เดินคนละชุด */
function dailyPrefix(streamPrefix: string, now = new Date()): string {
  const dateStr = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}`;
  return `${streamPrefix}-${dateStr}-`;
}
/** เลขลำดับถัดไปของวันนี้ (อิงเลขสูงสุดที่มี กันช่องว่าง) — suffix 4 หลัก zero-pad → เรียง string = เรียงตัวเลข */
async function nextSeq(prefix: string): Promise<number> {
  const last = await prisma.repairRequest.findFirst({
    where: { requestNo: { startsWith: prefix } },
    orderBy: { requestNo: "desc" },
    select: { requestNo: true },
  });
  const n = last ? parseInt(last.requestNo.slice(prefix.length), 10) : 0;
  return (Number.isFinite(n) ? n : 0) + 1;
}

export async function POST(request: NextRequest) {
  let body: ReportIssueBody;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: "ข้อมูลที่ส่งมาไม่ถูกต้อง" }, { status: 400 });
  }

  // Honeypot: silently "succeed" without writing to DB
  if (body.website && body.website.trim() !== "") {
    return NextResponse.json({ success: true, requestNo: "FAKE-000" });
  }

  const ip = getClientIp(request.headers);
  const cfg = await getTicketConfig();

  // stream ปลายทาง — ไม่ส่ง/ไม่ตรง/ปิดใช้งานอยู่ → fallback it_support (ค่าเริ่มต้นที่ active เสมอ)
  const requestedStream = body.streamCode ? await getRequestStreamByCode(body.streamCode) : null;
  const stream = requestedStream?.active ? requestedStream : await getRequestStreamByCode("it_support");
  if (!stream) {
    return NextResponse.json({ success: false, error: "ไม่พบประเภทคำร้องปลายทาง" }, { status: 500 });
  }

  try {
    // Basic rate limiting: max 5 submissions per IP+stream in the last 10 minutes — แยกตัวนับต่อ stream
    // กันบั๊ก HIS/CRM ที่มีคนแจ้งรัวๆ บล็อกไม่ให้ IP เดียวกัน (ทั้งแผนกอยู่หลัง NAT เดียวกัน) แจ้งซ่อม IT ด่วนได้
    // เพดานรวมทุก IP ต่อชั่วโมง — ตัวนับต่อ IP ด้านล่างหลบได้ด้วยการกระจาย IP (แต่ละใบยิงแจ้งเตือนออกนอกระบบ)
    const hourTotal = await prisma.repairRequest.count({ where: { ipAddress: { not: null }, createdAt: { gte: new Date(Date.now() - 60 * 60 * 1000) } } });
    if (hourTotal >= PUBLIC_FORM_HOURLY_CAP) {
      return NextResponse.json({ success: false, error: "ขณะนี้มีคำร้องเข้ามาจำนวนมากผิดปกติ กรุณาลองใหม่ภายหลัง หรือติดต่อฝ่าย IT โดยตรง" }, { status: 429 });
    }
    const recentCount = await prisma.repairRequest.count({
      where: {
        ipAddress: ip,
        streamId: stream.id,
        createdAt: { gte: new Date(Date.now() - 10 * 60 * 1000) },
      },
    });
    if (recentCount >= 5) {
      return NextResponse.json(
        { success: false, error: "ส่งคำร้องบ่อยเกินไป กรุณาลองใหม่ภายหลัง" },
        { status: 429 }
      );
    }

    // Server-side validation — ข้อบังคับพื้นฐานที่ทุก stream ใช้ร่วมกันจริง (reporterName/description/
    // priority เป็นฟิลด์ streamCode=null เสมอ ทุก stream เห็นเหมือนกันหมด) ส่วน location/problemTypes
    // **ไม่ใช่ข้อบังคับสากลอีกต่อไป** — HIS/CRM ไม่มีสถานที่/ประเภท Hardware ให้เลือก (งานซอฟต์แวร์ออนไลน์
    // ไม่ผูกกับสถานที่จริง) ต้องเช็คผ่านตาราง TicketField ที่กรองตาม stream ด้านล่างแทน ไม่ใช่ hardcode ที่นี่
    const errors: string[] = [];
    if (!body.reporterName || !body.reporterName.trim()) errors.push("กรุณากรอกชื่อ-นามสกุล");
    if (!body.description || !body.description.trim()) errors.push("กรุณากรอกรายละเอียดปัญหา");
    if (!body.priority || !VALID_PRIORITIES.includes(body.priority as (typeof VALID_PRIORITIES)[number])) {
      errors.push("กรุณาเลือกความเร่งด่วน");
    }
    const streamFields = await prisma.ticketField.findMany({
      where: { active: true, required: true, OR: [{ streamCode: null }, { streamCode: stream.code }] },
      select: { mapsTo: true, label: true },
    });
    const CORE_CHECK: Record<string, (b: ReportIssueBody) => boolean> = {
      departmentId: (b) => b.departmentId == null,
      incidentDate: (b) => !b.incidentDate,
      reporterSurname: (b) => !b.reporterSurname?.trim(),
      reporterPhone: (b) => !b.reporterPhone?.trim(),
      location: (b) => !b.location?.trim(),
      problemTypes: (b) => !b.problemTypes || b.problemTypes.length === 0,
    };
    for (const f of streamFields) {
      if (!f.mapsTo || !CORE_CHECK[f.mapsTo]) continue; // reporterName/description/priority เช็คไปแล้วด้านบน (สากลทุก stream)
      if (CORE_CHECK[f.mapsTo](body)) errors.push(`กรุณากรอก${f.label}`);
    }

    if (errors.length > 0) {
      return NextResponse.json({ success: false, error: errors.join(", ") }, { status: 400 });
    }

    // เก็บเฉพาะ path รูปที่อยู่ใน tickets/ (กันยัด path มั่ว) และไม่เกินจำนวนที่ตั้งค่าไว้
    const attachments = Array.isArray(body.attachments)
      ? body.attachments.filter((p) => typeof p === "string" && /^tickets\/\d{4}-\d{2}-\d{2}\/\d+-[a-z0-9]+\.webp$/.test(p)).slice(0, cfg.maxFiles)
      : [];

    // มอบหมายอัตโนมัติตามเจ้าของประเภทคำร้อง (ตั้งที่ /settings/service-desk)
    // HIS/CRM มีเจ้าของตายตัวคนเดียวต่อระบบอยู่แล้ว ถ้าไม่เติมชื่อให้ตั้งแต่ตอนรับเข้า คำร้องจะไปกอง
    // ในคอลัมน์ "ใหม่ (ยังไม่มีใครรับ)" ปนกับงาน IT ที่ต้องรีบหาคนรับจริง ๆ และทำให้ชิป "ยังไม่มอบหมาย"
    // ซึ่งเป็นตัวกรอง triage หลักของทีม IT นับงานของทีมอื่นเข้าไปด้วย (ตัวเลขที่ใช้ประเมินภาระงานผิด)
    // ⚠️ ต้องยืนยันว่าอีเมลนี้มีบัญชีที่ยังใช้งานอยู่จริงก่อนเขียนเสมอ — ช่องนี้เป็น free-text ในหน้าตั้งค่า
    // และเคยกรอกผิดมาแล้วจริง (AppUser.email กับ Employee.email ของคนเดียวกันสะกดคนละแบบ) ถ้าปล่อยให้
    // อีเมลที่ไม่มีเจ้าของหลุดลงไป คำร้องจะดูเหมือน "มีคนรับแล้ว" ทั้งที่ไม่มีใครเห็น = แย่กว่าปล่อยว่าง
    const autoAssigneeEmail = stream.defaultAssigneeEmail?.trim() || null;
    const autoAssignee = autoAssigneeEmail
      ? await prisma.appUser.findFirst({ where: { email: autoAssigneeEmail, isActive: true }, select: { email: true } })
      : null;

    // เครื่องที่สแกนสติ๊กเกอร์มา (เฉพาะคำร้อง IT) → แนบเป็นรายการหนึ่งใน extraData ใต้คีย์ของระบบ
    // คีย์นี้เขียนได้จากที่นี่เท่านั้น: ลบของที่เบราว์เซอร์ส่งมาในคีย์เดียวกันทิ้งก่อนเสมอ กันปลอมชื่อเครื่อง
    const extraData: Record<string, unknown> = body.extraData && typeof body.extraData === "object" ? { ...body.extraData } : {};
    delete extraData[SCANNED_DEVICE_EXTRA_KEY];
    const scanned = stream.code === "it_support" ? await resolveScannedDevice(body.assetToken) : null;
    if (scanned) extraData[SCANNED_DEVICE_EXTRA_KEY] = { label: SCANNED_DEVICE_EXTRA_LABEL, value: scanned.label };
    const hasExtra = Object.keys(extraData).length > 0;

    const data: Omit<Prisma.RepairRequestCreateInput, "requestNo"> = {
      reporterName: body.reporterName!.trim(),
      reporterSurname: body.reporterSurname?.trim() || null,
      reporterPhone: body.reporterPhone?.trim() || null,
      // location/problemTypes ไม่บังคับกรอกอีกต่อไปสำหรับ stream ที่ไม่ได้ตั้งเป็น required (เช่น HIS/CRM
      // ไม่มีสถานที่จริงให้ระบุ — งานซอฟต์แวร์ออนไลน์) แต่คอลัมน์ในฐานข้อมูลยัง NOT NULL อยู่ (ไม่ได้ migrate
      // ให้ nullable เพราะ it_support ยังใช้อยู่จริง) ค่าว่าง "" / [] จึงเป็นค่าที่ถูกต้องตามชนิดข้อมูลเสมอ
      problemTypes: body.problemTypes ?? [],
      description: body.description!.trim(),
      incidentDate: parseDateInput(body.incidentDate),
      location: (body.location ?? "").trim(),
      // ช่องในฟอร์มสาธารณะคือ **ผลกระทบ** (คำให้การของผู้แจ้ง) ไม่ใช่ความสำคัญโดยตรงอีกต่อไป
      // ความสำคัญคำนวณจากตาราง impact x urgency — ตอนแจ้งยังไม่มีใครใน IT ประเมิน (urgency = null)
      // ซึ่งตารางให้ผลเท่ากับ impact พอดี ค่าที่ได้จึงเหมือนพฤติกรรมเดิมทุกประการ (docs/adr/0018)
      impact: body.priority as (typeof VALID_PRIORITIES)[number],
      priority: computePriority(body.priority as (typeof VALID_PRIORITIES)[number], null),
      extraData: hasExtra ? (extraData as Prisma.InputJsonValue) : undefined,
      attachments,
      ipAddress: ip,
      stream: { connect: { id: stream.id } },
      ...(autoAssignee ? { assignedToEmail: autoAssignee.email } : {}),
      ...(body.departmentId ? { department: { connect: { id: body.departmentId } } } : {}),
    };

    // ออกเลขลำดับรายวัน + รหัสติดตาม พร้อม retry กันชนตอน race (unique constraint P2002)
    // NB: P2002 อาจมาจาก requestNo หรือ trackToken ก็ได้ — สุ่มใหม่ทั้งคู่ในรอบถัดไป
    // เลขที่ใบเดินแยกสายกันตาม stream.prefix (RQ/HIS/CRM) — nextSeq หาเลขสูงสุดของ prefix นั้นเท่านั้น
    const prefix = dailyPrefix(stream.prefix);
    let requestNo = "";
    let trackToken = "";
    let created = false;
    for (let attempt = 0; attempt < 6 && !created; attempt++) {
      const seq = await nextSeq(prefix);
      requestNo = `${prefix}${String(seq).padStart(4, "0")}`;
      trackToken = generateTrackToken();
      try {
        await prisma.repairRequest.create({ data: { ...data, requestNo, trackToken } });
        created = true;
      } catch (e) {
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") continue; // ชน → คำนวณใหม่
        throw e;
      }
    }
    if (!created) {
      return NextResponse.json({ success: false, error: "ออกเลขคำร้องไม่สำเร็จ กรุณาลองใหม่" }, { status: 503 });
    }
    // /repairs/requests, /his, /crm ครอบด้วย unstable_cache — ไม่ผ่าน server action (route นี้เป็น
    // public API) จึงไม่มี revalidatePath/updateTag อัตโนมัติ ต้องเรียกเองตรงนี้ ไม่งั้นคำร้องใหม่
    // จะไม่โผล่บนกระดานจนกว่า TTL 20 วิ จะหมดอายุ
    revalidateTag(PAGE_CACHE_TAGS.serviceRequests, { expire: 0 });
    // เตะกระดานที่เจ้าหน้าที่เปิดค้างไว้ให้ดึงใบใหม่ขึ้นเอง ไม่ต้องกด refresh (ดู lib/realtime/topics.ts)
    scheduleRefresh("repair-requests");

    // แจ้งเตือน Discord (ไม่บล็อกการตอบกลับ ถ้าไม่ได้ตั้ง webhook ก็เงียบ)
    // จงใจไม่ใส่รหัสติดตาม (trackToken) หรือลิงก์ติดตามในข้อความ Discord เพราะรหัสนี้เปิดให้เห็นชื่อ/เบอร์โทร/รายละเอียด/รูปของผู้แจ้ง
    // การใส่ไว้ใน log ของแชทถาวรจะขยายวงคนที่ถือรหัสนี้โดยไม่จำเป็น — เจ้าหน้าที่ IT ให้คัดลอกลิงก์ติดตามจากปุ่มในหน้าแอดมิน (ที่ต้อง login) แทน
    if (cfg.discordEnabled) {
      const fullName = [body.reporterName, body.reporterSurname].filter(Boolean).join(" ").trim();
      const streamTag = stream.code === "it_support" ? "" : ` [${stream.name}]`;
      // ยิงหลังตอบกลับ response แล้ว (ไม่บล็อกฟอร์ม) แต่ต้องผ่าน after() ไม่ใช่ fire-and-forget เฉยๆ
      // — Vercel อาจ freeze function ทิ้งก่อน fetch ไป Discord เสร็จถ้าไม่ผูกกับ waitUntil (เจอจริงจาก
      // การทดสอบ mockup 2569-09-14: design/loan/idea ที่ยิงแบบ fire-and-forget เดิมหายเงียบบางครั้ง)
      const deptId = body.departmentId;
      const loc = (body.location ?? "").trim();
      // ฟิลด์ custom ที่แอดมินเพิ่มเองผ่าน /settings/ticket-form (ไม่มี mapsTo) เก็บใน extraData เป็น
      // { [key]: { label, value } } — ต่อท้ายเป็น field แยกทุกรายการที่มีค่าจริง (checkbox/array คั่น ", ")
      const extraFields: [string, string | null | undefined][] = Object.values(extraData)
        .filter((e): e is { label?: string; value?: unknown } => !!e && typeof e === "object")
        .map((e) => [e.label ?? "-", Array.isArray(e.value) ? e.value.join(", ") : String(e.value ?? "").trim()]);
      after(async () => {
        const dept = await departmentName(deptId);
        return postDiscord({
          embeds: [{
            title: `🎫 คำร้องแจ้งปัญหาใหม่${streamTag} · ${requestNo}`,
            description: (body.description ?? "").trim().slice(0, 1024) || undefined,
            color: DISCORD_CATEGORY_COLOR[stream.code] ?? DISCORD_CATEGORY_COLOR.it_support,
            timestamp: new Date().toISOString(),
            fields: discordFields([
              ["ผู้แจ้ง", fullName || null],
              ["เบอร์โทร", body.reporterPhone],
              ["แผนก", dept],
              ["สถานที่", loc],
              ["ประเภทปัญหา", (body.problemTypes ?? []).join(", ") || null],
              ["ความเร่งด่วน", body.priority ? cfg.priorityLabels[body.priority as keyof typeof cfg.priorityLabels] ?? body.priority : null],
              ["เริ่มมีปัญหา", body.incidentDate],
              ...extraFields,
              ["ไฟล์แนบ", attachments.length ? `${attachments.length} รายการ` : null],
            ]),
          }],
        }, stream.code).catch(() => {});
      });
    }

    // ป๊อปอัปกลางจอ/Web Push — คนละสวิตช์จาก Discord โดยตั้งใจ (ไม่ผูกกับ cfg.discordEnabled) เพราะ
    // นี่คือแจ้งเตือนส่วนตัวของแต่ละเจ้าหน้าที่ ไม่ใช่ช่องทางกลางขององค์กร — เงียบเองถ้ายังไม่ได้ตั้ง VAPID
    const popupCategory = STREAM_CODE_TO_POPUP_CATEGORY[stream.code];
    if (popupCategory) {
      const fullNameForPush = [body.reporterName, body.reporterSurname].filter(Boolean).join(" ").trim();
      // ส่งแค่ค่าดิบ — ข้อความจริง (title/body) ประกอบจากแม่แบบที่แอดมินตั้งไว้เองที่
      // /settings/notify-channels (ดูคอมเมนต์ใน send-popup-push.ts)
      after(() => sendPopupPush(popupCategory, {
        requestNo,
        name: fullNameForPush || "ไม่ระบุชื่อ",
        detail: (body.description ?? "").trim().slice(0, 120),
      }));
    }

    return NextResponse.json({ success: true, requestNo, trackToken });
  } catch (e) {
    console.error("report-issue submission failed", e);
    return NextResponse.json(
      { success: false, error: "เกิดข้อผิดพลาดในการบันทึกข้อมูล กรุณาลองใหม่อีกครั้ง" },
      { status: 500 }
    );
  }
}
