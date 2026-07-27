import type { WipeMethod } from "@prisma/client";

/** ป้ายภาษาไทย อิงคำศัพท์ NIST 800-88 (Clear/Purge/Destroy) — na = ไม่ใช่คอม/ไม่มีข้อมูลอ่อนไหวต้องล้าง */
export const WIPE_METHOD_LABEL: Record<WipeMethod, string> = {
  clear: "Clear (ลบ/ฟอร์แมตปกติ)",
  purge: "Purge (ล้างระดับลึก)",
  destroy: "Destroy (ทำลายฮาร์ดแวร์)",
  na: "ไม่มีข้อมูลอ่อนไหว",
};

export const WIPE_METHOD_BADGE: Record<WipeMethod, string> = {
  clear: "bg-sky-500/15 text-sky-600 dark:text-sky-400",
  purge: "bg-amber-500/15 text-amber-600 dark:text-amber-400",
  destroy: "bg-red-500/15 text-red-600 dark:text-red-400",
  na: "bg-muted text-muted-foreground",
};
