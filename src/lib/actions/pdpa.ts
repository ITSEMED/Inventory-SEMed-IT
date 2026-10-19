"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import { logAudit } from "./audit";
import { postDiscord } from "@/lib/notify";
import { parseDateInput, thTodayDate, todayISOInThailand } from "@/lib/utils";
import {
  PDPA_DATA_CATEGORIES, PDPA_LEGAL_BASES, PDPA_REQUEST_TYPES, PDPA_RISK_LEVELS, PDPA_SENSITIVE_BASES, PDPA_BREACH_HOURS,
  isSensitiveCategory, nextPdpaSeq, pdpaDocNo, requestDueDate,
} from "@/lib/pdpa";

/**
 * ทะเบียน PDPA (หน้า /pdpa) — ทุก action ตรวจสิทธิ์ pdpa:* และบันทึก audit (entity "pdpa")
 * ลบ = ลบจริง (บันทึกทางกฎหมาย ไม่ควรลบบ่อย · audit เก็บร่องรอยว่าใครลบอะไร)
 */
type Result = { ok: boolean; error?: string; fieldErrors?: Record<string, string>; id?: number };

const keysOf = (list: readonly { key: string }[]) => new Set(list.map((x) => x.key));
const CATS = keysOf(PDPA_DATA_CATEGORIES);
const BASES = keysOf(PDPA_LEGAL_BASES);
const SBASES = keysOf(PDPA_SENSITIVE_BASES);
const RTYPES = keysOf(PDPA_REQUEST_TYPES);
const RISKS = keysOf(PDPA_RISK_LEVELS);
const t = (v: string | null | undefined) => (v ?? "").trim();
const opt = (v: string | null | undefined) => t(v) || null;
const beYear = () => Number(todayISOInThailand().slice(0, 4)) + 543;

function done() {
  revalidatePath("/pdpa");
}

