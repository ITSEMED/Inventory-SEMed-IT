import type { PmDeviceType } from "@prisma/client";

// เดียวกับ STALE_OFFLINE_DAYS ใน src/lib/agent-computers-query.ts (คัดลอกค่ามาแทนการ import
// เพราะไฟล์นั้น import prisma ตรงๆ — ไฟล์นี้ต้อง client-safe เพราะใช้ label/logic ร่วมกับหน้า
// ตั้งค่าที่เป็น client component ด้วย) ถ้าแก้ค่าใน agent-computers-query.ts ต้องแก้ที่นี่ให้ตรงกัน
const STALE_OFFLINE_DAYS = 3;

/**
 * เกณฑ์ auto-check ของ PM checklist จาก Agent telemetry — ดู
 * docs/adr/0009-pm-checklist-agent-autocheck.md และ CONTEXT.md "PM Auto-Check Rule"
 *
 * ครอบคลุมเฉพาะ deviceType ที่มี Agent จริง (computer/server เท่านั้น — Agent ผูกกับ Asset หมวด 01
 * เท่านั้น) หมวดอื่น (ups/tv/printer/...) ไม่มี rule เลย checklist ของมันเป็น manual ล้วนตลอดไป
 */
export type PmRuleKey = "disk_free_space" | "os_patch_age" | "hardware_health" | "edr_installed" | "no_blacklisted_software";

export type PmRuleKind = "min_percent" | "max_days" | "boolean";

export const PM_RULE_DEFS: Record<PmRuleKey, { label: string; kind: PmRuleKind; defaultThreshold: number | null }> = {
  disk_free_space: { label: "พื้นที่ Disk เหลือขั้นต่ำ (%)", kind: "min_percent", defaultThreshold: 10 },
  os_patch_age: { label: "แพตช์ Windows ล่าสุด ต้องไม่เกิน (วัน)", kind: "max_days", defaultThreshold: 60 },
  hardware_health: { label: "สุขภาพฮาร์ดแวร์ (SMART disk / RAM สึกหรอ / อุณหภูมิ CPU)", kind: "boolean", defaultThreshold: null },
  edr_installed: { label: "ติดตั้ง EDR", kind: "boolean", defaultThreshold: null },
  no_blacklisted_software: { label: "ไม่มีซอฟต์แวร์ต้องห้าม", kind: "boolean", defaultThreshold: null },
};

/** ค่าตั้งค่าต่อ (deviceType, ruleKey) — number = threshold (min_percent/max_days), false = ปิด rule
 *  นี้ไว้สำหรับ deviceType นี้, true/ไม่มี key = เปิดใช้ rule แบบ boolean ด้วยค่าเริ่มต้น */
export type PmAutoCheckConfig = Partial<Record<PmDeviceType, Partial<Record<PmRuleKey, number | boolean>>>>;

const AUTO_CHECK_DEVICE_TYPES: PmDeviceType[] = ["computer", "server"];

/** parse ค่าจาก AppSetting (JSON) อย่างปลอดภัย เหมือน parseUsefulLifeConfig — พัง/ว่าง -> {} */
export function parsePmAutoCheckConfig(raw: string | null): PmAutoCheckConfig {
  if (!raw) return {};
  try {
    const obj = JSON.parse(raw);
    if (!obj || typeof obj !== "object") return {};
    return obj as PmAutoCheckConfig;
  } catch {
    return {};
  }
}

/** threshold/enabled ที่จะใช้จริงสำหรับ (deviceType, ruleKey) — config ผู้ใช้ตั้งไว้ > ค่าเริ่มต้น
 *  คืน null = rule นี้ถูกปิดสำหรับ deviceType นี้ (ผู้ใช้ตั้ง false ไว้ตรงๆ) */
export function resolveThreshold(config: PmAutoCheckConfig, deviceType: PmDeviceType, ruleKey: PmRuleKey): number | boolean | null {
  const def = PM_RULE_DEFS[ruleKey];
  const configured = config[deviceType]?.[ruleKey];
  if (configured === false) return null;
  if (configured != null) return configured;
  return def.kind === "boolean" ? true : def.defaultThreshold;
}

