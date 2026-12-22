/**
 * รายการคำสั่งควบคุมแท็บเล็ต (ส่งผ่าน FCM) — แหล่งเดียวของทั้งฝั่ง server (ตรวจ whitelist/สิทธิ์) และ UI (ปุ่ม/ข้อความยืนยัน)
 *
 * ไม่ import อะไรจาก server ได้ เพราะ client component ใช้ไฟล์นี้ด้วย
 * ชื่อคำสั่ง (key) คือค่าที่ส่งใน payload `{ command: key }` ตรงกับแอป Android เดิม — ห้ามเปลี่ยนชื่อ
 */

export type TabletCommandGroup = "basic" | "policy";
export type TabletCommandParam = "url" | "packageName";

export type TabletCommandDef = {
  label: string;
  group: TabletCommandGroup | "app";
  /** ข้อความยืนยันก่อนส่ง — อธิบายผลที่จะเกิด ไม่ใช่แค่ถามซ้ำ */
  confirm: string;
  /** คำสั่งอันตราย/ย้อนกลับไม่ได้ — เฉพาะแอดมินสั่งได้ (บังคับฝั่ง server) */
  adminOnly?: boolean;
  /** รอผลจากเครื่อง (เครื่อง check-in กลับมา) แทนที่จะแจ้งสำเร็จทันที */
  awaitsResult?: boolean;
  param?: TabletCommandParam;
};

export const TABLET_COMMANDS = {
  lock: { label: "ล็อกเครื่อง", group: "basic", confirm: "หน้าจอเครื่องจะถูกล็อกทันที ผู้ใช้ต้องปลดล็อกด้วยรหัสของเครื่อง" },
  unlock: { label: "ปลดล็อก", group: "basic", confirm: "ปลดล็อกหน้าจอเครื่องนี้ทันที" },
  get_location: { label: "ขอตำแหน่ง", group: "basic", confirm: "สั่งให้เครื่องรายงานตำแหน่งล่าสุดกลับมา (ต้องออนไลน์อยู่)", awaitsResult: true },
  get_status: { label: "ขอสถานะเครื่อง", group: "basic", confirm: "สั่งให้เครื่องรายงานแบตเตอรี่และสถานะล่าสุดกลับมา (ต้องออนไลน์อยู่)", awaitsResult: true },
  reboot: { label: "รีบูต", group: "basic", confirm: "เครื่องจะรีสตาร์ททันที งานที่ยังไม่ได้บันทึกบนเครื่องจะหายไป" },
  shutdown: { label: "ปิดเครื่อง", group: "basic", adminOnly: true, confirm: "เครื่องจะปิดทันที และต้องกดปุ่มเปิดที่ตัวเครื่องเองจึงกลับมาใช้งานได้ สั่งกลับจากระบบไม่ได้" },
  wipe: { label: "ล้างเครื่อง (Wipe)", group: "basic", adminOnly: true, confirm: "ข้อมูลทั้งหมดบนเครื่องจะถูกลบถาวร กู้คืนไม่ได้ ใช้เมื่อเครื่องสูญหายหรือคืนเครื่องเข้าสู่สภาพตั้งต้นเท่านั้น" },

  disable_camera: { label: "ปิดกล้อง", group: "policy", confirm: "ผู้ใช้จะเปิดกล้องบนเครื่องนี้ไม่ได้จนกว่าจะสั่งเปิด" },
  enable_camera: { label: "เปิดกล้อง", group: "policy", confirm: "อนุญาตให้ใช้กล้องบนเครื่องนี้ได้" },
  disable_wifi: { label: "ปิด Wi-Fi", group: "policy", confirm: "เครื่องจะใช้ Wi-Fi ไม่ได้ ถ้าไม่มีเครือข่ายอื่นเครื่องจะออฟไลน์และอาจรับคำสั่งถัดไปไม่ได้" },
  enable_wifi: { label: "เปิด Wi-Fi", group: "policy", confirm: "อนุญาตให้ใช้ Wi-Fi บนเครื่องนี้ได้" },
  disable_bluetooth: { label: "ปิด Bluetooth", group: "policy", confirm: "ผู้ใช้จะเปิด Bluetooth บนเครื่องนี้ไม่ได้จนกว่าจะสั่งเปิด" },
  enable_bluetooth: { label: "เปิด Bluetooth", group: "policy", confirm: "อนุญาตให้ใช้ Bluetooth บนเครื่องนี้ได้" },
  set_password_quality: { label: "บังคับใช้รหัสผ่าน", group: "policy", confirm: "บังคับให้เครื่องนี้ต้องตั้งรหัสผ่านหน้าจอตามนโยบายของระบบ" },
  force_encryption: { label: "บังคับเข้ารหัสเครื่อง", group: "policy", confirm: "บังคับให้เครื่องเข้ารหัสข้อมูล อาจใช้เวลานานและเครื่องอาจรีสตาร์ท" },
  disable_screen_capture: { label: "ปิดแคปหน้าจอ", group: "policy", confirm: "ผู้ใช้จะแคปหน้าจอบนเครื่องนี้ไม่ได้" },
  enable_screen_capture: { label: "เปิดแคปหน้าจอ", group: "policy", confirm: "อนุญาตให้แคปหน้าจอบนเครื่องนี้ได้" },
  disallow_factory_reset: { label: "ป้องกันล้างเครื่อง", group: "policy", confirm: "ผู้ใช้จะรีเซ็ตเครื่องกลับค่าโรงงานเองไม่ได้" },
  allow_factory_reset: { label: "อนุญาตล้างเครื่อง", group: "policy", adminOnly: true, confirm: "ผู้ใช้จะรีเซ็ตเครื่องกลับค่าโรงงานเองได้ ซึ่งลบข้อมูลและตัวควบคุมของระบบออกจากเครื่อง" },
  disallow_safe_mode: { label: "ป้องกัน Safe Mode", group: "policy", confirm: "ผู้ใช้จะบูตเข้า Safe Mode เพื่อเลี่ยงการควบคุมไม่ได้" },
  allow_safe_mode: { label: "อนุญาต Safe Mode", group: "policy", confirm: "ผู้ใช้จะบูตเข้า Safe Mode ได้" },
  disallow_debugging: { label: "ป้องกัน Debugging", group: "policy", confirm: "ผู้ใช้จะเปิด USB debugging บนเครื่องนี้ไม่ได้" },
  allow_debugging: { label: "อนุญาต Debugging", group: "policy", confirm: "ผู้ใช้จะเปิด USB debugging บนเครื่องนี้ได้" },
  disallow_location_services: { label: "ปิด Location Service", group: "policy", confirm: "ผู้ใช้จะเปิดบริการตำแหน่งเองไม่ได้ คำสั่ง “ขอตำแหน่ง” อาจไม่ได้ผล" },
  allow_location_services: { label: "เปิด Location Service", group: "policy", confirm: "อนุญาตให้ใช้บริการตำแหน่งบนเครื่องนี้ได้" },

  install_app: { label: "ติดตั้งแอป", group: "app", adminOnly: true, param: "url", confirm: "เครื่องจะดาวน์โหลดและติดตั้งไฟล์ .apk จากลิงก์นี้เอง ตรวจให้แน่ใจว่าเป็นไฟล์ที่เชื่อถือได้" },
  hide_app: { label: "ซ่อนแอป", group: "app", param: "packageName", confirm: "แอปนี้จะหายจากหน้าจอเครื่อง (ข้อมูลยังอยู่)" },
  unhide_app: { label: "เลิกซ่อนแอป", group: "app", param: "packageName", confirm: "แอปนี้จะกลับมาแสดงบนหน้าจอเครื่อง" },
  block_uninstall: { label: "ป้องกันการถอนการติดตั้ง", group: "app", param: "packageName", confirm: "ผู้ใช้จะถอนการติดตั้งแอปนี้เองไม่ได้" },
  allow_uninstall: { label: "อนุญาตถอนการติดตั้ง", group: "app", param: "packageName", confirm: "ผู้ใช้จะถอนการติดตั้งแอปนี้เองได้" },
} as const satisfies Record<string, TabletCommandDef>;

