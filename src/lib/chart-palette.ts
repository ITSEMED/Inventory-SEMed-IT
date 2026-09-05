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
  sky: "hsl(var(--sky))",
  /** ซีรีส์ "ลบ/ออก/เสีย" เช่นคนพ้นสภาพในกราฟ turnover — ใช้ --destructive ตาม DESIGN.md §1 */
  danger: "hsl(var(--destructive))",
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

/**
 * แสงเรืองบนเส้นกราฟ — Lumen Console (DESIGN.md §0.4) ใช้ CSS `filter: drop-shadow(...)` ตรง ๆ
 * ไม่ใช่ SVG `feGaussianBlur`+`feMerge` (drop-shadow ให้ขอบคมกว่าและถูกกว่าในการเรนเดอร์)
 * ใส่ที่ `filter` ของ `<path>`/`<polyline>` เส้นกราฟ (ไม่ใช่ `<svg>` ทั้งก้อน — จะเรืองทั้งพื้นที่)
 * ค่า rgba ตรงจากสเปก (= ฮิว/ความสว่างของ `--primary` โหมดมืด ซึ่งเป็นโหมดหลักของระบบ)
 */
export const CHART_GLOW = "drop-shadow(0 0 8px rgba(16,185,129,0.9))";
/** กราฟใหญ่ (เต็มการ์ด ไม่ใช่ sparkline ย่อ) ใช้ตัวนี้แทน — เรืองแรงกว่า */
export const CHART_GLOW_LARGE = "drop-shadow(0 0 10px rgba(16,185,129,1))";

/**
 * กติกาการวางกราฟที่ไม่ใช่ค่าสี (บังคับ implement ต่อกราฟ ไม่ใช่ค่าคงที่ให้ import):
 * - sparkline ในการ์ด KPI ต้อง full-bleed (ยืดถึงขอบการ์ด ไม่เว้น padding)
 * - พื้นที่ใต้เส้นใช้ `linearGradient` จาก `stop-opacity` 0.5 → 0 แล้วตั้ง `opacity` ที่ `<path>` อีกชั้น
 * - กราฟใหญ่ต้องมีจุดไฮไลต์ค่าปัจจุบัน (วงกลม `fill:#fff` `r:5` `stroke:hsl(var(--primary))`) + tooltip
 * - แท่งกราฟใช้เฉดเขียวเฉดเดียวไล่ความเข้ม (เช่น `CHART_COLOR.primary` ที่ opacity ต่างกัน) ไม่ผสมสี
 *   ที่ไม่สื่อความหมาย — `category-chart` ที่เคยยกเว้นกฎ hardcode-hex ไว้ (ramp 15 สี categorical)
 *   ยังคงยกเว้นได้ต่อไป เพราะเป็น ramp ที่เป็นกลางต่อธีมอยู่แล้ว ไม่ใช่กราฟเชิงปริมาณ
 */
