/**
 * เทียบ snapshot ใหม่กับของเดิม (ที่เก็บไว้ก่อนเขียนทับ) แล้วสร้างรายการ "การเปลี่ยนแปลง"
 * เฉพาะจุดที่ต่างจริง — ไม่ใช่ทุกรอบ scan เพื่อไม่ให้ AgentDeviceChange โตตามจำนวนรอบสแกน
 * แต่โตตามจำนวนการเปลี่ยนแปลงจริงเท่านั้น
 *
 * โดยเจตนา "ไม่" ติดตามการเปลี่ยนเวอร์ชันซอฟต์แวร์ (เทียบด้วยชื่อโปรแกรมเท่านั้น ไม่ดู version) —
 * Chrome/Edge/Adobe อัปเดตตัวเองบ่อยจนกลายเป็น noise ถ้าเทียบ version
 */

export type ChangeInput = {
  kind:
    | "os_patch"
    | "os_release"
    | "license_windows"
    | "license_office"
    | "edr"
    | "software_installed"
    | "software_removed"
    | "hardware_disk"
    | "hardware_ram"
    | "hardware_gpu"
    | "hardware_cpu"
    | "security_local_admin"
    | "security_secure_boot"
    | "security_bitlocker";
  severity: "info" | "warning" | "critical";
  field?: string;
  oldValue?: string | null;
  newValue?: string | null;
  detail: string;
};

export type PrevSnapshot = {
  osRelease: string | null;
  osGenuine: boolean | null;
  osLicenseChannel: string | null;
  officeGenuine: boolean | null;
  officeChannel: string | null;
  lastPatchKb: string | null;
  edrInstalled: boolean;
  diskSerials: string[];
  ramSerials: string[];
  softwareNames: string[];
  secureBootEnabled: boolean | null;
  bitlockerStatus: string | null;
  localAdminNames: string[];
};

export type NextSnapshot = PrevSnapshot;

