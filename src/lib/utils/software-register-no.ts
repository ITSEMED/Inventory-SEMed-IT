// registrationNo format: {internal|external}-{APP|UTL|SYS}-<พ.ศ.>-<running 4 digits>
// e.g. EXT-APP-2565-0001 — ลำดับรีเซ็ตแยกตามชุด (type, category, ปี) ไม่ใช่แค่ (type, ปี)

export type SoftwareRegisterTypeCode = "internal" | "external";
export type SoftwareRegisterCategoryCode = "APP" | "UTL" | "SYS";

const TYPE_PREFIX: Record<SoftwareRegisterTypeCode, string> = { internal: "INT", external: "EXT" };

export function nextSoftwareRegisterNo(
  type: SoftwareRegisterTypeCode,
  category: SoftwareRegisterCategoryCode,
  gregorianYear: number,
  lastRunning: number,
): string {
  const buddhistYear = gregorianYear + 543;
  const running = String(lastRunning + 1).padStart(4, "0");
  return `${TYPE_PREFIX[type]}-${category}-${buddhistYear}-${running}`;
}

export function parseSoftwareRegisterRunning(
  registrationNo: string,
  type: SoftwareRegisterTypeCode,
  category: SoftwareRegisterCategoryCode,
  buddhistYear: number,
): number {
  const m = registrationNo.match(/^([A-Z]+)-([A-Z]+)-(\d{4})-(\d{4})$/);
  if (!m) return 0;
  if (m[1] !== TYPE_PREFIX[type]) return 0;
  if (m[2] !== category) return 0;
  if (Number(m[3]) !== buddhistYear) return 0;
  return Number(m[4]);
}
