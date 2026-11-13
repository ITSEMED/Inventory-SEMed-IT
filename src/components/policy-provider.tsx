"use client";

import * as React from "react";
import { DEFAULT_POLICY, type PolicySettings } from "@/lib/policy/policy.pure";

/**
 * ส่งค่า "เกณฑ์และนโยบาย" จาก layout หลักลงมาให้คอมโพเนนต์ฝั่ง client
 * (หน้าต่าง/ตาราง/การ์ดที่ตัดสินว่า "ใกล้หมด" ฝั่งเบราว์เซอร์ ต้องใช้เกณฑ์เดียวกับศูนย์แจ้งเตือนฝั่ง server)
 */
const PolicyContext = React.createContext<PolicySettings | null>(null);

export function PolicyProvider({ value, children }: { value: PolicySettings; children: React.ReactNode }) {
  return <PolicyContext value={value}>{children}</PolicyContext>;
}

/** ไม่มี Provider (หน้าสาธารณะ/หน้าพิมพ์นอก (main)) → ค่าเริ่มต้น ซึ่งคือค่าที่ระบบใช้ก่อนมีหน้าตั้งค่านี้ */
export function usePolicy(): PolicySettings {
  return React.use(PolicyContext) ?? DEFAULT_POLICY;
}
