import { randomInt } from "node:crypto";

/**
 * ตรรกะบริสุทธิ์ของการเชื่อม Microsoft 365 — ไม่มี Prisma ไม่มี fetch ทดสอบได้ตรง ๆ
 * ตัวประสานกับของจริงอยู่ที่ m365-sync.ts (ดึง license) และ m365-provision.ts (สร้างบัญชี)
 */

/** key ใน AppSetting — เก็บ mapping SKU → แพ็กเกจของระบบเรา (ตั้งค่าที่ /settings/m365-sync) */
export const M365_SKU_MAPPING_KEY = "m365_sku_mapping";
/** key ใน AppSetting — เวลา sync ล่าสุดของทั้งระบบ (คนละอันกับ Employee.m365LastSyncAt รายคน) */
export const M365_LAST_SYNC_KEY = "m365_last_sync_at";
/** key ใน AppSetting — id พนักงานที่บัญชี M365 หายไปจาก Graph ทั้งที่เคย sync สำเร็จมาก่อน (isActive=true) */
export const M365_VANISHED_KEY = "m365_vanished_employee_ids";

export type M365PlanValue = "basic" | "standard" | "ignore";
export type SkuMapping = Record<string, M365PlanValue>;

/**
 * mapping ว่างเปล่า (หรือมีแต่ "ignore") = ยังไม่รู้วิธีตีความ license เลยสักตัว ไม่ใช่ "ไม่มีใครมี license"
 * ต้องแยกจาก "มี mapping จริงแต่ไม่ match อะไรเลย" เพราะ mapping ว่างคือ tenant ที่เพิ่งตั้งค่าเสร็จใหม่ ๆ
 * (ก่อนแอดมินมีโอกาสมาจับคู่ SKU เลยด้วยซ้ำ) เขียนทับ m365Plan ทุกคนตอนนี้ = ล้างข้อมูลที่พิมพ์มือไว้ทิ้งหมด
 */
export function isMappingConfigured(mapping: SkuMapping): boolean {
  return Object.values(mapping).some((plan) => plan === "basic" || plan === "standard");
}

const PLAN_VALUES: readonly string[] = ["basic", "standard", "ignore"];

/** ค่าที่อ่านมาจาก DB อาจเป็นอะไรก็ได้ — พังแล้วต้องคืน mapping เปล่า ไม่ใช่ throw ทำหน้าพัง */
export function parseSkuMapping(raw: string | null): SkuMapping {
  if (!raw) return {};
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { return {}; }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return {};
  const out: SkuMapping = {};
  for (const [sku, plan] of Object.entries(parsed as Record<string, unknown>)) {
    if (typeof plan === "string" && PLAN_VALUES.includes(plan)) out[sku] = plan as M365PlanValue;
  }
  return out;
}

export type GraphUserLike = {
  id: string;
  mail: string | null;
  userPrincipalName: string;
  displayName: string | null;
  accountEnabled: boolean;
  assignedLicenses: { skuId: string }[];
};

/**
 * license ที่ถืออยู่ → แพ็กเกจของระบบเรา
 * มีทั้ง basic และ standard พร้อมกัน → คืน standard เสมอ (แพงกว่า = ค่าใช้จ่ายจริงที่บริษัทจ่ายอยู่
 * ถ้ารายงานเป็น basic ตัวเลข seat/ค่าใช้จ่ายจะต่ำกว่าความจริง)
 */
export function resolvePlanFromLicenses(
  licenses: { skuId: string }[],
  mapping: SkuMapping,
): "basic" | "standard" | null {
  let hasBasic = false;
  for (const l of licenses) {
    const plan = mapping[l.skuId];
    if (plan === "standard") return "standard";
    if (plan === "basic") hasBasic = true;
  }
  return hasBasic ? "basic" : null;
}

/** อีเมลที่ใช้จับคู่ — normalize เป็นตัวพิมพ์เล็กเสมอ (Azure คืนมาปนใหญ่เล็กได้) */
export function graphUserEmail(u: GraphUserLike): string | null {
  const raw = u.mail?.trim() || u.userPrincipalName?.trim();
  return raw ? raw.toLowerCase() : null;
}

export type EmployeeLike = {
  id: number;
  email: string | null;
  isActive: boolean;
  m365Plan: string | null;
  m365PlanManualOverride: boolean;
  fullName: string;
  m365Mail: string | null;
};

/**
 * จับคู่พนักงานกับบัญชี M365 ด้วยอีเมล
 * - `updates` = คนที่ต้องเขียน m365Plan ทับ (ข้ามคนที่ manualOverride=true เสมอ)
 * - `unmatched` = บัญชี M365 ที่เปิดใช้งานอยู่และมี license ที่ map ไว้ แต่หาคนตรงกันในระบบเราไม่เจอ
 *   (บัญชีปิดอยู่ หรือไม่มี license ที่เรานับ ไม่ถือเป็นปัญหา ไม่ต้องรบกวน IT)
 */
