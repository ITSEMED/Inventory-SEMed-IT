import { Kanit, Mitr, Noto_Sans_Thai, Noto_Serif_Thai, Prompt, Sarabun } from "next/font/google";

/**
 * ฟอนต์ 6 แบบของสไลด์ข้อความ (จอประชาสัมพันธ์) — next/font ดาวน์โหลดตอน build แล้วเสิร์ฟจาก /_next/static/media
 * (font-src 'self' ผ่าน CSP ของ /tv โดยไม่ต้องเปิด Google) · preload: false = โหลดเฉพาะตอนสไลด์ใช้จริง
 * **ห้ามย้ายไปประกาศใน app/layout.tsx** (ดูเหตุผลใน src/lib/fonts-display.ts) — ใส่ slideFontClass เฉพาะหน้า /tv และตัวแก้ไข
 * ชื่อตัวแปรต้องตรงกับ fontVarName() ใน slide-render.pure.ts
 */
const opt = { subsets: ["thai", "latin"] as ("thai" | "latin")[], display: "swap" as const, preload: false };
const notoSans = Noto_Sans_Thai({ ...opt, variable: "--sf-noto-sans-thai" });
const notoSerif = Noto_Serif_Thai({ ...opt, variable: "--sf-noto-serif-thai" });
const sarabun = Sarabun({ ...opt, variable: "--sf-sarabun", weight: ["400", "500", "600", "700", "800"] });
const kanit = Kanit({ ...opt, variable: "--sf-kanit", weight: ["400", "500", "600", "700", "800"] });
const prompt = Prompt({ ...opt, variable: "--sf-prompt", weight: ["400", "500", "600", "700", "800"] });
const mitr = Mitr({ ...opt, variable: "--sf-mitr", weight: ["400", "500", "600", "700"] });

export const slideFontClass = [notoSans, notoSerif, sarabun, kanit, prompt, mitr].map((f) => f.variable).join(" ");
