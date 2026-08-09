/**
 * สีของ "ห้องเซิร์ฟเวอร์" (Rack/IPAM/Floorplan/Campus-3D) — แหล่งเดียว
 * ห้ามเขียน hex/slate/zinc ตรง ๆ ในคอมโพเนนต์ใต้ src/app/(main)/network/** หรือ src/components/network/**
 *
 * โมเดลตาม src/lib/chart-palette.ts — ค่าเป็น `hsl(var(--rk-…))` ทั้งหมด ใช้กับ `fill`/`stroke`/
 * `background`/style ของ SVG และ CSS ได้ตรง ๆ เพราะ presentation attribute ของ SVG คือ CSS property
 * จึงรองรับ `var()` และเปลี่ยนตามธีมเอง (ไม่ต้องพึ่ง `resolvedTheme` ซึ่งกระพริบตอน hydrate)
 * ตัวแปร --rk-* ประกาศคู่ light/dark ไว้ใต้ `.dark .room-scope` / `:root:not(.dark) .room-scope`
 * ใน globals.css
 *
 * ข้อยกเว้นเดียว: three.js (`campus-scene.ts`) และ canvas 2D `fillStyle` รับได้แค่ hex ตรง ๆ
 * ไม่รู้จัก `var()` — ใช้ `hexFor()` / `scenePalette()` แทน `cssVar()` ในจุดนั้น
 */

export const ROOM = {
  backdrop:
    "radial-gradient(ellipse 60% 40% at 30% 0%, hsl(var(--rk-haze-warm) / var(--rk-haze-warm-a)), transparent 60%), " +
    "radial-gradient(ellipse 50% 35% at 80% 10%, hsl(var(--rk-haze-cool) / var(--rk-haze-cool-a)), transparent 60%), " +
    "linear-gradient(180deg, hsl(var(--rk-backdrop-top)), transparent 75%)",
  cabinetFace:
    "linear-gradient(180deg, hsl(var(--rk-cab-1)) 0%, hsl(var(--rk-cab-2)) 12%, hsl(var(--rk-cab-3)) 60%, hsl(var(--rk-cab-4)) 100%)",
  deviceFace: "linear-gradient(180deg, hsl(var(--rk-dev-hi)), hsl(var(--rk-dev-lo)))",
  screw: "radial-gradient(circle at 35% 35%, hsl(var(--rk-screw-hi)), hsl(var(--rk-screw-lo)) 70%)",
  goldPins: "repeating-linear-gradient(90deg, hsl(var(--rk-pin)) 0 1.4px, transparent 1.4px, transparent 2.6px)",
  chassisFace:
    "linear-gradient(180deg, hsl(var(--rk-chassis-1)), hsl(var(--rk-chassis-2)) 45%, hsl(var(--rk-chassis-3)) 60%, hsl(var(--rk-chassis-4)))",
  bezel: "linear-gradient(180deg, hsl(var(--rk-bezel-hi)), hsl(var(--rk-bezel-lo)))",
  jackBody: "linear-gradient(180deg, hsl(var(--rk-jack-hi)), hsl(var(--rk-jack-lo)))",
  jackHole: "radial-gradient(120% 100% at 50% 0%, hsl(var(--rk-jack-hole-1)), hsl(var(--rk-jack-hole-2)))",
} as const;

export const LED = {
  off: "hsl(var(--rk-led-off))",
  ok: "hsl(var(--rk-led-ok))",
  warn: "hsl(var(--rk-led-warn))",
  err: "hsl(var(--rk-led-err))",
  idle: "hsl(var(--rk-led-idle))",
  glowAlpha: "var(--rk-glow-a)",
  /**
   * เวอร์ชันมีระยะเรืองแสง (glow) ผ่าน --rk-glow-a — ก่อนหน้านี้ทุกจุดที่วาด LED เขียน
   * `0 0 6px ${led}` ตรง ๆ (สีทึบเต็ม ไม่ผ่าน alpha เลย) ทำให้ไฟ "ติด" ในโหมดสว่างดูเป็นจุด
   * สีทึบแบน ๆ ไม่เรืองเหมือนโหมดมืด (ที่ดูเรืองเพราะพื้นมืดคอนทราสต์สูงกับสีสด)
   * ใช้ 2 ชั้น: วงในทึบชัด (rim) + วงนอกเรืองแบบ alpha (halo) ให้ "ติดอยู่" ชัดทั้งสองธีม
   */
  glow: {
    off: "none",
    ok: "0 0 2px hsl(var(--rk-led-ok)), 0 0 7px hsl(var(--rk-led-ok) / var(--rk-glow-a))",
    warn: "0 0 2px hsl(var(--rk-led-warn)), 0 0 7px hsl(var(--rk-led-warn) / var(--rk-glow-a))",
    err: "0 0 2px hsl(var(--rk-led-err)), 0 0 7px hsl(var(--rk-led-err) / var(--rk-glow-a))",
    idle: "none",
  },
} as const;

