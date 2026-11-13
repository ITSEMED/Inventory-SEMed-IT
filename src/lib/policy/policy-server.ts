import "server-only";
import { unstable_cache } from "next/cache";
import { getAppSettings } from "@/lib/app-settings-read";
import { PAGE_CACHE_TAGS } from "@/lib/page-cache-tags";
import { parsePolicy, POLICY_KEY, type PolicySettings } from "./policy.pure";

/**
 * ค่า "เกณฑ์และนโยบาย" ที่ใช้อยู่ — อ่านทุกหน้า (layout หลักส่งลง PolicyProvider) จึงแคชข้ามคำขอ
 * ผลเป็น JSON ล้วน (ตัวเลข/ข้อความ/อาร์เรย์) ผ่าน unstable_cache ได้ · บันทึกแล้ว savePolicySettings ล้างแท็ก
 */
export const getPolicy: () => Promise<PolicySettings> = unstable_cache(
  async () => parsePolicy((await getAppSettings([POLICY_KEY]))[POLICY_KEY]),
  ["policy-settings"],
  { revalidate: 3600, tags: [PAGE_CACHE_TAGS.policy] },
);
