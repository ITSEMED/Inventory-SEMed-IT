import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: ["class"],
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
    /* src/lib ด้วย — หลายไฟล์ในนั้นเก็บ "ตารางสี" เป็นสตริงชื่อคลาส Tailwind (public-services.ts,
       kanban-accent.ts, repair-status.ts, loan-status.ts, movement-type.ts ฯลฯ) ถ้าไม่สแกนโฟลเดอร์นี้
       คลาสที่ "มีอยู่เฉพาะในนั้น" จะไม่ถูก generate ลง CSS จริงเลย
       เจอของจริง 2569-09-05: --magenta เป็นสีใหม่ที่ใช้เฉพาะใน src/lib/public-services.ts ที่เดียว
       (อีก 4 สีรอดมาได้เพราะบังเอิญมีไฟล์ใน src/app หรือ src/components ใช้คลาสชื่อเดียวกันอยู่แล้ว)
       ผลคือการ์ด "แจ้งออกแบบงานกราฟิก" บน /service ไม่มีสีทั้งใบ — ทั้งแถบข้าง ไอคอน และลูกศร */
    "./src/lib/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        /** เขียวมรกตสว่างกว่า --primary — Lumen Console (DESIGN.md §0.1) กราฟเท่านั้น ห้ามใช้กับ
            ตัวอักษร (โหมดสว่าง 3.25:1 ตก AA) โหมดมืดค่าเดียวกับ --primary */
        "primary-bright": "hsl(var(--primary-bright))",
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        /** สีเตือน (ประกันใกล้หมด/SIM หมดอายุ ฯลฯ) — เดิมมีแค่เป็นตัวแปร CSS ดิบ ใช้จาก Tailwind
            ไม่ได้ (ต้อง hsl(var(--warm)) เขียนมือทุกที่) ไฟล์จำนวนมากเลยหลีกไปใช้ amber-500 ของ
            Tailwind แทนซึ่งไม่ตามธีม — เพิ่ม key นี้เพื่อให้ `bg-warm/10 text-warm border-warm/30`
            ใช้ได้ตรง ๆ (ดู Phase 3 sweep ใน src/lib/ui-conventions.test.ts) */
        warm: "hsl(var(--warm))",
        /** secondary accent (ม่วงคราม) — ใช้แทนกลุ่มสี info/violet เดิม ด้วยเหตุผลเดียวกับ warm ด้านบน
            (Lumen Console ย้ายจาก hue 162 ไป 262 เพราะ 162 ใกล้ --primary ใหม่ hue 160 เกินไป) */
        violet: "hsl(var(--violet))",
        /** accent สีฟ้าแท้ — เพิ่มเพราะ --violet (เขียวอมฟ้า) ใกล้ --primary เกินไปจะใช้แยกสถานะ
            5 อย่างบนกระดาน repairs/requests ไม่พอ (ดู globals.css) */
        sky: "hsl(var(--sky))",
        /** ปุ่มโทนกลาง — ดู --btn-* ใน globals.css */
        "btn-inv": "var(--btn-inv)",
        "btn-inv-fg": "var(--btn-inv-fg)",
        "btn-link": "var(--btn-link)",
        /** สีบริการงานสั่งทำกราฟิกบนหน้าสาธารณะ (/service, /design-request, /track-design)
            แยกจาก destructive (แดง=ผิดพลาดเท่านั้น) — ขอบเขตจำกัดหน้าสาธารณะ ดู globals.css */
        magenta: "hsl(var(--magenta))",
        /** สีบริการ "ปัญหาระบบ HIS" บนหน้าสาธารณะ (/service) — แยกจาก warm/magenta เดิม (2569-09-07,
            ดู globals.css) */
        teal: "hsl(var(--teal))",
        /** สีบริการ "ปัญหาระบบ CRM" บนหน้าสาธารณะ (/service) — คู่กับ teal ด้านบน */
        lime: "hsl(var(--lime))",
        /** สีบริการ "เสนอไอเดียปรับปรุงพัฒนาระบบ" บนหน้าสาธารณะ (/service, /improvement-ideas) —
            เพิ่มใหม่ (T-I, 2569-09-14) ดู globals.css */
        gold: "hsl(var(--gold))",
        /** สีบริการ "ปัญหาระบบ รปภ/แม่บ้าน/ยานพาหนะ" (stream facility, 2569-10-19) ดู globals.css */
        steel: "hsl(var(--steel))",
        border: "hsl(var(--border))",
        /** ขอบของที่กดได้/กล่องบรรจุ — ผ่าน 3:1 (WCAG 1.4.11) ใช้กับปุ่ม/การ์ด ไม่ใช้กับเส้นแบ่ง */
        "border-strong": "hsl(var(--border-strong))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
      fontFamily: {
        // Noto Sans Thai นำหน้า — ครอบทั้งไทยและละติน ทำให้ตัวอักษรเข้าชุดกัน
        // (เดิม Geist กินละติน / Plex กินไทย → x-height กับน้ำหนักไม่ตรงกัน)
        sans:    ["var(--font-noto-thai)", "system-ui", "sans-serif"],
        // Geist Mono ของธีม nx (nxFontVars ใน app/layout.tsx) — ตัวเดียวทั้งแอป เลิกโหลด IBM Plex Mono ซ้ำ
        mono:    ["var(--font-geist-mono)", "var(--font-noto-thai)", "monospace"],
        manrope: ["var(--font-noto-thai)", "system-ui", "sans-serif"],
        // Verdant Console: หัวข้อ h1 + ตัวเลขสถิติ/แดชบอร์ดเท่านั้น (ล็อกจาก Phase 0 mockup)
        // ตกลงเนื้อหาปกติ/ฟอร์ม/ตารางยังเป็น font-sans (Noto Sans Thai) เหมือนเดิม
        // --font-anuphan โหลดเฉพาะหน้า /styleguide (ที่เดียวที่ยังใช้) — หน้าอื่นตกไป Noto Sans Thai
        display: ["var(--font-anuphan)", "var(--font-noto-thai)", "system-ui", "sans-serif"],
      },
      // type scale เดียวของทั้งระบบ — line-height สูงกว่า default เพราะไทยมีสระบน/ล่าง
      // (ทำงานคู่กับ html{font-size:17px} ใน globals.css → px จริง ≈ rem × 17)
      //
      // ⚠️ ขนาด rem ของ sm/base/lg/xl = ค่า default ของ Tailwind เป๊ะ ๆ โดยตั้งใจ
      // scale นี้ต้อง "ไม่ทำให้อะไรเล็กลง" — ห้ามลดค่าพวกนี้เพื่อให้ตัวเลขดูสวย: text-sm ใช้อยู่ 276 จุด คือ body หลักที่คนอ่านจริง
      //
      // 2569-08-21: 2xs/xs ขยับขึ้นอีกครั้ง — ผู้ใช้แจ้งว่าฟอนต์เล็กอ่านยากทั้งเว็บ ตรวจแล้วพบว่า
      // text-xs/2xs ถูกใช้เป็นข้อความหลัก (ไม่ใช่แค่ badge/meta ตามที่ตั้งใจ) มากถึง ~2400 จุด เทียบกับ
      // text-sm/base ~728 จุด — ปรับ token กลางแทนไล่แก้ทีละจุด ยังคงลำดับ 2xs < xs < sm < base ไว้
      fontSize: {
        "2xs":  ["0.75rem",   { lineHeight: "1.5" }],   // ~12.75px (เดิม 0.6875rem/~11.7px) — badge/meta
        xs:     ["0.8125rem", { lineHeight: "1.6" }],   // ~13.8px (เดิม 0.75rem/~12.8px) — ข้อความรอง, ตารางแน่น
        sm:     ["0.875rem",  { lineHeight: "1.65" }],  // ~14.9px — body หลัก
        base:   ["1rem",      { lineHeight: "1.7" }],   // ~17px
        lg:     ["1.125rem",  { lineHeight: "1.6" }],   // ~19.1px
        xl:     ["1.25rem",   { lineHeight: "1.5" }],   // ~21.3px
        "2xl":  ["1.5rem",    { lineHeight: "1.4" }],   // ~25.5px
        "3xl":  ["1.875rem",  { lineHeight: "1.3" }],
        "4xl":  ["2.25rem",   { lineHeight: "1.2" }],
      },
      animation: {
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up":   "accordion-up 0.2s ease-out",
        "fade-in":        "fade-in 0.3s ease-in-out",
        "slide-in":       "slide-in 0.3s ease-out",
        "beam-x":         "beam-x 5s linear infinite",
        "beam-y":         "beam-y 5s linear infinite",
        "float-orb":      "float-orb 12s ease-in-out infinite",
        shimmer:          "shimmer 2.5s linear infinite",
        pulse:            "pulse 2s cubic-bezier(0.4, 0, 0.6, 1) infinite",
        "particle-rise":  "particle-rise linear infinite",
        "grid-pan":       "grid-pan 20s linear infinite",
        "scan-line":      "scan-line 7s ease-in-out infinite",
        "aurora":         "aurora 16s ease-in-out infinite",
        "aurora-drift":   "aurora-drift 28s ease-in-out infinite",
        "breathe":        "breathe 6s ease-in-out infinite",
        "sheen":          "sheen 5s ease-in-out infinite",
        "spin-slow":      "spin-slow 22s linear infinite",
        "bell-ring":      "bell-ring 0.6s ease-in-out 4",
        "toast-shrink":   "toast-shrink 15s linear forwards",
      },
      keyframes: {
        "bell-ring": {
          "0%, 100%":      { transform: "rotate(0deg)" },
          "15%":           { transform: "rotate(14deg)" },
          "30%":           { transform: "rotate(-12deg)" },
          "45%":           { transform: "rotate(9deg)" },
          "60%":           { transform: "rotate(-6deg)" },
          "75%":           { transform: "rotate(3deg)" },
        },
        // แถบนับถอยหลังของ CenterAlertPopupHost — origin-left ตั้งใน className (transform-origin ไม่มี
        // ใน keyframe เอง) ระยะเวลาต้องตรงกับ AUTO_DISMISS_MS ในโค้ด (15000ms) เสมอ แก้ที่เดียวแล้วลืมอีก
        // ที่จะทำให้แถบวิ่งไม่ตรงกับเวลาที่การ์ดหายจริง
        "toast-shrink": {
          to: { transform: "scaleX(0)" },
        },
        "accordion-down": {
          from: { height: "0" },
          to:   { height: "var(--radix-accordion-content-height)" },
        },
        "accordion-up": {
          from: { height: "var(--radix-accordion-content-height)" },
          to:   { height: "0" },
        },
        "fade-in": {
          from: { opacity: "0", transform: "translateY(4px)" },
          to:   { opacity: "1", transform: "translateY(0)" },
        },
        "slide-in": {
          from: { transform: "translateX(-100%)" },
          to:   { transform: "translateX(0)" },
        },
        "beam-x": {
          "0%":   { transform: "translateX(-100%)", opacity: "0" },
          "5%":   { opacity: "1" },
          "45%":  { opacity: "1" },
          "50%":  { transform: "translateX(100%)", opacity: "0" },
          "100%": { transform: "translateX(100%)", opacity: "0" },
        },
        "beam-y": {
          "0%":   { transform: "translateY(-100%)", opacity: "0" },
          "5%":   { opacity: "1" },
          "45%":  { opacity: "1" },
          "50%":  { transform: "translateY(100%)", opacity: "0" },
          "100%": { transform: "translateY(100%)", opacity: "0" },
        },
        "float-orb": {
          "0%, 100%": { transform: "translate(0, 0) scale(1)" },
          "50%":      { transform: "translate(2%, -3%) scale(1.05)" },
        },
        shimmer: {
          "0%":   { backgroundPosition: "-200% 0" },
          "100%": { backgroundPosition: "200% 0" },
        },
        "particle-rise": {
          "0%":   { transform: "translateY(0) scale(1)", opacity: "0" },
          "10%":  { opacity: "0.9" },
          "90%":  { opacity: "0.9" },
          "100%": { transform: "translateY(-120vh) scale(1.3)", opacity: "0" },
        },
        "grid-pan": {
          "0%":   { backgroundPosition: "0 0" },
          "100%": { backgroundPosition: "32px 32px" },
        },
        "scan-line": {
          "0%":   { transform: "translateY(-10%)", opacity: "0" },
          "50%":  { opacity: "1" },
          "100%": { transform: "translateY(110vh)", opacity: "0" },
        },
        "aurora": {
          "0%, 100%": { transform: "translate(-10%, -5%) rotate(0deg) scale(1)", opacity: "0.6" },
          "33%":      { transform: "translate(8%, 6%) rotate(120deg) scale(1.15)", opacity: "0.85" },
          "66%":      { transform: "translate(-6%, 8%) rotate(240deg) scale(0.95)", opacity: "0.7" },
        },
        "spin-slow": {
          "0%":   { transform: "rotate(0deg)" },
          "100%": { transform: "rotate(360deg)" },
        },
        "aurora-drift": {
          "0%, 100%": { transform: "translate(0, 0) scale(1)", opacity: "0.55" },
          "33%":      { transform: "translate(6%, -4%) scale(1.12)", opacity: "0.8" },
          "66%":      { transform: "translate(-5%, 5%) scale(0.94)", opacity: "0.65" },
        },
        "breathe": {
          "0%, 100%": { opacity: "0.35", transform: "scale(1)" },
          "50%":      { opacity: "0.7", transform: "scale(1.08)" },
        },
        "sheen": {
          "0%":   { transform: "translateX(-140%) skewX(-20deg)", opacity: "0" },
          "12%":  { opacity: "0.85" },
          "32%":  { opacity: "0.85" },
          "46%":  { transform: "translateX(140%) skewX(-20deg)", opacity: "0" },
          "100%": { transform: "translateX(140%) skewX(-20deg)", opacity: "0" },
        },
      },
    },
  },
  plugins: [require("tailwindcss-animate")],
};

export default config;
