import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

/**
 * ผู้รับเรื่องเริ่มต้นของงานกราฟิก — เทียบเท่า `RequestStream.defaultAssigneeEmail` ของ HIS/CRM
 *
 * งานกราฟิกไม่ได้อยู่ในตาราง `RequestStream` (มีตารางของตัวเอง `DesignRequest` — workflow คนละแบบ)
 * จึงเก็บค่านี้ใน `AppSetting` คีย์เดียว ตั้งที่ `/settings/design-work-types`
 * ค่าที่เก็บคือ **`AppUser.email`** (ไม่ใช่ `Employee.email` — สะกดต่างกันได้) และเลือกจากรายชื่อเท่านั้น
 * ไม่ให้พิมพ์เอง: อีเมลที่ไม่มีบัญชีจริงทำให้งานดูเหมือน "มีคนรับแล้ว" ทั้งที่ไม่มีใครเห็น
 */
export const DESIGN_DEFAULT_ASSIGNEE_KEY = "design_default_assignee_email";

/** คนที่ตั้งเป็นผู้รับเรื่องได้ = บัญชีที่ยังใช้งานและทำงานกราฟิกได้จริง (สิทธิ์ design:update หรือผู้ดูแลระบบ) */
const CAN_TAKE_DESIGN = {
  isActive: true,
  roleAssignments: { some: { role: { OR: [{ isSystemAdmin: true }, { capabilities: { some: { capability: "design:update" } } }] } } },
} satisfies Prisma.AppUserWhereInput;

export async function listDesignAssigneeCandidates(): Promise<{ email: string; fullName: string }[]> {
  const rows = await prisma.appUser.findMany({ where: CAN_TAKE_DESIGN, orderBy: { fullName: "asc" }, select: { email: true, fullName: true } });
  return rows.map((r) => ({ email: r.email, fullName: r.fullName ?? r.email }));
}

/** อีเมลของบัญชีที่ตั้งเป็นผู้รับเรื่องได้ (สะกดตามบัญชีจริง) — null = ไม่มีบัญชีนี้ ปิดใช้งานแล้ว หรือไม่มีสิทธิ์งานกราฟิก */
export async function findDesignAssignee(email: string): Promise<string | null> {
  const row = await prisma.appUser.findFirst({
    where: { ...CAN_TAKE_DESIGN, email: { equals: email.trim(), mode: "insensitive" } },
    select: { email: true },
  });
  return row?.email ?? null;
}

/** ค่าที่ตั้งไว้ตามที่บันทึก (ยังไม่ตรวจว่าบัญชียังใช้ได้) — ใช้แสดงในหน้าตั้งค่า */
export async function getDesignDefaultAssigneeSetting(): Promise<string | null> {
  const row = await prisma.appSetting.findUnique({ where: { key: DESIGN_DEFAULT_ASSIGNEE_KEY } });
  return row?.value?.trim() || null;
}

/** ผู้รับเรื่องเริ่มต้นที่ใช้ได้จริง ณ ตอนนี้ — ตรวจบัญชีซ้ำทุกครั้ง (คนที่ตั้งไว้อาจถูกปิดบัญชีหรือถอดสิทธิ์ทีหลัง) */
export async function resolveDesignDefaultAssignee(): Promise<string | null> {
  const saved = await getDesignDefaultAssigneeSetting();
  return saved ? findDesignAssignee(saved) : null;
}
