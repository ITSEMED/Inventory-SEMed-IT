import "server-only";
import { prisma } from "@/lib/prisma";
import { pushLine, type LineMessage } from "@/lib/notify";
import { generateAccessApprovalToken, hashAccessToken } from "@/lib/access-request-token-server";
import { ACCESS_TOKEN_TTL_DAYS } from "@/lib/access-request-token";
import { resolveStepApproverTarget } from "@/lib/access-request-approvers";
import { accessRequestKindLabel } from "@/lib/access-request-flow";
import type { AccessRequest, AccessRequestStep, AccessRequestSystem } from "@prisma/client";

/**
 * ส่งการ์ดอนุมัติเข้า LINE อัตโนมัติทันทีที่ขั้นอนุมัติ "ถึงคิว" — ใช้ระบบโทเคนเดียวกับลิงก์อนุมัติ
 * เฉพาะกิจทุกประการ (issueApprovalLink) ต่างกันแค่ช่องทางส่ง: แปะปุ่มในการ์ด Flex Message แทนการให้ IT
 * copy ลิงก์เอง — ตัวโทเคนดิบฝังอยู่ใน postback data ของปุ่ม (ไม่ใช่ URL) เว็บฮุคที่รับกลับมาเรียก
 * decideByToken() ตัวเดิมเป๊ะ ไม่มีระบบยืนยันตัวตนคู่ขนานใหม่เกิดขึ้นเลย
 *
 * ปุ่มที่ส่งไปแล้วแก้/ปิดไม่ได้ (ข้อจำกัดของ LINE ไม่ใช่ของเรา) — กดซ้ำจะโดน canDecideStep ปฏิเสธเงียบ ๆ
 * ที่ webhook (ตอบข้อความสั้น ๆ ว่า "ขั้นนี้ตัดสินใจไปแล้ว" ผ่าน replyLine แทน)
 *
 * ยังไม่ได้ผูก LINE (lineUserId ว่าง) หรือยังไม่ได้ตั้งค่า Channel Access Token → เงียบ ๆ ไม่ทำอะไร
 * (fallback เดิม: ปุ่ม "ออกลิงก์อนุมัติ" ในหน้าเว็บยังใช้ได้เสมอ ไม่ตัดทิ้ง — ตกลงกับผู้ใช้แล้ว)
 */

type LoadedRequest = AccessRequest & {
  systems: AccessRequestSystem[];
  department: { name: string } | null;
};

/**
 * หา lineUserId ของคนที่จะส่งการ์ดไปให้ — คืนชื่อจริงมาด้วยเสมอ (ไม่ใช่แค่ lineUserId เฉย ๆ) เพราะ
 * ตรงนี้คือจุดเดียวที่ระบบ "รู้แน่นอน" ว่าส่งให้ใคร (resolve จาก Employee/AppUser ที่ผูก LINE ไว้แล้ว
 * ไม่ใช่แค่เดา) — ต้องเอาชื่อนี้ไปฝังใน AccessApprovalToken.issuedToName ตอนสร้างโทเคน ไม่งั้นพอ HR
 * กดอนุมัติผ่านปุ่ม LINE ชื่อผู้อนุมัติ (decidedByName) จะว่างเปล่า ทั้งที่ระบบรู้อยู่แล้วว่าเป็นใคร
 * (เคยเป็นแบบนั้นมาก่อน — เจอจากคำถามผู้ใช้ 2569-08-24)
 */
async function resolveLineApprover(step: AccessRequestStep, req: AccessRequest): Promise<{ lineUserId: string; name: string } | null> {
  const target = await resolveStepApproverTarget(step, req);
  if (target.approverEmployeeId) {
    const emp = await prisma.employee.findUnique({ where: { id: target.approverEmployeeId }, select: { lineUserId: true, fullName: true } });
    return emp?.lineUserId ? { lineUserId: emp.lineUserId, name: emp.fullName } : null;
  }
  if (target.approverAppUserId) {
    const u = await prisma.appUser.findUnique({ where: { id: target.approverAppUserId }, select: { lineUserId: true, fullName: true, email: true } });
    return u?.lineUserId ? { lineUserId: u.lineUserId, name: u.fullName ?? u.email } : null;
  }
  return null;
}

