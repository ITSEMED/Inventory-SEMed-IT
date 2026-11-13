"use server";

import { updateTag } from "next/cache";
import { requireAdmin } from "@/lib/actions/_session";
import { writeAppSettings } from "@/lib/app-settings-write";
import { getAppSettings } from "@/lib/app-settings-read";
import { logAudit } from "@/lib/actions/audit";
import { PAGE_CACHE_TAGS } from "@/lib/page-cache-tags";
import {
  ALERT_WINDOW_KINDS, parsePolicy, policyToStored, POLICY_KEY,
  type AlertWindowKind, type PolicySettings,
} from "@/lib/policy/policy.pure";

/** ส่วนที่หน้า /settings/policies แก้ได้ตอนนี้ (ชื่อบนเอกสารยังไม่เปิด — ดู docs/handoff-policies.md) */
export type PolicyInput = Pick<PolicySettings, "alertWindows" | "escalationDays" | "redTierDays" | "upsBatteryMonths">;

const KIND_LABEL: Record<AlertWindowKind, string> = {
  warranty: "ประกันตัวเครื่อง", component: "ประกันชิ้นส่วน", ups: "แบต UPS", license: "ลิขสิทธิ์", contract: "สัญญา/MA",
  isp: "สัญญา ISP", sim: "SIM", domain: "โดเมน/SSL", cert: "SSL ต่ออายุเอง",
};

/**
 * บันทึกเกณฑ์และนโยบาย — ค่าที่ส่งมาถูกปัดเข้าช่วงด้วย parsePolicy (ตัวเดียวกับตอนอ่าน)
 * ช่องที่หน้านี้ยังไม่ได้เปิดให้แก้ (org) คงค่าที่เก็บไว้เดิม · เก็บเฉพาะช่องที่ต่างจากค่าเริ่มต้น
 */
export async function savePolicySettings(input: PolicyInput): Promise<{ ok: boolean; error?: string }> {
  try {
    const op = await requireAdmin();
    const current = parsePolicy((await getAppSettings([POLICY_KEY]))[POLICY_KEY]);
    const next = parsePolicy(JSON.stringify({
      ...policyToStored(current),
      alertWindows: input.alertWindows,
      escalationDays: input.escalationDays,
      redTierDays: input.redTierDays,
      upsBatteryMonths: input.upsBatteryMonths,
      org: current.org,
    }));
    const changes: string[] = [];
    for (const k of ALERT_WINDOW_KINDS) if (next.alertWindows[k] !== current.alertWindows[k]) changes.push(`เตือน${KIND_LABEL[k]} ${current.alertWindows[k]}→${next.alertWindows[k]} วัน`);
    if (next.escalationDays.join(",") !== current.escalationDays.join(",")) changes.push(`วันส่งสรุป ${current.escalationDays.join("/")}→${next.escalationDays.join("/")}`);
    if (next.redTierDays !== current.redTierDays) changes.push(`เลขแดง ${current.redTierDays}→${next.redTierDays} วัน`);
    if (next.upsBatteryMonths !== current.upsBatteryMonths) changes.push(`รอบแบต UPS ${current.upsBatteryMonths}→${next.upsBatteryMonths} เดือน`);
    if (!changes.length) return { ok: true };

    await writeAppSettings({ [POLICY_KEY]: JSON.stringify(policyToStored(next)) });
    await logAudit({ entity: "app_setting", entityRef: POLICY_KEY, action: "update", byEmail: op.email, summary: `ตั้งเกณฑ์และนโยบาย: ${changes.join(", ")}` });

    // ค่าตั้งเอง + ทุกอย่างที่คำนวณจากเกณฑ์ (ศูนย์แจ้งเตือน, ตัวนับกระดิ่ง, หน้าที่แคชรายการใกล้หมด)
    updateTag(PAGE_CACHE_TAGS.policy);
    updateTag("dashboard-alerts");
    updateTag("dashboard-counts");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
