import { NextResponse, type NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { generateTrackToken } from "@/lib/track-token-server";
import { nextLoanNo, parseLoanRunning } from "@/lib/utils/loan-no";
import { assetHasLoanConflict, LOANABLE_ASSET_STATUSES } from "@/lib/queries/loan-conflicts";
import { parseDateInput } from "@/lib/utils";

export const runtime = "nodejs";

interface LoanRequestBody {
  assetId?: number;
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

/** เหตุผลเดียวกับ report-issue: x-real-ip ก่อน แล้วค่อย fallback ไปตัวขวาสุดของ x-forwarded-for */
function getClientIp(request: NextRequest): string {
  const real = request.headers.get("x-real-ip");
  if (real) return real.trim();
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const parts = forwarded.split(",").map((s) => s.trim()).filter(Boolean);
    if (parts.length > 0) return parts[parts.length - 1];
  }
  return "unknown";
}

export async function POST(request: NextRequest) {
  let body: LoanRequestBody;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: "ข้อมูลที่ส่งมาไม่ถูกต้อง" }, { status: 400 });
  }

  // Honeypot: silently "succeed" without writing to DB
  if (body.website && body.website.trim() !== "") {
    return NextResponse.json({ success: true, loanNo: "FAKE-000" });
  }

  const ip = getClientIp(request);

  try {
    const recentCount = await prisma.assetLoan.count({
      where: { ipAddress: ip, createdAt: { gte: new Date(Date.now() - 10 * 60 * 1000) } },
    });
    if (recentCount >= 5) {
      return NextResponse.json({ success: false, error: "ส่งคำขอบ่อยเกินไป กรุณาลองใหม่ภายหลัง" }, { status: 429 });
    }

    const errors: string[] = [];
    if (!body.assetId) errors.push("กรุณาเลือกอุปกรณ์");
    if (!body.borrowerName || !body.borrowerName.trim()) errors.push("กรุณากรอกชื่อ-นามสกุล");
    if (!body.purpose || !body.purpose.trim()) errors.push("กรุณาระบุงานที่ใช้");
    const startDate = parseDateInput(body.startDate);
    const endDate = parseDateInput(body.endDate);
    if (!startDate || !endDate) errors.push("กรุณาเลือกวันที่จะใช้และวันที่คืน");
    if (startDate && endDate && endDate < startDate) errors.push("วันที่คืนต้องไม่ก่อนวันที่จะใช้");
    if (errors.length > 0) return NextResponse.json({ success: false, error: errors.join(", ") }, { status: 400 });

    const asset = await prisma.asset.findUnique({ where: { id: body.assetId }, select: { id: true, isLoanable: true, status: true } });
    if (!asset || !asset.isLoanable || !LOANABLE_ASSET_STATUSES.includes(asset.status as (typeof LOANABLE_ASSET_STATUSES)[number])) {
      return NextResponse.json({ success: false, error: "ไม่พบอุปกรณ์ที่เลือก หรือเครื่องนี้ไม่เปิดให้ยืม" }, { status: 400 });
    }

    let signaturePath: string | null = null;
    if (body.signatureDataUrl?.startsWith("data:image/png;base64,")) {
      const { createAdminClient, MEDIA_BUCKET } = await import("@/lib/supabase/admin");
      const buffer = Buffer.from(body.signatureDataUrl.split(",")[1], "base64");
      const path = `loans/pending/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.png`;
      const admin = createAdminClient();
      const { error } = await admin.storage.from(MEDIA_BUCKET).upload(path, buffer, { contentType: "image/png", upsert: false });
      if (!error) signaturePath = path;
    }

    const buddhistYear = startDate!.getFullYear() + 543;
    let loanNo = "";
    let trackToken = "";
    let created = false;
    let conflictDetected = false;
    for (let attempt = 0; attempt < 6 && !created && !conflictDetected; attempt++) {
      trackToken = generateTrackToken();
      try {
        // เช็คจองซ้อน + ออกเลขที่ + สร้างแถว อยู่ในทรานแซกชันเดียวกันแบบ Serializable
        // กันสองคนส่งฟอร์มพร้อมกันจองเครื่อง/ช่วงวันเดียวกันแล้วผ่านการเช็คทั้งคู่ (race condition)
        loanNo = await prisma.$transaction(async (tx) => {
          const conflict = await assetHasLoanConflict(tx, asset.id, startDate!, endDate!);
          if (conflict) throw new Error("LOAN_CONFLICT");
          const latest = await tx.assetLoan.findFirst({
            where: { loanNo: { startsWith: `LN-${buddhistYear}-` } },
            orderBy: { loanNo: "desc" },
            select: { loanNo: true },
          });
          const lastRunning = latest ? parseLoanRunning(latest.loanNo, buddhistYear) : 0;
          const no = nextLoanNo(startDate!.getFullYear(), lastRunning);
          await tx.assetLoan.create({
            data: {
              loanNo: no, trackToken, assetId: asset.id,
              borrowerName: body.borrowerName!.trim(),
              borrowerSurname: body.borrowerSurname?.trim() || null,
              borrowerPhone: body.borrowerPhone?.trim() || null,
              departmentId: body.departmentId ?? null,
              purpose: body.purpose!.trim(), startDate: startDate!, endDate: endDate!,
              status: "requested", signaturePath, ipAddress: ip,
            },
          });
          return no;
        }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
        created = true;
      } catch (e) {
        if (e instanceof Error && e.message === "LOAN_CONFLICT") { conflictDetected = true; continue; }
        if (e instanceof Prisma.PrismaClientKnownRequestError && (e.code === "P2002" || e.code === "P2034")) continue;
        throw e;
      }
    }
    if (conflictDetected) return NextResponse.json({ success: false, error: "เครื่องนี้ถูกจองในช่วงเวลาที่เลือกแล้ว กรุณาเลือกเครื่องอื่นหรือวันอื่น" }, { status: 409 });
    if (!created) return NextResponse.json({ success: false, error: "ออกเลขที่ยืมไม่สำเร็จ กรุณาลองใหม่" }, { status: 503 });

    return NextResponse.json({ success: true, loanNo, trackToken });
  } catch (e) {
    console.error("loan-request submission failed", e);
    return NextResponse.json({ success: false, error: "เกิดข้อผิดพลาดในการบันทึกข้อมูล กรุณาลองใหม่อีกครั้ง" }, { status: 500 });
  }
}
