import { Kanit, Mitr, Noto_Sans_Thai, Noto_Serif_Thai, Prompt, Sarabun } from "next/font/google";

/**
 * ฟอนต์ 6 แบบของสไลด์ข้อความ (จอประชาสัมพันธ์) — next/font ดาวน์โหลดตอน build แล้วเสิร์ฟจาก /_next/static/media
 * (font-src 'self' ผ่าน CSP ของ /tv โดยไม่ต้องเปิด Google) · preload: false = โหลดเฉพาะตอนสไลด์ใช้จริง
 * **ห้ามย้ายไปประกาศใน app/layout.tsx** (ดูเหตุผลใน src/lib/fonts-display.ts) — ใส่ slideFontClass เฉพาะหน้า /tv และตัวแก้ไข
 * ชื่อตัวแปรต้องตรงกับ fontVarName() ใน slide-render.pure.ts
 * ⚠️ option ของ next/font ต้องเป็น object literal ล้วน — ห้าม spread/ตัวแปร (tsc ผ่าน แต่ build ของ Turbopack ล้ม "Unexpected spread")
 */
const notoSans = Noto_Sans_Thai({ subsets: ["thai", "latin"], display: "swap", preload: false, variable: "--sf-noto-sans-thai" });
const notoSerif = Noto_Serif_Thai({ subsets: ["thai", "latin"], display: "swap", preload: false, variable: "--sf-noto-serif-thai" });
const sarabun = Sarabun({ subsets: ["thai", "latin"], display: "swap", preload: false, variable: "--sf-sarabun", weight: ["400", "500", "600", "700", "800"] });
const kanit = Kanit({ subsets: ["thai", "latin"], display: "swap", preload: false, variable: "--sf-kanit", weight: ["400", "500", "600", "700", "800"] });
const prompt = Prompt({ subsets: ["thai", "latin"], display: "swap", preload: false, variable: "--sf-prompt", weight: ["400", "500", "600", "700", "800"] });
const mitr = Mitr({ subsets: ["thai", "latin"], display: "swap", preload: false, variable: "--sf-mitr", weight: ["400", "500", "600", "700"] });

export const slideFontClass = [notoSans, notoSerif, sarabun, kanit, prompt, mitr].map((f) => f.variable).join(" ");
