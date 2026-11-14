import { NextResponse, type NextRequest, after } from "next/server";
import { revalidateTag } from "next/cache";
import { scheduleRefresh } from "@/lib/realtime/broadcast";
import { getClientIp, PUBLIC_FORM_HOURLY_CAP } from "@/lib/client-ip";
import { parseSignaturePng } from "@/lib/signature-data-url";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { postDiscord, departmentName, discordFields, DISCORD_CATEGORY_COLOR } from "@/lib/notify";
import { generateTrackToken } from "@/lib/track-token-server";
import { nextLoanNo, parseLoanRunning } from "@/lib/utils/loan-no";
import { assetHasLoanConflict, LOANABLE_ASSET_STATUSES } from "@/lib/queries/loan-conflicts";
import { reservationBlockedReason } from "@/lib/onboarding/reserve-guard";
import { loanDeviceLabel } from "@/lib/utils/loan-device-label";
import { parseDateInput, thTodayDate } from "@/lib/utils";
import { publicLoanRangeError } from "@/lib/loans/loan-request-limits";

export const runtime = "nodejs";

interface LoanRequestBody {
  assetIds?: number[];
  borrowerName?: string;
  borrowerSurname?: string;
  borrowerPhone?: string;
  departmentId?: number;
  purpose?: string;
  startDate?: string;
  endDate?: string;
  signatureDataUrl?: string;
  website?: string; // honeypot
}