export function matchEmployees(
  employees: EmployeeLike[],
  graphUsers: GraphUserLike[],
  mapping: SkuMapping,
): {
  updates: { employeeId: number; plan: "basic" | "standard" | null; mail: string }[];
  unmatched: { mail: string; plan: "basic" | "standard"; displayName: string | null }[];
} {
  const empByEmail = new Map<string, EmployeeLike>();
  for (const e of employees) {
    const key = e.email?.trim().toLowerCase();
    if (key) empByEmail.set(key, e);
  }

  const updates: { employeeId: number; plan: "basic" | "standard" | null; mail: string }[] = [];
  const unmatched: { mail: string; plan: "basic" | "standard"; displayName: string | null }[] = [];

  for (const u of graphUsers) {
    const mail = graphUserEmail(u);
    if (!mail) continue;
    const plan = resolvePlanFromLicenses(u.assignedLicenses, mapping);
    const found = empByEmail.get(mail);
    if (!found) {
      if (u.accountEnabled && plan) unmatched.push({ mail, plan, displayName: u.displayName?.trim() || null });
      continue;
    }
    if (found.m365PlanManualOverride) continue;
    updates.push({ employeeId: found.id, plan, mail });
  }
  return { updates, unmatched };
}

/** พ้นสภาพแล้วแต่ยังถือ license อยู่ = จ่ายค่า seat ให้คนที่ไม่ได้ทำงานแล้ว */
export function findOrphanLicenses(
  employees: EmployeeLike[],
): { employeeId: number; fullName: string; plan: string }[] {
  return employees
    .filter((e) => !e.isActive && (e.m365Plan === "basic" || e.m365Plan === "standard"))
    .map((e) => ({ employeeId: e.id, fullName: e.fullName, plan: e.m365Plan as string }));
}

/**
 * บัญชี M365 หายไปจาก Graph ทั้งที่เคย sync จับคู่ได้มาก่อน (m365Mail ไม่ว่าง) และยังตั้ง isActive=true
 * อยู่ — เคสทั่วไปคือ IT ไปลบบัญชีตรงที่ M365 admin center ก่อน แล้วลืม/ยังไม่ได้มาปิดใช้งานในระบบนี้
 * เกณฑ์: หายแค่ครั้งเดียวก็ flag ทันที ไม่มีบัฟเฟอร์รอ 2 ครั้งติด (ตัดสินใจแล้วว่ารับความเสี่ยง false-positive
 * ชั่วคราวจาก Graph API แผลบเดียว ดีกว่าปล่อยให้ isActive ผิดค้างไว้นานขึ้น — และ listGraphUsers() throw
 * ทันทีถ้าดึงไม่ครบทุกหน้า ไม่มีทางคืนรายชื่อครึ่งๆ กลางๆ มาให้ใช้ผิดพลาดได้)
 * ตั้งใจไม่กรอง m365PlanManualOverride ออก (ต่างจาก matchEmployees) — "บัญชีหายไปแล้วจริง" เป็นข้อเท็จจริง
 * ที่ verified จาก Graph แล้ว ไม่ใช่การเดาแบบ sync license ปกติ จึงเคลียร์ให้แม้ IT เคยพิมพ์ค่าเองไว้
 */
export function findVanishedAccounts(
  employees: EmployeeLike[],
  graphUsers: GraphUserLike[],
): { employeeId: number; fullName: string; m365Mail: string }[] {
  const graphEmails = new Set(
    graphUsers.map(graphUserEmail).filter((e): e is string => e !== null),
  );
  return employees
    .filter((e) => e.isActive && e.m365Mail && !graphEmails.has(e.m365Mail.trim().toLowerCase()))
    .map((e) => ({ employeeId: e.id, fullName: e.fullName, m365Mail: e.m365Mail as string }));
}

/** ชื่อผู้ใช้ที่จะลองครั้งถัดไปเมื่อชนกับคนที่มีอยู่แล้ว — ต่อเลขก่อน @ ไม่ใช่ท้ายสุด */
export function nextUsernameCandidate(base: string, attempt: number): string {
  if (attempt === 0) return base;
  const at = base.indexOf("@");
  if (at === -1) return `${base}${attempt}`;
  return `${base.slice(0, at)}${attempt}${base.slice(at)}`;
}

const LOWER = "abcdefghijkmnpqrstuvwxyz";   // ตัด l/o ออก กันสับสนกับ 1/0 ตอนคนอ่านไปพิมพ์เอง
const UPPER = "ABCDEFGHJKLMNPQRSTUVWXYZ";   // ตัด I/O ออกด้วยเหตุผลเดียวกัน
const DIGIT = "23456789";                   // ตัด 0/1 ออก
const SYMBOL = "!@#$%^&*_-+=?";
const ALL = LOWER + UPPER + DIGIT + SYMBOL;

/**
 * รหัสผ่านชั่วคราวสำหรับบัญชี M365 ที่เพิ่งสร้าง — ใช้ครั้งเดียวแล้วถูกบังคับเปลี่ยนตอนล็อกอินแรก
 * ต้องผ่านนโยบายรหัสผ่านของ Azure AD (ยาวพอ + ผสมหลายประเภทอักขระ) จึงการันตีอย่างละ 1 ตัวก่อน
 * แล้วค่อยเติมให้ครบความยาว — ใช้ randomInt ของ node:crypto ไม่ใช่ Math.random (ไม่ใช่ CSPRNG)
 */
export function generateTempPassword(): string {
  const chars = [
    LOWER[randomInt(LOWER.length)],
    UPPER[randomInt(UPPER.length)],
    DIGIT[randomInt(DIGIT.length)],
    SYMBOL[randomInt(SYMBOL.length)],
  ];
  while (chars.length < 18) chars.push(ALL[randomInt(ALL.length)]);
  // สลับตำแหน่งแบบ Fisher-Yates ไม่งั้น 4 ตัวแรกจะเดาประเภทได้เสมอ
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}