function buildApprovalFlex(req: LoadedRequest, step: AccessRequestStep, approveToken: string, rejectToken: string | null): LineMessage {
  const fullName = `${req.titlePrefix ?? ""} ${req.firstName} ${req.lastName}`.trim();
  const systemsText = req.systems.length > 0 ? req.systems.map((s) => s.labelSnapshot).join(", ") : "-";
  const buttons: Record<string, unknown>[] = [
    {
      type: "button", style: "primary", color: "#0b7a55",
      action: { type: "postback", label: "✅ อนุมัติ", data: `approve:${approveToken}`, displayText: "อนุมัติ" },
    },
  ];
  if (rejectToken && step.mode === "approve_reject") {
    buttons.push({
      type: "button", style: "secondary",
      action: { type: "postback", label: "❌ ไม่อนุมัติ", data: `reject:${rejectToken}`, displayText: "ไม่อนุมัติ" },
    });
  }
  return {
    type: "flex",
    altText: `${accessRequestKindLabel(req.kind)} · ${req.requestNo} — รอคุณ${step.mode === "sign_only" ? "ลงนามรับทราบ" : "อนุมัติ"}`,
    contents: {
      type: "bubble",
      header: {
        type: "box", layout: "vertical", backgroundColor: "#0b7a55", paddingAll: "16px",
        contents: [{ type: "text", text: accessRequestKindLabel(req.kind), color: "#ffffff", weight: "bold", size: "sm" }],
      },
      body: {
        type: "box", layout: "vertical", spacing: "sm", paddingAll: "16px",
        contents: [
          { type: "text", text: req.requestNo, size: "xs", color: "#8a8a8a" },
          { type: "text", text: fullName, weight: "bold", size: "lg", wrap: true },
          { type: "text", text: req.department?.name ?? req.departmentName ?? "-", size: "sm", color: "#555555", wrap: true },
          { type: "separator", margin: "md" },
          { type: "text", text: "ระบบที่ขอ", size: "xs", color: "#8a8a8a", margin: "md" },
          { type: "text", text: systemsText, size: "sm", wrap: true },
          { type: "text", text: `ขั้น: ${step.label}`, size: "xs", color: "#8a8a8a", margin: "md" },
        ],
      },
      footer: { type: "box", layout: "vertical", spacing: "sm", paddingAll: "12px", contents: buttons },
    },
  };
}

/** เรียกหลังใบขยับสถานะทุกครั้ง (สร้างใบใหม่ / ตัดสินใจขั้นหนึ่งสำเร็จ) — ตรวจขั้นที่กำลัง active แล้ว
 *  ส่ง LINE ให้อัตโนมัติถ้าเข้าเงื่อนไขครบ ไม่ throw ไม่ว่าจะล้มเหลวจุดไหน (fire-and-forget โดยเจตนา —
 *  ห้ามทำให้การอนุมัติ/สร้างใบหลักพังเพราะ LINE ส่งไม่ออก) */
export async function autoSendLineForActiveStep(requestId: number): Promise<void> {
  try {
    const req = await prisma.accessRequest.findUnique({
      where: { id: requestId },
      include: { steps: { orderBy: { stepNo: "asc" } }, systems: true, department: { select: { name: true } } },
    });
    if (!req || req.status !== "pending") return;
    const active = req.steps.find((s) => s.decision === "pending");
    if (!active || !active.allowMagicLink) return;

    const approver = await resolveLineApprover(active, req);
    if (!approver) return;

    // ขั้นเดียวกันอาจเคยออกลิงก์/ส่ง LINE ไปแล้ว (เช่น IT กดออกลิงก์เองคู่กัน) — เพิกถอนของเก่าก่อนเสมอ
    // แบบเดียวกับ issueApprovalLink กันมีหลายโทเคนใช้ได้พร้อมกันสำหรับขั้นเดียว
    const raw = generateAccessApprovalToken();
    const expiresAt = new Date(Date.now() + ACCESS_TOKEN_TTL_DAYS * 86400000);
    await prisma.$transaction(async (tx) => {
      await tx.accessApprovalToken.updateMany({ where: { stepId: active.id, usedAt: null, revokedAt: null }, data: { revokedAt: new Date() } });
      await tx.accessApprovalToken.create({
        // issuedToName = ชื่อจริงที่ resolve มาจาก Employee/AppUser ที่ผูก LINE นี้ไว้ (ไม่ใช่พิมพ์เอง) —
        // ใช้เป็น decidedByName ตอนกดอนุมัติจริง (ดู decideByToken) กันชื่อผู้อนุมัติว่างเปล่าบนใบที่พิมพ์
        data: { requestId: req.id, stepId: active.id, tokenHash: hashAccessToken(raw), expiresAt, issuedByEmail: "line-bot", issuedToName: approver.name },
      });
    });

    const message = buildApprovalFlex(req, active, raw, active.mode === "approve_reject" ? raw : null);
    await pushLine(approver.lineUserId, [message]);
  } catch {
    // fire-and-forget — ผลของ push ดูได้จาก NotifyLog (channel "line") ไม่ต้องโยน error ขึ้นไปพัง flow หลัก
  }
}
