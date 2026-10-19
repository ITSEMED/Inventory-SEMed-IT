import "server-only";

import { prisma } from "@/lib/prisma";

/**
 * ข้อมูลทั้งหน้า /pdpa — วันที่แปลงเป็นสตริงก่อนส่ง client (ไม่ผ่าน unstable_cache — ข้อมูลอ่อนไหว อ่านสดทุกครั้ง)
 * ผู้เรียก (page.tsx) ตรวจสิทธิ์ pdpa:view เองก่อน
 */
export type PdpaActivityRow = {
  id: number; name: string; departmentId: number | null; departmentName: string | null; dataSubjects: string; purpose: string;
  dataCategories: string[]; legalBasis: string; sensitiveBasis: string | null; recipients: string | null; crossBorder: string | null;
  retention: string; securityMeasures: string | null; reviewedAt: string | null; reviewedByEmail: string | null;
};
export type PdpaRequestRow = {
  id: number; requestNo: string; requestType: string; subjectName: string; subjectType: string; contact: string | null;
  departmentId: number | null; departmentName: string | null; detail: string; receivedAt: string; dueDate: string;
  status: string; response: string | null; closedAt: string | null; handledByEmail: string | null;
};
export type PdpaBreachRow = {
  id: number; breachNo: string; title: string; description: string; departmentId: number | null; departmentName: string | null;
  discoveredAt: string; affectedCount: number | null; dataCategories: string[]; riskLevel: string | null;
  containedAt: string | null; containment: string | null; officeNotifiedAt: string | null; officeNotRequiredReason: string | null;
  subjectsNotifiedAt: string | null; closedAt: string | null; reportedByEmail: string | null;
};
export type PdpaRevealRow = { id: number; entity: string; summary: string; byEmail: string | null; createdAt: string };
export type PdpaPageData = {
  activities: PdpaActivityRow[];
  requests: PdpaRequestRow[];
  breaches: PdpaBreachRow[];
  departments: { id: number; name: string }[];
  reveals: PdpaRevealRow[];
};

const ymd = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
const iso = (d: Date | null) => (d ? d.toISOString() : null);

export async function loadPdpaPage(): Promise<PdpaPageData> {
  const [activities, requests, breaches, departments, reveals] = await Promise.all([
    prisma.pdpaActivity.findMany({ include: { department: { select: { name: true } } }, orderBy: [{ departmentId: "asc" }, { name: "asc" }] }),
    prisma.pdpaRequest.findMany({ include: { department: { select: { name: true } } }, orderBy: { receivedAt: "desc" }, take: 500 }),
    prisma.pdpaBreach.findMany({ include: { department: { select: { name: true } } }, orderBy: { discoveredAt: "desc" }, take: 200 }),
    prisma.department.findMany({ where: { deletedAt: null }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    // การเปิดดูข้อมูลลับ (เลขบัตร รหัสผ่านเครื่อง license key) ทุกจุดบันทึก audit ด้วย action "view" อยู่แล้ว
    prisma.auditLog.findMany({ where: { action: "view" }, orderBy: { id: "desc" }, take: 100, select: { id: true, entity: true, summary: true, byEmail: true, createdAt: true } }),
  ]);
  return {
    activities: activities.map((a) => ({
      id: a.id, name: a.name, departmentId: a.departmentId, departmentName: a.department?.name ?? null, dataSubjects: a.dataSubjects,
      purpose: a.purpose, dataCategories: a.dataCategories, legalBasis: a.legalBasis, sensitiveBasis: a.sensitiveBasis,
      recipients: a.recipients, crossBorder: a.crossBorder, retention: a.retention, securityMeasures: a.securityMeasures,
      reviewedAt: ymd(a.reviewedAt), reviewedByEmail: a.reviewedByEmail,
    })),
    requests: requests.map((r) => ({
      id: r.id, requestNo: r.requestNo, requestType: r.requestType, subjectName: r.subjectName, subjectType: r.subjectType,
      contact: r.contact, departmentId: r.departmentId, departmentName: r.department?.name ?? null, detail: r.detail,
      receivedAt: ymd(r.receivedAt)!, dueDate: ymd(r.dueDate)!, status: r.status, response: r.response,
      closedAt: iso(r.closedAt), handledByEmail: r.handledByEmail,
    })),
    breaches: breaches.map((b) => ({
      id: b.id, breachNo: b.breachNo, title: b.title, description: b.description, departmentId: b.departmentId,
      departmentName: b.department?.name ?? null, discoveredAt: b.discoveredAt.toISOString(), affectedCount: b.affectedCount,
      dataCategories: b.dataCategories, riskLevel: b.riskLevel, containedAt: iso(b.containedAt), containment: b.containment,
      officeNotifiedAt: iso(b.officeNotifiedAt), officeNotRequiredReason: b.officeNotRequiredReason,
      subjectsNotifiedAt: iso(b.subjectsNotifiedAt), closedAt: iso(b.closedAt), reportedByEmail: b.reportedByEmail,
    })),
    departments,
    reveals: reveals.map((v) => ({ id: v.id, entity: v.entity, summary: v.summary ?? "", byEmail: v.byEmail, createdAt: v.createdAt.toISOString() })),
  };
}
