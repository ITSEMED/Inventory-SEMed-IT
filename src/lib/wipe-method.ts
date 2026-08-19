import type { WipeMethod } from "@prisma/client";

/** ป้ายภาษาไทย อิงคำศัพท์ NIST 800-88 (Clear/Purge/Destroy) — na = ไม่ใช่คอม/ไม่มีข้อมูลอ่อนไหวต้องล้าง */
export const WIPE_METHOD_LABEL: Record<WipeMethod, string> = {
  clear: "Clear (ลบ/ฟอร์แมตปกติ)",
  purge: "Purge (ล้างระดับลึก)",
  destroy: "Destroy (ทำลายฮาร์ดแวร์)",
  na: "ไม่มีข้อมูลอ่อนไหว",
};

export const WIPE_METHOD_BADGE: Record<WipeMethod, string> = {
  clear: "bg-violet/15 text-violet",
  purge: "bg-warm/15 text-warm",
  destroy: "bg-destructive/15 text-destructive",
  na: "bg-muted text-muted-foreground",
};
