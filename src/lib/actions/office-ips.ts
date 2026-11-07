"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "./_session";
import { logAudit } from "./audit";
import { OFFICE_IPS_KEY, parseOfficeIps, type OfficeIp } from "@/lib/client-info.pure";
import { limiterIp } from "@/lib/client-ip";

const IPV4 = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/;
const IPV6 = /^[0-9a-f:]+(\/64)?$/i;
const MAX = 20;

/**
 * IP สาธารณะของบริษัท/สาขา — หน้า /logs ใช้บอกว่าแถวหน้าสาธารณะ/ล็อกอินไม่สำเร็จมาจาก "เครือข่ายบริษัท" หรือไม่
 * IPv6 เก็บเป็น /64 แบบเดียวกับที่แถว log เก็บ (limiterIp) ไม่งั้นเทียบกันไม่ตรง
 */
export async function saveOfficeIps(list: OfficeIp[]): Promise<{ ok: true; ips: OfficeIp[] } | { ok: false; error: string }> {
  let email: string | null;
  try { ({ email } = await requireAdmin()); } catch { return { ok: false, error: "เฉพาะผู้ดูแลระบบเท่านั้น" }; }
  if (!Array.isArray(list) || list.length > MAX) return { ok: false, error: `ใส่ได้ไม่เกิน ${MAX} รายการ` };
  const seen = new Set<string>();
  const clean: OfficeIp[] = [];
  for (const row of list) {
    const raw = String(row?.ip ?? "").trim();
    if (!raw) continue;
    if (!IPV4.test(raw) && !(raw.includes(":") && IPV6.test(raw))) return { ok: false, error: `“${raw.slice(0, 45)}” ไม่ใช่ IP ที่ถูกต้อง` };
    const ip = limiterIp(raw.replace(/\/64$/, ""));
    if (seen.has(ip)) continue;
    seen.add(ip);
    clean.push({ ip, label: String(row?.label ?? "").trim().slice(0, 60) });
  }
  const before = parseOfficeIps((await prisma.appSetting.findUnique({ where: { key: OFFICE_IPS_KEY } }))?.value);
  const value = clean.length ? JSON.stringify(clean) : null;
  await prisma.appSetting.upsert({ where: { key: OFFICE_IPS_KEY }, update: { value }, create: { key: OFFICE_IPS_KEY, value } });
  await logAudit({
    entity: "app_setting", entityRef: OFFICE_IPS_KEY, action: "update", byEmail: email,
    summary: `IP ของบริษัท: ${before.length} → ${clean.length} รายการ${clean.length ? ` (${clean.map((c) => c.label || c.ip).join(", ").slice(0, 200)})` : ""}`,
  });
  revalidatePath("/logs");
  return { ok: true, ips: clean };
}
