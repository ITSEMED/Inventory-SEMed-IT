import type { AgentChangeKind, AgentChangeSeverity, AgentFlagKind } from "@prisma/client";

export const CHANGE_KIND_LABEL: Record<AgentChangeKind, string> = {
  os_patch: "แพตช์ Windows",
  os_release: "อัปเดตเวอร์ชัน Windows",
  license_windows: "License Windows",
  license_office: "License Office",
  edr: "EDR",
  software_installed: "ลงซอฟต์แวร์",
  software_removed: "ถอนซอฟต์แวร์",
  hardware_disk: "ฮาร์ดแวร์ (ดิสก์)",
  hardware_ram: "ฮาร์ดแวร์ (RAM)",
  hardware_gpu: "ฮาร์ดแวร์ (การ์ดจอ)",
  hardware_cpu: "ฮาร์ดแวร์ (CPU)",
  security_local_admin: "สมาชิก local Administrators",
  security_secure_boot: "Secure Boot",
  security_bitlocker: "BitLocker",
};

export const SEVERITY_LABEL: Record<AgentChangeSeverity, string> = {
  info: "ทั่วไป",
  warning: "ควรตรวจสอบ",
  critical: "สำคัญ",
};

/** ตรงกับโทนสีของ Badge variant ที่มีอยู่แล้ว (active/spare/repair/retired/lost) */
export const SEVERITY_BADGE_VARIANT: Record<AgentChangeSeverity, "secondary" | "repair" | "destructive"> = {
  info: "secondary",
  warning: "repair",
  critical: "destructive",
};

export const FLAG_KIND_LABEL: Record<AgentFlagKind, string> = {
  blacklisted_software: "พบซอฟต์แวร์ต้องสงสัย",
  edr_missing: "ไม่มี EDR ติดตั้ง",
  stale_patch: "ค้างแพตช์นานเกินไป",
  // ปัจจุบันไม่ได้ใช้เป็น flag แล้ว (เปลี่ยนไป auto-sync ทับแทน — ดู asset-link.ts) เหลือ label ไว้เผื่ออนาคต
  spec_ram_mismatch: "สเปก RAM ไม่ตรงกับทะเบียน",
};
