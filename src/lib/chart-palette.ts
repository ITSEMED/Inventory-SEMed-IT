import { ASSET_STATUS_COLOR } from "@/lib/asset-status";

/**
 * สีของกราฟ — **แหล่งเดียว** ห้ามเขียน hex ตรง ๆ ในคอมโพเนนต์กราฟ
 *
 * บั๊กจริงที่ไฟล์นี้เกิดมาเพื่อแก้: กราฟงบประมาณฮาร์ดโค้ด `#8aa0c8` / `#9aa7c8` / `#3c78ff`
 * ซึ่งเป็นค่าของ **โหมดสว่าง** ที่ถูกแช่แข็งไว้ พอสลับเป็นโหมดมืดแท่งกราฟจึงจมหายไปกับพื้น
 *
 * ค่าในนี้เป็น `hsl(var(--…))` ทั้งหมด — ใช้กับ `fill`/`stroke` ของ SVG ได้ตรง ๆ
 * เพราะ presentation attribute ของ SVG คือ CSS property จึงรองรับ `var()` และเปลี่ยนตามธีมเอง
 * (ไม่ต้องพึ่ง `resolvedTheme` ซึ่งกระพริบตอน hydrate และต้องเขียนเงื่อนไขซ้ำทุกกราฟ)
 */
export const CHART_COLOR = {
  primary: "hsl(var(--primary))",
  primarySoft: "hsl(var(--primary-soft))",
  violet: "hsl(var(--violet))",
  warm: "hsl(var(--warm))",
  /** เส้นแกน/ตัวเลขกำกับ */
  tick: "hsl(var(--muted-foreground))",
  grid: "hsl(var(--border))",
  /** ซีรีส์รองที่ต้องอ่านออกแต่ไม่แย่งสายตา */
  subtle: "hsl(var(--muted-foreground) / 0.55)",
} as const;

/**
 * คู่ซีรีส์ "แผน vs จ่ายจริง" — แผนเป็นสีจางกว่าโดยตั้งใจ
 * ตัวเลขที่คนตัดสินใจจากมันคือ "จ่ายจริง" จึงต้องเด่นกว่าเสมอ
 */
export const CHART_SERIES = {
  plan: CHART_COLOR.subtle,
  actual: CHART_COLOR.primary,
  total: CHART_COLOR.primary,
} as const;

/** สีสถานะอุปกรณ์ในกราฟ — ดึงจาก asset-status.ts ที่เดียว (DESIGN.md §1) */
export const CHART_STATUS_COLOR = ASSET_STATUS_COLOR;
