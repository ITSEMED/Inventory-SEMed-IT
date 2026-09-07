import type { ServiceKey, PublicServiceDef } from "./public-services";

/**
 * ข้อความ (ชื่อ/คำอธิบาย) ของการ์ดบนหน้า /service — แต่เดิม hardcode ไว้ใน public-services.ts ล้วนๆ
 * แก้ได้แค่ทางโค้ด ผู้ใช้ถามว่าแก้เองได้ไหม (2569-09-07) → เพิ่มชั้นนี้ให้แก้ได้จากหน้าเว็บโดยไม่ต้อง
 * deploy เก็บเป็น JSON เดียวใน AppSetting (แพทเทิร์นเดียวกับ design_work_types) ไม่มีตารางแยก เพราะ
 * เป็นแค่ข้อความ 2 ช่องต่อบริการ ไม่มีข้อมูลประกอบรายตัวอื่น
 *
 * ค่าเริ่มต้น (PUBLIC_SERVICES ใน public-services.ts) ยังเป็นแหล่งความจริงของ "ค่าตอนยังไม่มีใครแก้"
 * เสมอ — override ที่นี่แค่ทับเฉพาะช่องที่ผู้ดูแลพิมพ์ไว้จริง ช่องที่เว้นว่าง/ยังไม่เคยตั้ง = ใช้ค่าเริ่มต้น
 *
 * ไฟล์นี้ต้องไม่ import อะไรที่มีผลรันไทม์เลย (โดยเฉพาะ prisma) — ใช้ทั้งฝั่ง server (/service page,
 * settings page) และ client (service-hub-manager.tsx) ตัวอ่านจาก DB จริงอยู่ที่
 * public-service-overrides-server.ts แยกต่างหาก (เหตุผลเดียวกับ src/lib/design/work-types.ts)
 */
export const PUBLIC_SERVICE_HUB_OVERRIDES_KEY = "public_service_hub_overrides";

export const SERVICE_HUB_TITLE_MAX = 60;
export const SERVICE_HUB_DESC_MAX = 160;

export type ServiceHubOverride = { hubTitle?: string; hubDesc?: string };
export type ServiceHubOverrideMap = Partial<Record<ServiceKey, ServiceHubOverride>>;

/** ตัดช่องว่างหัวท้าย/ตัดให้ไม่เกินความยาว/ทิ้งช่องที่ว่างเปล่าหรือคีย์ที่ไม่มีค่าอะไรเหลือเลย */
export function normalizeServiceHubOverrides(input: Record<string, ServiceHubOverride | undefined>): ServiceHubOverrideMap {
  const out: ServiceHubOverrideMap = {};
  for (const [key, value] of Object.entries(input)) {
    if (!value) continue;
    const hubTitle = value.hubTitle?.trim().slice(0, SERVICE_HUB_TITLE_MAX) || undefined;
    const hubDesc = value.hubDesc?.trim().slice(0, SERVICE_HUB_DESC_MAX) || undefined;
    if (!hubTitle && !hubDesc) continue; // ทั้งสองช่องว่าง = ไม่มี override ให้ตัดคีย์ทิ้งไปเลย
    out[key as ServiceKey] = { ...(hubTitle && { hubTitle }), ...(hubDesc && { hubDesc }) };
  }
  return out;
}

/** แปลงค่าดิบจาก AppSetting เป็น override map ที่ใช้ได้จริง — parse ผิดพลาด/ไม่ใช่ object = ไม่มี override เลย */
export function parseServiceHubOverrides(raw: string | null | undefined): ServiceHubOverrideMap {
  if (!raw) return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {};
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
  return normalizeServiceHubOverrides(parsed as Record<string, ServiceHubOverride | undefined>);
}

/** รวม override เข้ากับค่าเริ่มต้นของบริการหนึ่งตัว — ช่องที่ไม่ได้ override ยังเป็นค่าเดิมจาก def เป๊ะ */
export function applyServiceHubOverride(def: PublicServiceDef, override: ServiceHubOverride | undefined): PublicServiceDef {
  if (!override || (!override.hubTitle && !override.hubDesc)) return def;
  return {
    ...def,
    hubTitle: override.hubTitle || def.hubTitle,
    hubDesc: override.hubDesc || def.hubDesc,
  };
}
