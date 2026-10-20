import { createHmac, timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getNotifyConfig } from "@/lib/notify-config";
import { replyLine } from "@/lib/notify";
import { decideByToken } from "@/lib/actions/access-approval-public";
import { decideChangeByToken } from "@/lib/actions/change-approval-public";
import { accessApprovalUrl } from "@/lib/access-request-token";

export const runtime = "nodejs";

/**
 * รับ webhook จาก LINE Messaging API — 2 อย่างเท่านั้นที่ต้องรู้จัก:
 * 1. postback (กดปุ่มอนุมัติ/ไม่อนุมัติในการ์ด) → เรียก decideByToken() ตัวเดิมที่หน้า /approve-access
 *    ใช้อยู่แล้ว ระบบยืนยันตัวตนเดียวกันทุกประการ (ต่างแค่ช่องทางส่งโทเคนมา)
 * 2. message (ข้อความ) → เทียบกับรหัสผูกบัญชี LINE ที่ IT สร้างไว้ (LineLinkCode) ถ้าตรง ผูก LINE
 *    user ID เข้ากับ Employee/AppUser ทันที
 *
 * ต้องตอบ 200 เสมอแม้ประมวลผลข้าง ในล้มเหลว — LINE จะ retry ซ้ำถ้าไม่ได้ 200 ภายในไม่กี่วินาที
 */