/** เครื่องใหม่ (ไม่มี snapshot เดิมเลย) ไม่ถือว่ามีอะไร "เปลี่ยน" — เข้าระบบครั้งแรกไม่ใช่การเปลี่ยนแปลง */
export function detectChanges(prev: PrevSnapshot | null, next: NextSnapshot): ChangeInput[] {
  if (!prev) return [];
  const changes: ChangeInput[] = [];

  if (prev.lastPatchKb !== next.lastPatchKb && next.lastPatchKb) {
    changes.push({
      kind: "os_patch",
      severity: "info",
      field: "lastPatchKb",
      oldValue: prev.lastPatchKb,
      newValue: next.lastPatchKb,
      detail: `ติดตั้งแพตช์ใหม่: ${next.lastPatchKb}`,
    });
  }

  if (prev.osRelease !== next.osRelease && next.osRelease) {
    changes.push({
      kind: "os_release",
      severity: "info",
      field: "osRelease",
      oldValue: prev.osRelease,
      newValue: next.osRelease,
      detail: `อัปเดตเวอร์ชัน Windows: ${prev.osRelease ?? "-"} -> ${next.osRelease}`,
    });
  }

  if (prev.osGenuine !== next.osGenuine || prev.osLicenseChannel !== next.osLicenseChannel) {
    const lostGenuine = prev.osGenuine === true && next.osGenuine === false;
    changes.push({
      kind: "license_windows",
      severity: lostGenuine ? "critical" : "info",
      field: "osGenuine",
      oldValue: String(prev.osGenuine ?? "-"),
      newValue: String(next.osGenuine ?? "-"),
      detail: lostGenuine
        ? "Windows license เปลี่ยนจากแท้เป็นไม่แท้"
        : `สถานะ license Windows เปลี่ยน (${prev.osLicenseChannel ?? "-"} -> ${next.osLicenseChannel ?? "-"})`,
    });
  }

  if (prev.officeGenuine !== next.officeGenuine || prev.officeChannel !== next.officeChannel) {
    const lostGenuine = prev.officeGenuine === true && next.officeGenuine === false;
    changes.push({
      kind: "license_office",
      severity: lostGenuine ? "critical" : "info",
      field: "officeGenuine",
      oldValue: String(prev.officeGenuine ?? "-"),
      newValue: String(next.officeGenuine ?? "-"),
      detail: lostGenuine
        ? "Office license เปลี่ยนจากแท้เป็นไม่แท้"
        : `สถานะ license Office เปลี่ยน (${prev.officeChannel ?? "-"} -> ${next.officeChannel ?? "-"})`,
    });
  }

  if (prev.edrInstalled !== next.edrInstalled) {
    const removed = prev.edrInstalled === true && next.edrInstalled === false;
    changes.push({
      kind: "edr",
      severity: removed ? "critical" : "info",
      field: "edrInstalled",
      oldValue: String(prev.edrInstalled),
      newValue: String(next.edrInstalled),
      detail: removed ? "EDR ถูกถอนออกจากเครื่อง" : "ติดตั้ง EDR แล้ว",
    });
  }

  const prevSw = new Set(prev.softwareNames);
  const nextSw = new Set(next.softwareNames);
  const installed = [...nextSw].filter((n) => !prevSw.has(n));
  const removedSw = [...prevSw].filter((n) => !nextSw.has(n));
  if (installed.length > 0) {
    changes.push({
      kind: "software_installed",
      severity: "info",
      detail: installed.length === 1 ? `ลงซอฟต์แวร์ใหม่: ${installed[0]}` : `ลงซอฟต์แวร์ใหม่ ${installed.length} รายการ: ${installed.slice(0, 5).join(", ")}${installed.length > 5 ? " ..." : ""}`,
    });
  }
  if (removedSw.length > 0) {
    changes.push({
      kind: "software_removed",
      severity: "info",
      detail: removedSw.length === 1 ? `ถอนซอฟต์แวร์: ${removedSw[0]}` : `ถอนซอฟต์แวร์ ${removedSw.length} รายการ: ${removedSw.slice(0, 5).join(", ")}${removedSw.length > 5 ? " ..." : ""}`,
    });
  }

  const prevDisks = new Set(prev.diskSerials);
  const nextDisks = new Set(next.diskSerials);
  const diskAdded = [...nextDisks].filter((s) => !prevDisks.has(s));
  const diskRemoved = [...prevDisks].filter((s) => !nextDisks.has(s));
  if (diskAdded.length > 0 || diskRemoved.length > 0) {
    changes.push({
      kind: "hardware_disk",
      severity: diskRemoved.length > 0 ? "warning" : "info",
      detail:
        diskRemoved.length > 0
          ? `ดิสก์ถูกถอดออก (serial: ${diskRemoved.join(", ")})`
          : `พบดิสก์ใหม่ (serial: ${diskAdded.join(", ")})`,
    });
  }

  const prevRam = new Set(prev.ramSerials);
  const nextRam = new Set(next.ramSerials);
  const ramAdded = [...nextRam].filter((s) => !prevRam.has(s));
  const ramRemoved = [...prevRam].filter((s) => !nextRam.has(s));
  if (ramAdded.length > 0 || ramRemoved.length > 0) {
    changes.push({
      kind: "hardware_ram",
      severity: ramRemoved.length > 0 ? "warning" : "info",
      detail:
        ramRemoved.length > 0
          ? `แถบ RAM ถูกถอดออก (serial: ${ramRemoved.join(", ")})`
          : `พบแถบ RAM ใหม่ (serial: ${ramAdded.join(", ")})`,
    });
  }

  const prevAdmins = new Set(prev.localAdminNames);
  const nextAdmins = new Set(next.localAdminNames);
  const adminsAdded = [...nextAdmins].filter((n) => !prevAdmins.has(n));
  const adminsRemoved = [...prevAdmins].filter((n) => !nextAdmins.has(n));
  if (adminsAdded.length > 0) {
    changes.push({
      kind: "security_local_admin",
      severity: "critical",
      detail: `เพิ่มสมาชิก local Administrators: ${adminsAdded.join(", ")}`,
    });
  }
  if (adminsRemoved.length > 0) {
    changes.push({
      kind: "security_local_admin",
      severity: "warning",
      detail: `ถอนสมาชิก local Administrators: ${adminsRemoved.join(", ")}`,
    });
  }

  if (prev.secureBootEnabled !== next.secureBootEnabled && next.secureBootEnabled != null) {
    const disabled = prev.secureBootEnabled === true && next.secureBootEnabled === false;
    changes.push({
      kind: "security_secure_boot",
      severity: disabled ? "critical" : "info",
      field: "secureBootEnabled",
      oldValue: String(prev.secureBootEnabled ?? "-"),
      newValue: String(next.secureBootEnabled),
      detail: disabled ? "Secure Boot ถูกปิด" : "Secure Boot เปิดใช้งาน",
    });
  }

  if (prev.bitlockerStatus !== next.bitlockerStatus && next.bitlockerStatus) {
    const decrypted = prev.bitlockerStatus === "FullyEncrypted" && next.bitlockerStatus !== "FullyEncrypted";
    changes.push({
      kind: "security_bitlocker",
      severity: decrypted ? "critical" : "info",
      field: "bitlockerStatus",
      oldValue: prev.bitlockerStatus,
      newValue: next.bitlockerStatus,
      detail: `สถานะ BitLocker เปลี่ยน: ${prev.bitlockerStatus ?? "-"} -> ${next.bitlockerStatus}`,
    });
  }

  return changes;
}

export const STALE_PATCH_DAYS = 60;

export function isStalePatch(lastPatchAt: Date | null): boolean {
  if (!lastPatchAt) return false;
  const diffDays = (Date.now() - lastPatchAt.getTime()) / (1000 * 60 * 60 * 24);
  return diffDays > STALE_PATCH_DAYS;
}