// ── กิจกรรมการประมวลผล (RoPA) ──────────────────────────────────────────────
export async function savePdpaActivity(input: {
  id?: number | null; name: string; departmentId: number | null; dataSubjects: string; purpose: string;
  dataCategories: string[]; legalBasis: string; sensitiveBasis: string | null; recipients: string | null;
  crossBorder: string | null; retention: string; securityMeasures: string | null;
}): Promise<Result> {
  try {
    const op = await requireCap(input.id ? "pdpa:update" : "pdpa:create");
    const cats = input.dataCategories.filter((c) => CATS.has(c));
    const fe: Record<string, string> = {};
    if (!t(input.name)) fe.name = "ระบุชื่อกิจกรรม";
    if (!t(input.dataSubjects)) fe.dataSubjects = "ระบุว่าเป็นข้อมูลของใคร";
    if (!t(input.purpose)) fe.purpose = "ระบุวัตถุประสงค์";
    if (!BASES.has(input.legalBasis)) fe.legalBasis = "เลือกฐานทางกฎหมาย";
    if (!t(input.retention)) fe.retention = "ระบุระยะเวลาเก็บ";
    const hasSensitive = cats.some(isSensitiveCategory);
    if (hasSensitive && !SBASES.has(input.sensitiveBasis ?? "")) fe.sensitiveBasis = "มีข้อมูลอ่อนไหว (ม.26) ต้องเลือกข้อยกเว้น";
    if (Object.keys(fe).length) return { ok: false, error: "กรอกข้อมูลให้ครบ", fieldErrors: fe };
    const data = {
      name: t(input.name).slice(0, 200), departmentId: input.departmentId || null, dataSubjects: t(input.dataSubjects).slice(0, 300),
      purpose: t(input.purpose), dataCategories: cats, legalBasis: input.legalBasis, sensitiveBasis: hasSensitive ? input.sensitiveBasis : null,
      recipients: opt(input.recipients), crossBorder: opt(input.crossBorder), retention: t(input.retention).slice(0, 300),
      securityMeasures: opt(input.securityMeasures),
    };
    const row = input.id
      ? await prisma.pdpaActivity.update({ where: { id: input.id }, data, select: { id: true } })
      : await prisma.pdpaActivity.create({ data: { ...data, reviewedAt: thTodayDate(), reviewedByEmail: op.email }, select: { id: true } });
    await logAudit({ entity: "pdpa", entityId: row.id, entityRef: data.name, action: input.id ? "update" : "create", byEmail: op.email, summary: `${input.id ? "แก้ไข" : "เพิ่ม"}กิจกรรมการประมวลผล: ${data.name}` });
    done();
    return { ok: true, id: row.id };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function reviewPdpaActivity(id: number): Promise<Result> {
  try {
    const op = await requireCap("pdpa:update");
    const a = await prisma.pdpaActivity.update({ where: { id }, data: { reviewedAt: thTodayDate(), reviewedByEmail: op.email }, select: { name: true } });
    await logAudit({ entity: "pdpa", entityId: id, entityRef: a.name, action: "update", byEmail: op.email, summary: `ยืนยันทบทวนกิจกรรม: ${a.name}` });
    done();
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function deletePdpaActivity(id: number): Promise<Result> {
  try {
    const op = await requireCap("pdpa:delete");
    const a = await prisma.pdpaActivity.delete({ where: { id }, select: { name: true } });
    await logAudit({ entity: "pdpa", entityId: id, entityRef: a.name, action: "delete", byEmail: op.email, summary: `ลบกิจกรรมการประมวลผล: ${a.name}` });
    done();
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

// ── คำขอของเจ้าของข้อมูล ────────────────────────────────────────────────────
export async function createPdpaRequest(input: {
  requestType: string; subjectName: string; subjectType: string; contact: string | null;
  departmentId: number | null; detail: string; receivedAt: string;
}): Promise<Result> {
  try {
    const op = await requireCap("pdpa:create");
    const fe: Record<string, string> = {};
    if (!RTYPES.has(input.requestType)) fe.requestType = "เลือกประเภทคำขอ";
    if (!t(input.subjectName)) fe.subjectName = "ระบุชื่อผู้ขอ";
    if (!t(input.subjectType)) fe.subjectType = "เลือกว่าผู้ขอเป็นใคร";
    if (!t(input.detail)) fe.detail = "ระบุรายละเอียดคำขอ";
    const received = parseDateInput(input.receivedAt);
    if (!received) fe.receivedAt = "ระบุวันที่ได้รับคำขอ";
    if (Object.keys(fe).length) return { ok: false, error: "กรอกข้อมูลให้ครบ", fieldErrors: fe };
    const year = beYear();
    const existing = (await prisma.pdpaRequest.findMany({ where: { requestNo: { startsWith: `DSR-${year}-` } }, select: { requestNo: true } })).map((r) => r.requestNo);
    const requestNo = pdpaDocNo("DSR", year, nextPdpaSeq(existing, "DSR", year));
    const row = await prisma.pdpaRequest.create({
      data: {
        requestNo, requestType: input.requestType, subjectName: t(input.subjectName).slice(0, 200), subjectType: t(input.subjectType).slice(0, 60),
        contact: opt(input.contact)?.slice(0, 200) ?? null, departmentId: input.departmentId || null, detail: t(input.detail),
        receivedAt: received!, dueDate: parseDateInput(requestDueDate(input.receivedAt))!, handledByEmail: op.email,
      },
      select: { id: true },
    });
    await logAudit({ entity: "pdpa", entityId: row.id, entityRef: requestNo, action: "create", byEmail: op.email, summary: `บันทึกคำขอเจ้าของข้อมูล ${requestNo}` });
    done();
    return { ok: true, id: row.id };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** ปิดคำขอ — ดำเนินการแล้ว (done) หรือปฏิเสธ (rejected) ต้องบันทึกสิ่งที่ตอบ/เหตุผลเสมอ */
export async function closePdpaRequest(input: { id: number; status: "done" | "rejected"; response: string }): Promise<Result> {
  try {
    const op = await requireCap("pdpa:update");
    if (!t(input.response)) return { ok: false, error: "ระบุสิ่งที่ตอบผู้ขอ", fieldErrors: { response: input.status === "rejected" ? "ระบุเหตุผลที่ปฏิเสธ (ต้องแจ้งผู้ขอ)" : "ระบุสิ่งที่ดำเนินการ" } };
    const r = await prisma.pdpaRequest.update({
      where: { id: input.id },
      data: { status: input.status, response: t(input.response), closedAt: new Date(), handledByEmail: op.email },
      select: { requestNo: true },
    });
    await logAudit({ entity: "pdpa", entityId: input.id, entityRef: r.requestNo, action: "update", byEmail: op.email, summary: `ปิดคำขอ ${r.requestNo} (${input.status === "done" ? "ดำเนินการแล้ว" : "ปฏิเสธ"})` });
    done();
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function deletePdpaRequest(id: number): Promise<Result> {
  try {
    const op = await requireCap("pdpa:delete");
    const r = await prisma.pdpaRequest.delete({ where: { id }, select: { requestNo: true } });
    await logAudit({ entity: "pdpa", entityId: id, entityRef: r.requestNo, action: "delete", byEmail: op.email, summary: `ลบคำขอเจ้าของข้อมูล ${r.requestNo}` });
    done();
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

// ── เหตุละเมิด ───────────────────────────────────────────────────────────────
export async function createPdpaBreach(input: {
  title: string; description: string; departmentId: number | null; discoveredAt: string;
  affectedCount: number | null; dataCategories: string[];
}): Promise<Result> {
  try {
    const op = await requireCap("pdpa:create");
    const fe: Record<string, string> = {};
    if (!t(input.title)) fe.title = "ระบุหัวข้อเหตุ";
    if (!t(input.description)) fe.description = "เล่าว่าเกิดอะไรขึ้น";
    const discovered = new Date(input.discoveredAt);
    if (!input.discoveredAt || Number.isNaN(discovered.getTime())) fe.discoveredAt = "ระบุวันเวลาที่ทราบเหตุ";
    else if (discovered.getTime() > Date.now() + 5 * 60_000) fe.discoveredAt = "เวลาที่ทราบเหตุอยู่ในอนาคต";
    if (Object.keys(fe).length) return { ok: false, error: "กรอกข้อมูลให้ครบ", fieldErrors: fe };
    const year = beYear();
    const existing = (await prisma.pdpaBreach.findMany({ where: { breachNo: { startsWith: `BR-${year}-` } }, select: { breachNo: true } })).map((r) => r.breachNo);
    const breachNo = pdpaDocNo("BR", year, nextPdpaSeq(existing, "BR", year));
    const row = await prisma.pdpaBreach.create({
      data: {
        breachNo, title: t(input.title).slice(0, 200), description: t(input.description), departmentId: input.departmentId || null,
        discoveredAt: discovered, affectedCount: input.affectedCount ?? null, dataCategories: input.dataCategories.filter((c) => CATS.has(c)),
        reportedByEmail: op.email,
      },
      select: { id: true },
    });
    await logAudit({ entity: "pdpa", entityId: row.id, entityRef: breachNo, action: "create", byEmail: op.email, summary: `บันทึกเหตุละเมิด ${breachNo}: ${t(input.title)}` });
    // แจ้งทันที — นาฬิกา 72 ชม. เดินแล้ว (after: Vercel ไม่ตัดงานทิ้งหลังส่ง response)
    const deadline = new Date(discovered.getTime() + PDPA_BREACH_HOURS * 3_600_000);
    after(() => postDiscord({
      content: `🚨 เหตุละเมิดข้อมูลส่วนบุคคล ${breachNo}\n${t(input.title)}\nต้องแจ้ง สคส. ภายใน ${deadline.toLocaleString("th-TH", { timeZone: "Asia/Bangkok", dateStyle: "medium", timeStyle: "short" })} (72 ชม. นับจากทราบเหตุ) — ดูที่หน้า /pdpa`,
    }, "pdpa").then(() => undefined));
    done();
    return { ok: true, id: row.id };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** อัปเดตขั้นของเหตุละเมิด — ส่งเฉพาะช่องที่เปลี่ยน · เวลา (ISO) ว่าง = ยกเลิกขั้นนั้น */
export async function updatePdpaBreach(input: {
  id: number; containment?: string | null; contained?: boolean; riskLevel?: string | null;
  officeNotified?: boolean; officeNotRequiredReason?: string | null; subjectsNotified?: boolean; closed?: boolean;
}): Promise<Result> {
  try {
    const op = await requireCap("pdpa:update");
    const cur = await prisma.pdpaBreach.findUniqueOrThrow({ where: { id: input.id } });
    const data: Record<string, unknown> = {};
    const stamp = (on: boolean | undefined, prev: Date | null) => (on === undefined ? undefined : on ? prev ?? new Date() : null);
    if (input.containment !== undefined) data.containment = opt(input.containment);
    const c = stamp(input.contained, cur.containedAt); if (c !== undefined) data.containedAt = c;
    if (input.riskLevel !== undefined) {
      if (input.riskLevel && !RISKS.has(input.riskLevel)) return { ok: false, error: "ระดับความเสี่ยงไม่ถูกต้อง" };
      data.riskLevel = input.riskLevel || null;
    }
    const o = stamp(input.officeNotified, cur.officeNotifiedAt); if (o !== undefined) data.officeNotifiedAt = o;
    if (input.officeNotRequiredReason !== undefined) data.officeNotRequiredReason = opt(input.officeNotRequiredReason);
    const s = stamp(input.subjectsNotified, cur.subjectsNotifiedAt); if (s !== undefined) data.subjectsNotifiedAt = s;
    if (input.closed !== undefined) {
      const officeDone = !!(data.officeNotifiedAt ?? cur.officeNotifiedAt) || !!(data.officeNotRequiredReason ?? cur.officeNotRequiredReason);
      if (input.closed && !officeDone) return { ok: false, error: "ปิดเหตุไม่ได้ — ยังไม่ได้แจ้ง สคส. หรือบันทึกเหตุผลว่าไม่ต้องแจ้ง" };
      data.closedAt = input.closed ? cur.closedAt ?? new Date() : null;
    }
    await prisma.pdpaBreach.update({ where: { id: input.id }, data });
    await logAudit({ entity: "pdpa", entityId: input.id, entityRef: cur.breachNo, action: "update", byEmail: op.email, summary: `อัปเดตเหตุละเมิด ${cur.breachNo}: ${Object.keys(data).join(", ")}` });
    done();
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function deletePdpaBreach(id: number): Promise<Result> {
  try {
    const op = await requireCap("pdpa:delete");
    const b = await prisma.pdpaBreach.delete({ where: { id }, select: { breachNo: true } });
    await logAudit({ entity: "pdpa", entityId: id, entityRef: b.breachNo, action: "delete", byEmail: op.email, summary: `ลบบันทึกเหตุละเมิด ${b.breachNo}` });
    done();
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}