export type AgentHealthSnapshot = {
  lastFullScanAt: Date | null;
  edrInstalled: boolean;
  lastPatchAt: Date | null;
  volumes: { freeGb: number | null; sizeGb: number | null }[];
  /** wearLevelPercent มีเฉพาะ SSD/NVMe บางรุ่น (ไม่ใช่ RAM — % สึกหรอเป็นแนวคิดของสื่อจัดเก็บข้อมูล) */
  disks: { healthStatus: string | null; wearLevelPercent: number | null }[];
  cpuTempC: number | null;
  software: { isBlacklisted: boolean }[];
};

/** ข้อมูลเก่าเกิน STALE_OFFLINE_DAYS (เดียวกับเกณฑ์ offline ของ agent-computers) ถือว่าใช้ไม่ได้แล้ว
 *  ไม่มีทางรู้ว่าตอนนี้เครื่องเป็นยังไงจริงๆ — ปล่อยให้ checklist กลับเป็น manual แทนที่จะเดา */
export function isAgentDataFresh(agent: AgentHealthSnapshot | null): boolean {
  if (!agent?.lastFullScanAt) return false;
  return Date.now() - agent.lastFullScanAt.getTime() <= STALE_OFFLINE_DAYS * 24 * 60 * 60 * 1000;
}

/** deviceType นี้มี Agent ผูกอยู่จริงไหม — ใช้กรองก่อนเสียเวลา query AgentDevice ของ schedule ที่ไม่มีทางมีเลย */
export function deviceTypeSupportsAgent(deviceType: PmDeviceType): boolean {
  return AUTO_CHECK_DEVICE_TYPES.includes(deviceType);
}

/**
 * ประเมิน rule เดียวจากข้อมูล Agent — คืน null เสมอเมื่อประเมินไม่ได้ (ข้อมูลเก่า/ไม่มี/rule ปิดอยู่)
 * ไม่เดา ไม่ทายมั่ว ให้ caller fallback เป็น manual (ตามที่ตกลงกันไว้ - ไม่มีข้อมูล = manual เฉยๆ)
 */
export function evaluateRule(ruleKey: PmRuleKey, config: PmAutoCheckConfig, deviceType: PmDeviceType, agent: AgentHealthSnapshot | null): boolean | null {
  if (!isAgentDataFresh(agent)) return null;
  const threshold = resolveThreshold(config, deviceType, ruleKey);
  if (threshold === null) return null;
  const a = agent as AgentHealthSnapshot;

  switch (ruleKey) {
    case "disk_free_space": {
      const min = typeof threshold === "number" ? threshold : PM_RULE_DEFS.disk_free_space.defaultThreshold!;
      const pcts = a.volumes
        .filter((v): v is { freeGb: number; sizeGb: number } => !!v.sizeGb && v.sizeGb > 0 && v.freeGb != null)
        .map((v) => (v.freeGb / v.sizeGb) * 100);
      if (pcts.length === 0) return null;
      return Math.min(...pcts) >= min;
    }
    case "os_patch_age": {
      const maxDays = typeof threshold === "number" ? threshold : PM_RULE_DEFS.os_patch_age.defaultThreshold!;
      if (!a.lastPatchAt) return null;
      const days = (Date.now() - a.lastPatchAt.getTime()) / (24 * 60 * 60 * 1000);
      return days <= maxDays;
    }
    case "hardware_health": {
      if (a.disks.length === 0 && a.cpuTempC == null) return null;
      const diskOk = a.disks.every((d) => d.healthStatus !== "Unhealthy" && (d.wearLevelPercent ?? 0) < 90);
      const cpuOk = a.cpuTempC == null || a.cpuTempC < 90;
      return diskOk && cpuOk;
    }
    case "edr_installed":
      return a.edrInstalled === true;
    case "no_blacklisted_software":
      if (a.software.length === 0) return null;
      return !a.software.some((s) => s.isBlacklisted);
    default:
      return null;
  }
}

export const PM_AUTO_CHECK_CONFIG_KEY = "pm_auto_check_config";
