import { Orbitron, Chakra_Petch } from "next/font/google";

/**
 * ฟอนต์เฉพาะฉาก HUD/3D — **ห้ามย้ายกลับไปประกาศใน `app/layout.tsx`**
 *
 * `next/font` ใส่ `<link rel="preload" as="font">` ให้ทุกตระกูลที่ประกาศไว้ใน layout ซึ่งแปลว่า
 * *ทุกหน้า* ต้องโหลดฟอนต์พวกนี้ รวมถึงหน้า System Portal สาธารณะที่คนนอกเจอก่อนล็อกอิน
 * (วัดได้ตอน 2569-08-30: preload 18 ไฟล์ แต่หน้านั้นใช้จริงแค่ 3 ตระกูล)
 *
 * สองตระกูลนี้ใช้แค่ 2 ที่ ซึ่งอยู่หลังล็อกอินทั้งคู่:
 *   - `components/network/campus-3d/campus-3d-map.tsx` (ผังชั้น 3 มิติ)
 *   - `app/(main)/performance/board.css` (`--pb-fdisp`)
 * จึงประกาศไว้ที่นี่แล้วใส่คลาสตัวแปรเฉพาะจุดที่ใช้จริง
 */
export const orbitron = Orbitron({ variable: "--font-orbitron", subsets: ["latin"], weight: ["500", "700", "900"] });
export const chakraPetch = Chakra_Petch({ variable: "--font-chakra", subsets: ["latin", "thai"], weight: ["400", "500", "600", "700"] });

/** ใส่คลาสนี้บน element ที่ครอบจุดใช้งาน — ตัวแปร CSS ไหลลงลูกหลานตามปกติ */
export const displayFontVars = `${orbitron.variable} ${chakraPetch.variable}`;