/** สร้างใบยืมเดียว (ในทรานแซกชันของตัวเอง) — คืน null ถ้าเครื่องนี้ชนคิว ไม่โยน error ให้ทั้งคำขอล้ม */
async function createSingleLoan(params: {
  assetId: number; startDate: Date; endDate: Date; buddhistYear: number;
  requestGroupToken: string; ip: string;
  borrowerName: string; borrowerSurname: string | null; borrowerPhone: string | null;
  departmentId: number | null; purpose: string; signaturePath: string | null;
}): Promise<{ loanNo: string; trackToken: string } | null> {
  for (let attempt = 0; attempt < 6; attempt++) {
    const trackToken = generateTrackToken();
    try {
      return await prisma.$transaction(async (tx) => {
        const conflict = await assetHasLoanConflict(tx, params.assetId, params.startDate, params.endDate);
        // เครื่องที่จองไว้ให้พนักงานใหม่ นับเป็นชนคิวเหมือนกัน (ไม่บอกชื่อพนักงานใหม่ให้คนนอกเห็น)
        if (conflict || (await reservationBlockedReason(tx, params.assetId, null))) throw new Error("LOAN_CONFLICT");
        const latest = await tx.assetLoan.findFirst({
          where: { loanNo: { startsWith: `LN-${params.buddhistYear}-` } },
          orderBy: { loanNo: "desc" },
          select: { loanNo: true },
        });
        const lastRunning = latest ? parseLoanRunning(latest.loanNo, params.buddhistYear) : 0;
        const loanNo = nextLoanNo(params.startDate.getFullYear(), lastRunning);
        await tx.assetLoan.create({
          data: {
            loanNo, trackToken, requestGroupToken: params.requestGroupToken, assetId: params.assetId,
            borrowerName: params.borrowerName, borrowerSurname: params.borrowerSurname, borrowerPhone: params.borrowerPhone,
            departmentId: params.departmentId, purpose: params.purpose,
            startDate: params.startDate, endDate: params.endDate,
            status: "requested", signaturePath: params.signaturePath, ipAddress: params.ip,
          },
        });
        return { loanNo, trackToken };
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (e) {
      if (e instanceof Error && e.message === "LOAN_CONFLICT") return null;
      if (e instanceof Prisma.PrismaClientKnownRequestError && (e.code === "P2002" || e.code === "P2034")) continue;
      throw e;
    }
  }
  return null; // หมดโควต้า retry (ชนเลขที่/token ซ้ำเกิน 6 ครั้ง — เกิดยากมาก)
}

export async function POST(request: NextRequest) {
  let body: LoanRequestBody;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: "ข้อมูลที่ส่งมาไม่ถูกต้อง" }, { status: 400 });
  }

  if (body.website && body.website.trim() !== "") {
    return NextResponse.json({ success: true, created: [], skipped: [], requestGroupToken: null });
  }

  const ip = getClientIp(request.headers);

  try {
    // เดิมนับเป็น "แถว assetLoan" — ฟอร์มนี้เลือกได้ถึง 10 เครื่อง/ครั้ง ต่างจาก report-issue/
    // procurement-request ที่ 1 submission = 1 แถวเสมอ ยืม 5 เครื่องถูกต้องครั้งเดียวก็ชนเพดานทันที
    // (ยิ่งอันตรายที่ล็อบบี้ที่หลายคนแชร์ IP เดียวผ่าน WiFi กลาง) ต้องนับเป็น "จำนวนครั้งที่ยิง POST"
    // (distinct requestGroupToken) ไม่ใช่จำนวนแถวที่ insert
    const recentGroups = await prisma.assetLoan.findMany({
      where: { ipAddress: ip, createdAt: { gte: new Date(Date.now() - 10 * 60 * 1000) } },
      select: { requestGroupToken: true },
      distinct: ["requestGroupToken"],
    });
    if (recentGroups.length >= 5) {
      return NextResponse.json({ success: false, error: "ส่งคำขอบ่อยเกินไป กรุณาลองใหม่ภายหลัง" }, { status: 429 });
    }
    // เพดานรวมทุก IP ต่อชั่วโมง (นับเป็นครั้งที่ส่ง ไม่ใช่จำนวนเครื่อง) — กันจองเครื่องทั้งคลังด้วยการกระจาย IP
    const hourGroups = await prisma.assetLoan.findMany({
      where: { ipAddress: { not: null }, createdAt: { gte: new Date(Date.now() - 60 * 60 * 1000) } },
      select: { requestGroupToken: true },
      distinct: ["requestGroupToken"],
    });
    if (hourGroups.length >= PUBLIC_FORM_HOURLY_CAP) {
      return NextResponse.json({ success: false, error: "ขณะนี้มีคำขอเข้ามาจำนวนมากผิดปกติ กรุณาลองใหม่ภายหลัง หรือติดต่อฝ่าย IT โดยตรง" }, { status: 429 });
    }

    // validate + cap ก่อนแตะ DB — กัน body ที่ไม่ใช่ array ของ number ล้มด้วย 500 ทั่วไป และกันขอทีเดียวหมดคลัง (จำกัด 10 ชิ้น/ครั้ง)
    const assetIds = Array.isArray(body.assetIds)
      ? [...new Set(body.assetIds.filter((id): id is number => Number.isInteger(id)))].slice(0, 10)
      : [];

    const errors: string[] = [];
    if (assetIds.length === 0) errors.push("กรุณาเลือกอุปกรณ์อย่างน้อย 1 ชิ้น");
    if (!body.borrowerName || !body.borrowerName.trim()) errors.push("กรุณากรอกชื่อ-นามสกุล");
    if (!body.purpose || !body.purpose.trim()) errors.push("กรุณาระบุงานที่ใช้");
    const startDate = parseDateInput(body.startDate);
    const endDate = parseDateInput(body.endDate);
    if (!startDate || !endDate) errors.push("กรุณาเลือกวันที่จะใช้และวันที่คืน");
    if (startDate && endDate && endDate < startDate) errors.push("วันที่คืนต้องไม่ก่อนวันที่จะใช้");
    if (startDate) {
      const todayStart = thTodayDate();
      if (startDate < todayStart) errors.push("วันที่จะใช้ต้องไม่ใช่วันที่ผ่านมาแล้ว");
      // ฟอร์มไม่ต้องล็อกอิน — เดิมไม่จำกัดวันคืน ส่งคำขอยืมยาวถึงปี 2600 แล้วเครื่องติดจองจนคนอื่นจองไม่ได้
      else if (endDate && endDate >= startDate) {
        const rangeError = publicLoanRangeError(startDate, endDate, todayStart);
        if (rangeError) errors.push(rangeError);
      }
    }
    if (errors.length > 0) return NextResponse.json({ success: false, error: errors.join(", ") }, { status: 400 });

    const assets = await prisma.asset.findMany({
      where: { id: { in: assetIds } },
      select: { id: true, isLoanable: true, status: true, deviceName: true, brand: true, itemType: true, category: { select: { code: true, nameTh: true } } },
    });
    const validAssets = assets.filter((a) => a.isLoanable && LOANABLE_ASSET_STATUSES.includes(a.status as (typeof LOANABLE_ASSET_STATUSES)[number]));
    // เดิมเครื่องที่ status เปลี่ยนไประหว่างผู้ใช้กรอกฟอร์ม (เช่น IT เพิ่งส่งซ่อม) หายไปเงียบๆ ไม่ขึ้น
    // ทั้งใน created หรือ skipped — ผู้ใช้เห็นแค่ "ส่งคำขอแล้ว N เครื่อง" โดยไม่รู้ว่าเครื่องที่หายไปคือตัวไหน
    const invalidAssets = assets.filter((a) => !a.isLoanable || !LOANABLE_ASSET_STATUSES.includes(a.status as (typeof LOANABLE_ASSET_STATUSES)[number]));
    const invalidSkipped = invalidAssets.map((a) => ({
      assetLabel: loanDeviceLabel({ categoryCode: a.category.code, categoryNameTh: a.category.nameTh, itemType: a.itemType }),
      deviceName: a.deviceName,
      reason: "เครื่องนี้ปิดให้ยืมแล้ว",
    }));
    if (validAssets.length === 0) {
      return NextResponse.json({ success: false, error: "ไม่พบอุปกรณ์ที่เลือก หรือเครื่องที่เลือกไม่เปิดให้ยืมแล้ว" }, { status: 400 });
    }

    let signaturePath: string | null = null;
    const buffer = parseSignaturePng(body.signatureDataUrl);
    if (buffer) {
      const { createAdminClient, MEDIA_BUCKET } = await import("@/lib/supabase/admin");
      const path = `loans/pending/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.png`;
      const admin = createAdminClient();
      const { error } = await admin.storage.from(MEDIA_BUCKET).upload(path, buffer, { contentType: "image/png", upsert: false });
      if (!error) signaturePath = path;
    }

    const buddhistYear = startDate!.getFullYear() + 543;
    const requestGroupToken = generateTrackToken();

    // deviceName (เช่น NB-10-01) ส่งแยกจาก assetLabel ให้หน้ายืนยันโชว์ชื่อเครื่อง — ข้อความ Discord ใช้ assetLabel เดิม
    const created: { loanNo: string; assetLabel: string; deviceName: string | null }[] = [];
    const skipped: { assetLabel: string; deviceName: string | null; reason: string }[] = [...invalidSkipped];

    for (const asset of validAssets) {
      const label = loanDeviceLabel({ categoryCode: asset.category.code, categoryNameTh: asset.category.nameTh, itemType: asset.itemType });
      const result = await createSingleLoan({
        assetId: asset.id, startDate: startDate!, endDate: endDate!, buddhistYear, requestGroupToken, ip,
        borrowerName: body.borrowerName!.trim(),
        borrowerSurname: body.borrowerSurname?.trim() || null,
        borrowerPhone: body.borrowerPhone?.trim() || null,
        departmentId: body.departmentId ?? null,
        purpose: body.purpose!.trim(), signaturePath,
      });
      if (result) {
        created.push({ loanNo: result.loanNo, assetLabel: label, deviceName: asset.deviceName });
      } else {
        skipped.push({ assetLabel: label, deviceName: asset.deviceName, reason: "ติดจองแล้วในช่วงเวลานี้" });
      }
    }

    if (created.length === 0) {
      return NextResponse.json({ success: false, error: "อุปกรณ์ที่เลือกทั้งหมดถูกจองไปแล้วในช่วงเวลาที่เลือก กรุณาเลือกเครื่องอื่นหรือวันอื่น" }, { status: 409 });
    }

    // ต่างจาก report-issue ที่ยิง webhook เสมอ — คำขอยืมมีบริบทเวลากดดันกว่า (มักยืมด่วนใช้พรุ่งนี้)
    // เดิมไม่มีการแจ้งเตือน IT เลย คำขอนอนเงียบจนกว่าจะมีคนบังเอิญเปิดหน้า /loans เอง
    // ต้องผ่าน after() ไม่ใช่ fire-and-forget เฉยๆ — ดูคอมเมนต์เหตุผลใน report-issue/route.ts
    // ตัวนับ "คำขอยืมรออนุมัติ" ของกระดิ่งอยู่ในแคชกลาง (alerts/pulse-counts.ts แท็ก dashboard-counts) — ล้างก่อนเตะ
    revalidateTag("dashboard-counts", { expire: 0 });
    // เตะกระดิ่งของเจ้าหน้าที่ให้ถามจำนวนใหม่ทันที (กระดิ่งถามตามรอบแค่ทุก 3 นาที — alert-pulse-provider.tsx)
    scheduleRefresh("alerts");
    const deptId = body.departmentId;
    after(async () => {
      const dept = await departmentName(deptId);
      return postDiscord({
        embeds: [{
          title: `📋 คำขอยืมอุปกรณ์ใหม่ · ${created.map((c) => c.loanNo).join(", ")}`,
          description: `📦 ${created.map((c) => c.assetLabel).join(", ")}\n\n${body.purpose!.trim()}`.slice(0, 2000),
          color: DISCORD_CATEGORY_COLOR.loan,
          timestamp: new Date().toISOString(),
          fields: discordFields([
            ["ผู้ยืม", body.borrowerName],
            ["เบอร์โทร", body.borrowerPhone],
            ["แผนก", dept],
            ["ช่วงเวลาที่ยืม", body.startDate && body.endDate ? `${body.startDate} – ${body.endDate}` : null],
          ]),
        }],
      }, "loan").catch(() => {});
    });

    return NextResponse.json({ success: true, created, skipped, requestGroupToken });
  } catch (e) {
    console.error("loan-request submission failed", e);
    return NextResponse.json({ success: false, error: "เกิดข้อผิดพลาดในการบันทึกข้อมูล กรุณาลองใหม่อีกครั้ง" }, { status: 500 });
  }
}