export const IPAM_JACK = {
  used: { hi: "hsl(var(--rk-jackused-hi))", lo: "hsl(var(--rk-jackused-lo))", ink: "hsl(var(--rk-jackused-ink))" },
  free: { hi: "hsl(var(--rk-jackfree-hi))", lo: "hsl(var(--rk-jackfree-lo))", ink: "hsl(var(--rk-jackfree-ink))" },
  off: { hi: "hsl(var(--rk-jackoff-hi))", lo: "hsl(var(--rk-jackoff-lo))", ink: "hsl(var(--rk-jackoff-ink) / var(--rk-jackoff-ink-a))" },
} as const;

export const HUD = {
  bg: "hsl(var(--rk-hud-bg) / var(--rk-hud-bg-a))",
  line: "hsl(var(--rk-hud-line) / var(--rk-hud-line-a))",
  accent: "hsl(var(--rk-hud-accent))",
  ink: "hsl(var(--rk-hud-ink))",
  inkDim: "hsl(var(--rk-hud-ink-dim))",
} as const;

/**
 * สีหมวดอุปกรณ์ (AP/Switch/CCTV/…) — ใช้ทั้งฝั่ง DOM (SVG/CSS ผ่าน cssVar) และฝั่ง three.js
 * (ผ่าน hexFor) ซึ่ง parse `hsl(var(--x))` ไม่ได้ ต้องมีค่า hex คู่ light/dark แยกไว้ต่างหาก
 *
 * ⚠️ ค่า dark/light ตรงนี้ต้องตรงกับ --rk-cat-* ใน globals.css เป๊ะ (แปลง HSL→RGB ให้ตรงกัน
 * ภายในโทเลอแรนซ์ที่ ui-conventions.test.ts ตรวจ) ไม่งั้นห้องกับฉาก 3 มิติจะคนละสี
 */
export type Swatch = { readonly token: string; readonly dark: number; readonly light: number };

export const CAT_SWATCH = {
  ap: { token: "--rk-cat-ap", dark: 0x20d8f8, light: 0x077088 },
  switch: { token: "--rk-cat-switch", dark: 0x36d39f, light: 0x0b7a57 },
  cctv: { token: "--rk-cat-cctv", dark: 0x61a6fa, light: 0x1649b6 },
  rack: { token: "--rk-cat-rack", dark: 0xfbbd23, light: 0x9d5e07 },
  ipphone: { token: "--rk-cat-ipphone", dark: 0x895af6, light: 0x5a2bab },
  router: { token: "--rk-cat-router", dark: 0xa855f7, light: 0x7326ba },
  firewall: { token: "--rk-cat-firewall", dark: 0xf97415, light: 0xad460b },
  fallback: { token: "--rk-cat-fallback", dark: 0x94a3b8, light: 0x515e70 },
  /** สีเน้นห้อง (floor-config ROOM_ACCENT) ที่ไม่ตรงกับหมวดอุปกรณ์ข้างบน */
  control: { token: "--rk-cat-control", dark: 0xf282ba, light: 0xa51d5c },
} as const satisfies Record<string, Swatch>;

export type CatKey = keyof typeof CAT_SWATCH;

/** ใช้ฝั่ง DOM (SVG fill/stroke, CSS background) — เปลี่ยนตามธีมเองผ่าน CSS var ไม่ต้อง useTheme() */
export function cssVar(s: Swatch): string {
  return `hsl(var(${s.token}))`;
}

/** ใช้ฝั่ง three.js/canvas เท่านั้น — ต้องรู้ธีมปัจจุบันจาก useTheme() (ดูคอมเมนต์ที่ campus-3d-map.tsx) */
export function hexFor(s: Swatch, dark: boolean): number {
  return dark ? s.dark : s.light;
}
