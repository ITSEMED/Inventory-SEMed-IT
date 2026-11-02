import { Kanit, Russo_One } from "next/font/google";
import { chakraPetch } from "@/lib/fonts-display";

// ฟอนต์จอเกมของ /performance (ตัวเอียงหนาของชื่อตัวละคร + ตัวเลขเลเวล) — ใช้เฉพาะหน้านี้ ไม่ใช่ฟอนต์ธีม nx
const kanit = Kanit({ variable: "--font-pb-name", subsets: ["thai", "latin"], style: "italic", weight: ["700", "800"], display: "swap" });
const russo = Russo_One({ variable: "--font-pb-num", subsets: ["latin"], weight: "400", display: "swap" });

/** ใส่เป็น className ของกล่องที่ครอบ .nxpb */
export const pbFontVars = `${kanit.variable} ${russo.variable} ${chakraPetch.variable}`;
