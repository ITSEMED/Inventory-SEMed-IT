import { Geist, Geist_Mono } from "next/font/google";

// ฟอนต์ของธีมดาร์กมินิมอล (ADR 0025) — Geist มีน้ำหนัก 200 ที่ทำให้ตัวเลขใหญ่บางจริง
// (ฟอนต์ไทยของแอปบางสุดคือ 300) ภาษาไทยตกไป Noto Sans Thai ตาม font-family ของ .nasx
const geist = Geist({ variable: "--font-geist", subsets: ["latin"], weight: ["200", "300", "400", "500", "600"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"], weight: ["400", "500"] });

/** ใส่เป็น className ของกล่องที่ครอบ .nasx ในทุกหน้าที่ใช้ธีมนี้ (รวม loading.tsx) */
export const nxFontVars = `${geist.variable} ${geistMono.variable}`;

/** className ของหน้าต่าง (DialogContent) ที่เปิดจากหน้าธีมนี้ — ตัวแปรฟอนต์ + ธงให้ nx-theme.css ใช้ฟอนต์เดียวกับหน้า
 *  (หน้าต่างถูก portal ไปที่ body นอกกล่องที่ใส่ nxFontVars ไว้ จึงต้องส่งตัวแปรฟอนต์มาเอง) */
export const NX_DLG = `${nxFontVars} nx-dlg`;