function verifySignature(rawBody: string, signatureHeader: string | null, channelSecret: string): boolean {
  if (!signatureHeader) return false;
  const expected = createHmac("sha256", channelSecret).update(rawBody).digest("base64");
  const a = Buffer.from(expected);
  const b = Buffer.from(signatureHeader);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

async function handleLinkCode(rawText: string, replyToken: string | undefined, lineUserId: string): Promise<void> {
  const code = rawText.trim();
  if (!/^\d{6}$/.test(code)) return; // ไม่ใช่รูปแบบรหัส 6 หลัก — เงียบไว้ ไม่ตอบ กันสแปม/ข้อความคุยเล่นอื่น ๆ

  // กันเดารหัส: รหัสมีแค่ 6 หลัก ใครก็แอด OA แล้วส่งเลขรัว ๆ ได้ ถ้าเดาถูกตอนที่ IT เปิดรหัสค้างไว้ จะได้ผูก LINE ของตัวเอง
  // เข้ากับบัญชีผู้อนุมัติ · ผิดได้ 5 ครั้ง/10 นาทีต่อบัญชี LINE และรวมทั้งระบบ 50 ครั้ง/10 นาที
  const since = new Date(Date.now() - 10 * 60 * 1000);
  const [mine, all] = await Promise.all([
    prisma.auditLog.count({ where: { entity: "line_link_fail", entityRef: lineUserId.slice(0, 60), createdAt: { gte: since } } }),
    prisma.auditLog.count({ where: { entity: "line_link_fail", createdAt: { gte: since } } }),
  ]);
  if (mine >= 5 || all >= 50) {
    if (replyToken) await replyLine(replyToken, [{ type: "text", text: "ลองรหัสผิดหลายครั้งเกินไป กรุณารอสักครู่แล้วลองใหม่ หรือติดต่อฝ่าย IT" }]);
    return;
  }

  const row = await prisma.lineLinkCode.findUnique({ where: { code } });
  if (!row || row.usedAt || row.expiresAt.getTime() <= Date.now()) {
    await prisma.auditLog.create({ data: { entity: "line_link_fail", entityRef: lineUserId.slice(0, 60), action: "create", summary: "รหัสผูก LINE ไม่ถูกต้อง" } })
      .catch((e) => console.error("line_link_fail audit failed:", (e as Error).message));
    if (replyToken) await replyLine(replyToken, [{ type: "text", text: "รหัสนี้ใช้ไม่ได้แล้ว (หมดอายุ/ใช้ไปแล้ว) — ขอรหัสใหม่จากฝ่าย IT" }]);
    return;
  }

  let name = "";
  await prisma.$transaction(async (tx) => {
    if (row.employeeId) {
      const emp = await tx.employee.update({ where: { id: row.employeeId }, data: { lineUserId }, select: { fullName: true } });
      name = emp.fullName;
    } else if (row.appUserId) {
      const u = await tx.appUser.update({ where: { id: row.appUserId }, data: { lineUserId }, select: { fullName: true, email: true } });
      name = u.fullName ?? u.email;
    }
    await tx.lineLinkCode.update({ where: { id: row.id }, data: { usedAt: new Date() } });
  });

  if (replyToken) await replyLine(replyToken, [{ type: "text", text: `ผูกบัญชี LINE สำเร็จ — ยินดีต้อนรับคุณ${name}\nต่อไปคำขออนุมัติจะส่งมาที่แชทนี้โดยตรง` }]);
}

async function handlePostback(data: string, replyToken: string | undefined): Promise<void> {
  const sep = data.indexOf(":");
  if (sep === -1) return;
  const action = data.slice(0, sep);
  const rawToken = data.slice(sep + 1);
  // ใบขอเปลี่ยนแปลงระบบ (lib/changes-server.ts) — การ์ดมีปุ่มอนุมัติแบบ postback ส่วนไม่อนุมัติเป็นลิงก์ไปหน้ากรอกเหตุผลอยู่แล้ว
  if (action === "chg-approve") {
    const r = await decideChangeByToken({ rawToken, approve: true, via: "line" });
    if (replyToken) await replyLine(replyToken, [{ type: "text", text: r.ok ? "✅ อนุมัติใบขอเปลี่ยนแปลงแล้ว ขอบคุณครับ" : `ทำรายการไม่สำเร็จ: ${r.error ?? "ไม่ทราบสาเหตุ"}` }]);
    return;
  }
  if (action !== "approve" && action !== "reject") return;

  // ไม่อนุมัติต้องมีเหตุผล แต่ปุ่มในการ์ด LINE ไม่มีช่องกรอก — ส่งลิงก์หน้าอนุมัติกลับไปให้กรอกเหตุผลที่นั่นแทน (ยังไม่บันทึกอะไร)
  if (action === "reject") {
    if (replyToken) {
      const url = accessApprovalUrl((process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/+$/, ""), rawToken);
      await replyLine(replyToken, [{ type: "text", text: `การไม่อนุมัติต้องระบุเหตุผล กรุณาเปิดลิงก์นี้เพื่อกรอกเหตุผลแล้วกดไม่อนุมัติ\n${url}` }]);
    }
    return;
  }

  const r = await decideByToken({ rawToken, approve: true });
  if (!replyToken) return;
  const text = r.ok ? "✅ อนุมัติแล้ว ขอบคุณครับ" : `ทำรายการไม่สำเร็จ: ${r.error ?? "ไม่ทราบสาเหตุ"}`;
  await replyLine(replyToken, [{ type: "text", text }]);
}

export async function POST(request: NextRequest) {
  const rawBody = await request.text();
  const cfg = await getNotifyConfig();
  if (!cfg.lineChannelSecret) return NextResponse.json({ ok: false, error: "ยังไม่ได้ตั้งค่า LINE" }, { status: 503 });

  const signature = request.headers.get("x-line-signature");
  if (!verifySignature(rawBody, signature, cfg.lineChannelSecret)) {
    return NextResponse.json({ ok: false, error: "signature ไม่ถูกต้อง" }, { status: 401 });
  }

  let body: { events?: Array<Record<string, unknown>> };
  try {
    body = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ ok: true }); // ปล่อยผ่าน (เช่นตอนกด Verify ใน console ที่ส่ง body ว่าง)
  }

  for (const event of body.events ?? []) {
    try {
      const replyToken = typeof event.replyToken === "string" ? event.replyToken : undefined;
      const source = event.source as { userId?: string } | undefined;
      const userId = source?.userId;

      if (event.type === "postback") {
        const postback = event.postback as { data?: string } | undefined;
        if (postback?.data) await handlePostback(postback.data, replyToken);
      } else if (event.type === "message" && userId) {
        const message = event.message as { type?: string; text?: string } | undefined;
        if (message?.type === "text" && message.text) await handleLinkCode(message.text, replyToken, userId);
      }
    } catch {
      // ข้าม event นี้ไป ไม่ให้ event หนึ่งพังทั้ง batch — LINE ส่งมาเป็น array ได้หลาย event ต่อ request
    }
  }

  return NextResponse.json({ ok: true });
}