export type TabletCommandKey = keyof typeof TABLET_COMMANDS;

export function isTabletCommand(v: string): v is TabletCommandKey {
  return Object.prototype.hasOwnProperty.call(TABLET_COMMANDS, v);
}

/** package name ของ Android: อย่างน้อย 2 ส่วนคั่นด้วยจุด (com.example.app) */
export function isValidPackageName(v: string): boolean {
  return /^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*)+$/.test(v) && v.length <= 200;
}

/** ลิงก์ดาวน์โหลด .apk — https เท่านั้น (ห้าม http/ไฟล์ในเครื่อง) */
export function isValidApkUrl(v: string): boolean {
  try {
    const u = new URL(v);
    return u.protocol === "https:" && /\.apk$/i.test(u.pathname) && v.length <= 500;
  } catch {
    return false;
  }
}

/** ตรวจ + ประกอบ params ของคำสั่ง — คืนข้อความ error ภาษาไทยถ้าไม่ผ่าน */
export function buildCommandParams(
  command: TabletCommandKey,
  raw: { url?: string; packageName?: string },
): { ok: true; params: Record<string, string> } | { ok: false; error: string } {
  const def: TabletCommandDef = TABLET_COMMANDS[command];
  if (def.param === "url") {
    const url = raw.url?.trim() ?? "";
    if (!isValidApkUrl(url)) return { ok: false, error: "ลิงก์ต้องขึ้นต้นด้วย https:// และเป็นไฟล์ .apk" };
    return { ok: true, params: { url } };
  }
  if (def.param === "packageName") {
    const packageName = raw.packageName?.trim() ?? "";
    if (!isValidPackageName(packageName)) return { ok: false, error: "package name ไม่ถูกต้อง (ตัวอย่าง com.example.app)" };
    return { ok: true, params: { packageName } };
  }
  return { ok: true, params: {} };
}
