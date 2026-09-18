import type { Viewport } from "next";
import Image from "next/image";
import Link from "next/link";
import { Space_Grotesk, JetBrains_Mono } from "next/font/google";
import { PortalSpotlight } from "./portal-spotlight";
import {
  VelarisField,
  DAILY_PALETTE,
  INVENTORY_PALETTE,
  DAILY_MOTION,
  INVENTORY_MOTION,
} from "@/components/portal/velaris-field";

/**
 * หน้า Landing / System Portal — ให้ผู้ใช้เลือกเข้าระบบใดระบบหนึ่งใน 2 ระบบ
 * สร้างตาม design handoff "SEMed Inteligent System — Landing / System Portal" ทิศทาง 2a
 * (split-screen สองซีก ซ้าย = Daily อินดิโก/ไซแอน, ขวา = Inventory เขียวมรกต)
 * โทนสีของแต่ละซีก = สีจริงของระบบปลายทางที่มันเปิด — ตั้งใจให้ตรงกัน ห้ามสลับ
 *
 * ต่างจาก handoff ต้นฉบับ 3 เรื่อง (ตั้งใจ ไม่ใช่ทำตกหล่น):
 * 1) ตัด meteors ออกทั้งหมด และเลิกใช้ ambient loop ที่วิ่งตลอดเวลา — เหลือวงแสงหมุนรอบป้ายกลางจอ
 *    อันเดียว ส่วน ripple/shimmer ย้ายไปเล่นตอนชี้เมาส์/โฟกัสแทน (เกณฑ์ UX: อนิเมชันวนไม่จบควรใช้กับ
 *    ตัวบอกสถานะโหลดเท่านั้น ไม่ใช่ของประดับ และไม่ควรมีของขยับพร้อมกันเกิน 1-2 ชิ้นต่อหน้าจอ)
 * 2) ทั้งซีกเป็นลิงก์ ไม่ใช่แค่ปุ่ม CTA — หน้านี้มีหน้าที่เดียวคือ "เลือก 1 ใน 2" เป้ากดจึงควรเต็มซีก
 *    ปุ่ม CTA ข้างในเป็น <span> ที่หน้าตาเหมือนปุ่ม (ห้ามซ้อนลิงก์ในลิงก์)
 * 3) เนื้อหาจัดกลางแนวตั้ง แทนการดันปุ่มไปติดขอบล่างด้วย margin-top:auto ซึ่งทิ้งช่องว่างกลางซีก
 */

// ประกาศฟอนต์ในไฟล์นี้ ไม่ใช่ layout.tsx — ใช้แค่หน้านี้หน้าเดียว ไม่ต้องให้ทุกหน้าในระบบโหลดตาม
const display = Space_Grotesk({ subsets: ["latin"], weight: ["500", "600", "700"], variable: "--portal-display" });
const mono = JetBrains_Mono({ subsets: ["latin"], weight: ["400", "500", "700"], variable: "--portal-mono" });

export const metadata = {
  title: "SEMed Inteligent System — เลือกระบบ",
  description:
    "เลือกเข้าใช้งาน: SEMed Checkpoint — ระบบตรวจเช็คอุปกรณ์ IT ประจำวัน หรือ SEMed Nexus — แพลตฟอร์มศูนย์รวมโครงสร้างพื้นฐานและการจัดการสินทรัพย์อัจฉริยะ",
};

/**
 * หน้านี้เป็นสีเข้มเสมอ ไม่ตามธีมของระบบ — ต้องทับ themeColor ของ layout.tsx (ซึ่งเป็นสีธีม
 * Verdant Console สว่าง/มืด) ไม่งั้นผู้ใช้ที่เลือกธีมสว่างจะเห็นแถบ URL บนมือถือเป็นสีขาว
 * คร่อมหน้าจอดำสนิท ฟิลด์อื่น (viewportFit/initialScale) สืบทอดจาก layout.tsx ตามเดิม
 */
export const viewport: Viewport = {
  themeColor: "#04060a",
};

const INSPECTION_URL = process.env.NEXT_PUBLIC_INSPECTION_URL ?? "https://semed-it-daily-check.vercel.app/";
const INVENTORY_URL = "/dashboard";

/**
 * ค่าตั้งของชั้นพื้นหลัง Velaris — ค่าเดียวใช้ทั้ง 4 จุดที่วาง canvas (เวทีจอกว้าง 2 + ในตัวลิงก์
 * สำหรับจอแคบอีก 2) ตัวเลขมาจากการนั่งลากสไลเดอร์เทียบของจริงบนหน้าทดลอง ไม่ได้กะเอา
 *   speed 0.09 — ช้ากว่านี้ตาจับไม่ได้ว่ามีอะไรขยับ เร็วกว่านี้เริ่มแย่งความสนใจจากตัวหนังสือ
 *   intensity 1 — วัดคอนทราสต์ใต้บล็อกตัวหนังสือแล้วที่ระดับนี้ (ดูหมายเหตุใน velaris-field.tsx)
 * grain/vignette ปิดไว้ (ค่าเริ่มต้นของคอมโพเนนต์) เพราะหน้านี้มี .grain กับ .vignette ของตัวเองแล้ว
 */
const VELARIS = { speed: 0.09, intensity: 1 } as const;


const CSS = `
/* หน้านี้เป็นสีเข้มเสมอไม่ว่าผู้ใช้จะเลือกธีมไหน — ต้องบอก UA ด้วย ไม่งั้นคนที่เลือกธีมสว่างจะได้
   แถบเลื่อน/ตัวควบคุมของเบราว์เซอร์เป็นสีอ่อนคร่อมพื้นดำ
   ต้องใช้ !important เพราะ next-themes เขียน style="color-scheme: light" ลง <html> แบบ inline
   ซึ่งชนะทุก selector — มีแต่ประกาศ !important ของ author เท่านั้นที่ทับ inline style ปกติได้ */
:root:has(.portal){color-scheme:dark !important}

.portal{
  --font-display:var(--portal-display),var(--font-anuphan),system-ui,sans-serif;
  --font-mono:var(--portal-mono),var(--font-plex-mono),ui-monospace,monospace;
  --font-body:var(--font-anuphan),var(--font-noto-thai),system-ui,sans-serif;
  /* ขอบนอกกว้างกว่าขอบใน เพื่อดันก้อนข้อความสองฝั่งเข้าหากลางจอ
     (ของเดิมขอบนอก 56px แต่ช่องกลาง 388px = 1:7 สายตาต้องวิ่งไกลเกินไป ตอนนี้ ~1:2.3)
     ขอบในยังต้องมี ไม่งั้นข้อความไปนั่งทับเสาแสงกลางจอ */
  /* ที่ 1440px ตั้งใจให้ออกมาเป็น 90 | 545 | 220 | 495 | 90
     ขอบในสองฝั่งไม่เท่ากันโดยตั้งใจ เพราะคอลัมน์สองฝั่งกว้างไม่เท่ากัน (ดู --col-*)
     ซึ่งเป็นวิธีหักความเป็นกระจกเงาแบบที่ไม่ต้องขยับแนวตั้ง — ปุ่มสองฝั่งจึงยังอยู่ระดับเดียวกัน */
  --pad-out:clamp(24px,6.25vw,90px);
  --pad-in-d:clamp(20px,5.9vw,85px);
  --pad-in-i:clamp(20px,9.4vw,135px);
  /* สีตรงรอยต่อพอดี — ครึ่งทางระหว่างอินดิโก #6366f1 กับเขียวมรกต #10b981 ทั้งสองซีกต้องใช้ค่านี้
     ค่าเดียวกัน ไม่งั้นจะเห็นเป็นเส้นเปลี่ยนสีตรงกลางแทนที่จะกลืนกัน */
  --seam-glow:rgba(70,170,200,.34);
  position:relative;display:flex;min-height:100dvh;width:100%;overflow-x:hidden;
  /* isolation จำเป็น — กัน mix-blend-mode ของเสาแสงไปผสมกับอะไรที่อยู่นอกหน้านี้ */
  background:#04060a;font-family:var(--font-body);isolation:isolate;
}

/* ---- ซีก (เป็นลิงก์ทั้งซีก) ---- */
.half{
  position:relative;min-width:0;overflow:hidden;display:flex;flex-direction:column;
  text-decoration:none;
  /* flex-basis ต้องเป็น 50% + border-box ไม่ใช่ basis 0 — basis 0 จะกระจายพื้นที่ "หลังหัก padding"
     พอขอบในสองฝั่งไม่เท่ากัน (85 vs 135) แผงสีเลยกว้างไม่เท่ากันจริง ๆ (วัดได้ 695 vs 745) */
  box-sizing:border-box;flex:1 1 50%;
  /* ช่องบนต้องพ้นตัวหนังสือของป้ายพอร์ทัลเสมอ (~135px) จอเตี้ยจึงตั้งพื้นไว้ที่ 152px
     layout.tsx ตั้ง viewportFit:"cover" ไว้ = env(safe-area-inset-*) มีค่าจริงบนเครื่องที่มีรอยบาก
     ต้องบวกเข้าไปเอง ไม่งั้นเนื้อหามุดใต้รอยบาก/แถบล่างตอนถือแนวนอน */
  padding-block:calc(clamp(170px,19vh,186px) + env(safe-area-inset-top)) calc(clamp(40px,6vh,64px) + env(safe-area-inset-bottom));
  transition:filter .4s ease;
}
.half:focus-visible{outline:none}
.half-daily{padding-left:calc(var(--pad-out) + env(safe-area-inset-left));padding-right:var(--pad-in-d);
  background:#080c17}
.half-inv{padding-left:var(--pad-in-i);padding-right:calc(var(--pad-out) + env(safe-area-inset-right));
  background:#040b08;align-items:flex-end;text-align:right}

/* พื้นหลังไล่สีอยู่บนเลเยอร์แยก ไม่ใช่บนตัวซีกเอง — เพราะบนจอกว้างตัวซีกเป็นเลเยอร์เต็มจอ (1440)
   ถ้าเอา radial ไว้บนนั้น เปอร์เซ็นต์จะคำนวณจาก 1440 แทน 720 สีตรงรอยต่อจะไม่บรรจบกัน
   เห็นเป็นเส้นแข็งกลางจอ (เจอจริงตอนเปลี่ยนมาใช้ clip-path) — เลเยอร์นี้ตรึงกว้าง 50vw เท่าเดิมเสมอ
   ส่วนแถบที่โผล่เพิ่มตอนขยายจะเป็นสีพื้นเรียบของซีกนั้น ซึ่งมีเสาแสงพาดอยู่พอดี */
.art{position:absolute;inset:0;pointer-events:none}
/* ชั้น Velaris (WebGL) นั่งอยู่ "ข้างใน" .art ไม่ใช่แทนที่ — .art เป็นตัวที่ถือ width:65vw,
   การ anchor ซ้าย/ขวา และโดน mask ละลายรอยต่อของ .bg-daily/.bg-inv อยู่แล้ว วางไว้ข้างในจึงได้
   กลไกทั้งหมดนั้นฟรี ไม่ต้องเขียน layout ซ้ำ
   **ตั้งใจไม่ถอด background ของ .art ออก** — canvas ทึบแสงจึงบังมันไว้สนิทเวลาทำงานปกติ แต่ถ้า
   เครื่องไม่รองรับ WebGL / ปิด JS / context หมดโควตา ผู้ใช้จะเห็น gradient เดิมแทนที่จะเห็นจอดำ */
/* ⚠️ ต้องกำหนด height:100% ตรง ๆ ห้ามพึ่ง top:0;bottom:0 เหมือน element อื่นในหน้านี้
   <canvas> มี aspect-ratio ในตัวจาก attribute width/height (ค่าเริ่มต้น 300×150 = 2:1) พอ height
   เป็น auto มันจะคำนวณจากอัตราส่วนนั้นแทนที่จะยืดตามข้อจำกัด top/bottom — ผลคือ canvas สูงแค่
   ครึ่งหนึ่งของความกว้าง (วัดได้จริง 1440×720 บนจอ 900) เหลือพื้นล่างจอ 180px ที่ Velaris ไม่คลุม
   กลายเป็นเส้นแนวนอนพาดจอ เจอตอนไล่ตรวจ layout ไม่ใช่จากการมองด้วยตา */
.velaris{position:absolute;top:0;left:0;width:100%;height:100%;display:block;pointer-events:none}
.half-daily .art{background:radial-gradient(90% 80% at 30% 20%,rgba(99,102,241,.28),transparent 60%),linear-gradient(160deg,#0b1022,#070912)}
.bg-daily .art{background:radial-gradient(69% 80% at 23% 20%,rgba(99,102,241,.28),transparent 60%),linear-gradient(160deg,#0b1022,#070912)}
.half-inv .art{background:radial-gradient(90% 80% at 70% 25%,rgba(16,185,129,.24),transparent 60%),linear-gradient(200deg,#05130d,#040a08)}
.bg-inv .art{background:radial-gradient(69% 80% at 77% 25%,rgba(16,185,129,.24),transparent 60%),linear-gradient(200deg,#05130d,#040a08)}
/* กรอบโฟกัสคีย์บอร์ด — วาดเป็นเส้นในขอบซีก เพราะ outline ปกติจะถูก overflow:hidden กินไป */
.focus-frame{position:absolute;inset:0;z-index:5;pointer-events:none;opacity:0;border:2px solid;border-radius:2px}
.half:focus-visible .focus-frame{opacity:1}
.half-daily .focus-frame{border-color:#c7d2fe}
.half-inv .focus-frame{border-color:#a7f3d0}

/* ---- เสาแสงกลางจอ ----
   ไม่มีเส้นคั่นแล้ว สองซีกกลืนกันด้วยแสงแทน แต่ละซีกวาดครึ่งของตัวเองที่ขอบด้านใน
   แล้วไปบรรจบกันที่สีเดียวกัน (--seam-glow เขียวอมฟ้า = ครึ่งทางของม่วงกับเขียว)
   ผลคือไล่ ม่วง → เขียวอมฟ้า → เขียว ต่อเนื่องข้ามรอยต่อ โดยไม่มีขอบตัด
   mix-blend-mode:screen เพื่อให้เป็น "แสง" จริง ๆ (บวกความสว่างเข้ากับพื้นหลัง ไม่ใช่แผ่นสีทับ)
   หน้ากากแนวตั้ง: จางช่วงบน (ปล่อยให้ป้ายพอร์ทัลอ่านออก) สว่างสุดกลางจอ แล้วจางลงล่าง */
.bleed{position:absolute;top:0;bottom:0;width:clamp(150px,21vw,300px);pointer-events:none;
  mix-blend-mode:screen;
  -webkit-mask-image:linear-gradient(180deg,transparent 0,rgba(0,0,0,.28) 15%,#000 42%,#000 60%,rgba(0,0,0,.3) 88%,transparent 100%);
  mask-image:linear-gradient(180deg,transparent 0,rgba(0,0,0,.28) 15%,#000 42%,#000 60%,rgba(0,0,0,.3) 88%,transparent 100%)}
.half-daily .bleed{right:0;background:linear-gradient(90deg,transparent,rgba(99,102,241,.20) 46%,var(--seam-glow) 100%)}
.half-inv .bleed{left:0;background:linear-gradient(270deg,transparent,rgba(16,185,129,.18) 46%,var(--seam-glow) 100%)}

/* ---- พื้นผิว ---- */
/* ลายจุด (MagicUI Dot Pattern) — คนละชนิดกับลายวงจรฝั่งขวาโดยตั้งใจ ช่วยหักความเป็นกระจกเงา */
.dot-tex{position:absolute;inset:0;pointer-events:none;
  background-image:radial-gradient(rgba(129,140,248,.42) 1.1px,transparent 1.1px);
  background-size:24px 24px;
  -webkit-mask-image:radial-gradient(80% 70% at 30% 20%,#000,transparent 75%);
  mask-image:radial-gradient(80% 70% at 30% 20%,#000,transparent 75%)}
/* opacity .5 ทำให้จุดโหนด (#34d399 ทึบ) สว่างพอ ๆ กับตัวหนังสือที่ทับอยู่ วัดได้ 3.09:1 ตกเกณฑ์
   ลดเหลือ .38 คู่กับการเปลี่ยนสี eyebrow ให้อ่อนลง (ดู INVENTORY.eyebrowColor) */
.circuit{position:absolute;inset:0;width:100%;height:100%;opacity:.38;pointer-events:none;
  -webkit-mask-image:radial-gradient(85% 75% at 70% 30%,#000,transparent 78%);
  mask-image:radial-gradient(85% 75% at 70% 30%,#000,transparent 78%)}
/* เงาเข้มด้านล่างของแต่ละซีก — ดันสายตาขึ้นไปที่เนื้อหาและกันพื้นผิวลอยแข่งกับตัวหนังสือ */
.vignette{position:absolute;inset:0;pointer-events:none;
  background:linear-gradient(180deg,transparent 45%,rgba(2,4,8,.55) 100%)}

/* ไฟส่องตามเมาส์ — ตัวแปร --mx/--my เขียนโดย <PortalSpotlight> (client component)
   ค่าเริ่มต้นอยู่กลางซีก เผื่อ JS ยังไม่ทำงาน/ถูกปิด จะได้ไม่กระพริบไปมุมซ้ายบน */
.spot{position:absolute;inset:0;pointer-events:none;opacity:0;transition:opacity .4s ease;
  background:radial-gradient(340px circle at var(--mx,50%) var(--my,50%),var(--spot),transparent 72%)}
.half:hover .spot{opacity:1}
.portal:has(.half:hover) .stage .spot{opacity:1}
.half-daily .spot,.portal:has(.half-daily:hover) .stage .spot{--spot:rgba(150,160,255,.15)}
.half-inv .spot,.portal:has(.half-inv:hover) .stage .spot{--spot:rgba(80,235,180,.13)}
/* เครื่องจอสัมผัสไม่มีตัวชี้ให้ตาม แถม :hover ค้างได้หลังแตะ — ปิดไปเลย */
@media (hover:none){.spot{display:none}}

/* เนื้อฟิล์ม — gradient ล้วนดูเป็นพลาสติกเรียบเกินไป noise บาง ๆ ทำให้มีเนื้อ
   วางบนสุดแบบ fixed (เม็ดเกรนต้องไม่เลื่อนตามหน้า) วัดคอนทราสต์หลังใส่แล้วยังผ่านทุกจุด */
.grain{position:fixed;inset:0;z-index:6;pointer-events:none;opacity:.05;
  background-size:200px 200px;
  background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='200' height='200'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E")}

.bracket{position:absolute;width:26px;height:26px;opacity:.7;pointer-events:none;
  transition:transform .45s cubic-bezier(.22,.61,.36,1),opacity .45s ease}
.bracket-tl{top:24px;left:24px;border-top:2px solid #38bdf8;border-left:2px solid #38bdf8;transform-origin:top left}
.bracket-br{bottom:24px;right:24px;border-bottom:2px solid #34d399;border-right:2px solid #34d399;transform-origin:bottom right}
.half:hover .bracket{transform:scale(1.7);opacity:1}

/* ---- เนื้อหาในซีก ---- */
/* margin:auto ไม่ใช่ justify-content:center — ถ้าเนื้อหาสูงเกินกล่อง margin auto จะยุบเป็น 0
   (เนื้อหาเริ่มที่ขอบ padding พอดี) ส่วน center จะล้นขึ้นไปทับป้ายพอร์ทัลด้านบน */
.body{position:relative;z-index:1;display:flex;flex-direction:column;width:100%;margin-block:auto}
/* คอลัมน์สองฝั่งกว้างไม่เท่ากัน (545 / 495 ที่ 1440px) — หักสมมาตรโดยไม่ขยับแนวตั้ง */
.half-daily .body{max-width:545px}
.half-inv .body{max-width:495px;align-items:flex-end}

.eyebrow{display:flex;align-items:center;gap:10px;font:400 13px/1 var(--font-mono);letter-spacing:.24em}
.caret{width:9px;height:14px;flex:none}

.tile-wrap{position:relative;margin-top:40px;width:82px;height:82px;flex:none}
.ripple{position:absolute;top:50%;left:50%;width:82px;height:82px;border-radius:24px;
  transform:translate(-50%,-50%) scale(.55);opacity:0}
.half:hover .ripple,.half:focus-visible .ripple{animation:ripple 3.4s ease-out infinite}

/* เคยมีเลข 01/02 ตัวโตข้างไอคอน — ตัดออกแล้ว: ฝั่งซ้ายถูกคอลัมน์ตัดจนอ่านไม่ออกว่าเป็นเลข
   ฝั่งขวาจมอยู่หลังไอคอนกับลายวงจรจนกลายเป็นสัญญาณรบกวน ตั้งใจให้เป็นชั้นความลึกแต่ได้ความกำกวมแทน
   และหน้านี้ไม่ได้แบนแล้ว (มีเกรน เสาแสง พื้นผิวสองแบบ รอยต่อละลาย) จึงไม่ต้องพึ่งมัน */

.tile{position:relative;width:82px;height:82px;border-radius:22px;display:grid;place-items:center;
  transition:transform .45s cubic-bezier(.22,.61,.36,1)}
/* เอียงนิดตอนชี้ — ของแข็งที่ไม่ขยับเลยคือสิ่งที่ทำให้หน้าดูตาย */
.half:hover .tile{transform:translateY(-4px) rotate(-2.5deg)}
/* inset ด้านบนสว่าง + ด้านล่างมืด = มีแสงตกจากบน มีมวล ไม่ใช่แผ่นสีแบน */
.tile-daily{background:linear-gradient(150deg,#818cf8,#6366f1 60%,#4f46e5);
  box-shadow:0 14px 46px rgba(79,70,229,.5),inset 0 1.5px 0 rgba(255,255,255,.4),inset 0 -14px 26px rgba(23,16,74,.35)}
.tile-inv{background:rgba(16,185,129,.12);border:1px solid rgba(16,185,129,.4);
  box-shadow:0 0 40px rgba(16,185,129,.35),inset 0 1.5px 0 rgba(190,255,228,.16),inset 0 -14px 26px rgba(2,26,18,.4)}

.pill{align-self:flex-start;margin-top:32px;font:700 12px/1 var(--font-mono);letter-spacing:.16em;border-radius:999px;padding:8px 15px}
.half-inv .pill{align-self:flex-end}

/* หัวข้อสองบรรทัดคนละน้ำหนัก — ก้อนตัน 700 ขาวล้วนสองบรรทัดคือสิ่งที่ทำให้ดูแข็ง
   และสองซีก "สลับ" กัน (ซ้ายหนักบรรทัดบน ขวาหนักบรรทัดล่าง) เพื่อไม่ให้เป็นกระจกเงากันเป๊ะ */
.title{display:flex;flex-direction:column;margin:24px 0 16px;
  font-family:var(--font-display);font-size:clamp(32px,4vw,50px);line-height:1.12;letter-spacing:-.015em}
.t-strong{font-weight:700;color:#f8fafc}
.t-soft{font-weight:500;letter-spacing:.004em}
.half-daily .t-soft{color:#aeb8e0}
.half-inv .t-soft{color:#93c3ae}
/* "Checkpoint" (10 ตัวอักษร) ยาวเกือบสองเท่าของ "SEMed"/"Nexus" (5 ตัวอักษรทั้งคู่) — ถ้าปล่อยไซส์
   เท่ากันทั้งบล็อก หัวข้อฝั่ง Daily จะกว้างเกือบสองเท่าฝั่ง Nexus จริง (วัดแล้ว ~280px vs ~164px)
   ทำให้สองฝั่งดูไม่สมดุลกันตามที่ผู้ใช้ทัก — ลดเฉพาะคำยาวลงเหลือ ~72% ของฟอนต์หลัก หน่วย em (ไม่ใช่
   px คงที่) เพื่อให้สัดส่วนเท่าเดิมทุกขนาดจอโดยไม่ต้องเขียนซ้ำในทุก media query ที่ปรับขนาด .title */
.title-fit{font-size:.72em}

/* keep-all: ตัดบรรทัดเฉพาะตรงเว้นวรรคที่คนเขียนตั้งใจเว้นไว้เท่านั้น
   ค่าปกติปล่อยให้เบราว์เซอร์เดาขอบเขตคำไทยเอง ซึ่งพลาดกับคำทับศัพท์ที่ไม่มีในพจนานุกรม
   (เจอจริง: "แบบเรียลไทม์" ถูกตัดเป็น "แบบเรี | ยลไทม์" บนมือถือ) */
.lede{margin:0;font-size:17.5px;line-height:1.8;max-width:460px;text-wrap:pretty;word-break:keep-all}
.specs{margin-top:30px;font:400 11.5px/1.9 var(--font-mono);letter-spacing:.14em;text-transform:uppercase;max-width:460px}
/* เดิมมีเส้นคั่น 132px ลอยอยู่เหนือปุ่ม ทั้งที่ช่องว่างด้านบนทำหน้าที่นั้นอยู่แล้ว = ของตกแต่งที่
   แกล้งทำเป็นโครงสร้าง ตัดทิ้งแล้วเพิ่มช่องว่างแทน */
.foot{margin-top:52px}
/* ปุ่มเคยเป็นพิลล์มน radius 14 + เงาเรืองแสงฟุ้ง ซึ่งเป็นภาษา SaaS คนละชุดกับหน้าที่เป็นมอโนสเปซ
   วงเล็บมุม เส้นคม — เปลี่ยนเป็นขอบคมขึ้น มีเส้นขอบจริง แสงขอบบน และเงาสั้นแทนเงาฟุ้ง */
.cta{position:relative;overflow:hidden;display:inline-flex;align-items:center;gap:12px;
  font-family:var(--font-body);font-size:17px;padding:16px 28px;border-radius:8px;
  transition:transform .3s cubic-bezier(.22,.61,.36,1),box-shadow .3s cubic-bezier(.22,.61,.36,1)}
.half:hover .cta{transform:translateY(-2px)}
.cta-daily{background:linear-gradient(120deg,#5b5ef0,#818cf8);color:#fff;font-weight:600;
  border:1px solid rgba(199,210,254,.5);
  box-shadow:0 6px 18px rgba(23,20,74,.55),inset 0 1px 0 rgba(255,255,255,.3)}
.half-daily:hover .cta{box-shadow:0 10px 26px rgba(23,20,74,.7),inset 0 1px 0 rgba(255,255,255,.42)}
.cta-inv{background:linear-gradient(120deg,#059669,#34d399);color:#04120c;font-weight:700;
  border:1px solid rgba(167,243,208,.55);
  box-shadow:0 6px 18px rgba(2,32,22,.6),inset 0 1px 0 rgba(255,255,255,.3)}
.half-inv:hover .cta{box-shadow:0 10px 26px rgba(2,32,22,.75),inset 0 1px 0 rgba(255,255,255,.45)}
/* กวาดแสงครั้งเดียวตอนชี้เมาส์ ไม่ใช่วิ่งวนตลอดเวลา */
.shimmer{position:absolute;top:0;left:0;width:55%;height:100%;pointer-events:none;
  transform:translateX(-140%) skewX(-20deg)}
.half:hover .shimmer,.half:focus-visible .shimmer{animation:shimmerSweep 1.15s cubic-bezier(.4,0,.2,1)}
.cta-label{position:relative;display:inline-flex;align-items:center;gap:11px}
.cta-arrow{transition:transform .3s cubic-bezier(.22,.61,.36,1)}
.half:hover .cta-arrow{transform:translateX(5px)}

.status{margin-top:18px;font:400 12px/1 var(--font-mono);display:flex;align-items:center;gap:8px}
.half-inv .status{justify-content:flex-end}
.status svg{flex:none}

/* ---- ป้ายพอร์ทัลกลางจอ ---- */
.badge{position:absolute;top:0;left:50%;transform:translateX(-50%);z-index:4;
  display:flex;flex-direction:column;align-items:center;gap:11px;padding:24px 84px 30px;
  /* ไม่ต้องมีแผ่นมืดรองแล้ว — เสาแสงกลางจอถูกทำให้จางช่วงบนไว้ ป้ายจึงอยู่บนพื้นมืดอยู่แล้ว */
  text-align:center;pointer-events:none}
/* กลับมาใช้โลโก้จริงของบริษัท (public/semed-nexus-badge.png) ตามที่ตกลง — ที่ลองเปลี่ยนเป็น SVG
   วาดเองไปก่อนหน้านี้ผู้ใช้ดูแล้วไม่ชอบ (ให้เหตุผลว่า "ไม่สวย") ขอกลับไปใช้โลโก้เดิม แค่ (1) ขยายให้
   ใหญ่ขึ้น (2) ตัดแผ่นพื้นหลังสีดำ+กรอบเรืองแสงเดิมที่ล้อมรอบออก ให้โลโก้ (พื้นโปร่งใสอยู่แล้ว) ลอย
   อยู่บนพื้นหลังของหน้าตรง ๆ ไม่มีกรอบสี่เหลี่ยม/วงกลมทึบมาบังส่วนโปร่งใสของภาพ */
.badge-tile{position:relative;width:70px;height:70px}
/* ambient loop เดียวที่เหลือทั้งหน้า — เดิมเป็นเส้นสีขาวหมุนรอบกรอบสี่เหลี่ยมทึบ (เหมาะกับตอนมีแผ่น
   พื้นหลังสีดำ) พอตัดแผ่นพื้นหลังออกแล้วเส้นหมุนคมๆ จะลอยกลางอากาศแปลกๆ และแข่งกับรายละเอียด
   pixel-art ของโลโก้เอง เปลี่ยนเป็นแสงเรืองนวลๆ สองสี (อินดิโก+เขียวมรกต) เบลอ หายใจเข้าออกช้าๆ
   อยู่ข้างหลังโลโก้แทน — ยังสื่อ "จุดเชื่อม 2 ระบบ" เหมือนเดิม แต่เข้ากับตัวโลโก้จริงมากกว่า */
.beam{position:absolute;inset:-26px;border-radius:50%;pointer-events:none;
  background:radial-gradient(circle,rgba(129,140,248,.42) 0%,rgba(70,170,200,.32) 46%,rgba(52,211,153,.28) 72%,transparent 84%);
  filter:blur(15px);animation:badgeGlow 4.4s ease-in-out infinite}
.badge-face{position:absolute;inset:0;display:grid;place-items:center}
.badge-face img{width:100%;height:100%;object-fit:contain}
.badge-text{display:flex;flex-direction:column;align-items:center;gap:8px}
.wordmark{margin:0;font-family:var(--font-display);font-size:18px;font-weight:700;color:#f1f5f9;letter-spacing:.01em}
.sublabel{font:400 10.5px/1 var(--font-mono);letter-spacing:.3em;text-transform:uppercase;color:#7c8aa3}
.sub-narrow{display:none}

@keyframes badgeGlow{0%,100%{opacity:.55;transform:scale(.92)}50%{opacity:1;transform:scale(1.08)}}
@keyframes shimmerSweep{from{transform:translateX(-140%) skewX(-20deg)}to{transform:translateX(320%) skewX(-20deg)}}
@keyframes ripple{0%{transform:translate(-50%,-50%) scale(.55);opacity:.55}100%{transform:translate(-50%,-50%) scale(2.6);opacity:0}}
@keyframes riseIn{from{opacity:0;filter:blur(7px);transform:translateY(var(--rise,14px))}
  to{opacity:1;filter:blur(0);transform:none}}
/* ป้ายกลางจอต้องมี keyframe ของตัวเอง — มันจัดกึ่งกลางด้วย transform:translateX(-50%)
   ถ้าใช้ riseIn ร่วมกัน keyframe จะเขียนทับ transform ทั้งตัว ป้ายเลยกระโดดไปขวาครึ่งความกว้าง
   ตัวเอง (~194px) ตลอดที่อนิเมชันเล่น แล้วเด้งกลับมากลางตอนจบ (บั๊กที่ผู้ใช้เห็นตอน refresh) */
@keyframes badgeIn{from{opacity:0;filter:blur(7px);transform:translate(-50%,var(--rise,-14px))}
  to{opacity:1;filter:blur(0);transform:translateX(-50%)}}

/* เข้าหน้าครั้งเดียว — ของหนักขยับไกล ของเบาขยับสั้น และจังหวะหน่วงไม่เท่ากันทุกช่อง
   (เดิมทุกชิ้นขยับ 16px หน่วงห่าง .06s เป๊ะ = อ่านออกว่าเป็นเครื่องจักร) */
.body>*{animation:riseIn .68s cubic-bezier(.16,.84,.34,1) backwards}
.badge{--rise:-14px;animation:badgeIn .68s cubic-bezier(.16,.84,.34,1) .04s backwards}
.body>*:nth-child(1){--rise:10px;animation-delay:.14s}  /* eyebrow */
.body>*:nth-child(2){--rise:28px;animation-delay:.20s}  /* ไอคอน — หนักสุด ตกไกลสุด */
.body>*:nth-child(3){--rise:14px;animation-delay:.32s}  /* pill */
.body>*:nth-child(4){--rise:20px;animation-delay:.37s}  /* หัวข้อ */
.body>*:nth-child(5){--rise:12px;animation-delay:.44s}  /* คำอธิบาย */
.body>*:nth-child(6){--rise:10px;animation-delay:.50s}  /* บรรทัดสเปก */
.body>*:nth-child(7){--rise:16px;animation-delay:.60s}  /* ปุ่ม */
/* ซีกขวาตามหลังเล็กน้อย ตาจึงกวาดซ้าย→ขวา ไม่ใช่เห็นโผล่พร้อมกันสองข้าง */
.half-inv .body>*{animation-delay:calc(var(--d,0s) + .09s)}
.half-inv .body>*:nth-child(1){--d:.14s}
.half-inv .body>*:nth-child(2){--d:.20s}
.half-inv .body>*:nth-child(3){--d:.32s}
.half-inv .body>*:nth-child(4){--d:.37s}
.half-inv .body>*:nth-child(5){--d:.44s}
.half-inv .body>*:nth-child(6){--d:.50s}
.half-inv .body>*:nth-child(7){--d:.60s}

/* จอกว้างมาก: ให้ก้อนข้อความเกาะ "ขอบใน" แทนขอบนอก แล้วให้ --pad-in เป็นตัวคุมช่องกลาง
   ผลคือช่องกลางคงที่ ~270px ทุกความกว้าง ส่วนที่เกินไปกองอยู่ขอบนอก
   (ถ้าเกาะขอบนอกอย่างเดียว ช่องกลางจะโตไม่มีเพดาน — วัดได้ 1:17.5 ที่ 3440px) */
/* จอกว้างมาก (>=1600px): คอลัมน์ข้อความ+ตัวหนังสือโตขึ้นตามจอจริง ไม่ใช่ล็อกขนาดตายตัว
   เดิมทั้งคอลัมน์ (545/495px) และหัวข้อ (50px) ล็อกตายตัวมาตั้งแต่จอ 1440 — ที่ 1440 พอดีเป๊ะ
   (90+545+220+495+90=1440) แต่พ้นจากนั้นไปช่องว่างขอบนอกบวมไม่มีเพดาน วัดได้จริง:
   1920 = 310px/ข้าง, 2560 = 630px/ข้าง ในขณะที่ตัวหนังสือนิ่งอยู่ 50px เท่าเดิม — อ่านว่า
   "ตัวหนังสือเล็กไม่เต็มหน้า" ทั้งที่ column กว้างคงที่จริง
   สูตร: 545px ที่ 1600 (ต่อเนื่องกับกฎฐาน ไม่กระตุก) ไล่ขึ้นถึงเพดานที่ ~2200px แล้วหยุดโต
   (เพดานกันไม่ให้ตัวหนังสือใหญ่เทอะทะบนจอ ultra-wide 2560/3440) */
@media (min-width:1600px){
  .portal{--pad-in-d:105px;--pad-in-i:115px}
  .half-daily .body{margin-left:auto;max-width:clamp(545px,calc(545px + (100vw - 1600px) * .22),660px)}
  .half-inv .body{margin-right:auto;max-width:clamp(495px,calc(495px + (100vw - 1600px) * .22),610px)}
  .title{font-size:clamp(50px,calc(50px + (100vw - 1600px) * .0234),64px)}
  .lede{font-size:clamp(17.5px,calc(17.5px + (100vw - 1600px) * .00625),21px)}
  .tile-wrap{width:clamp(82px,calc(82px + (100vw - 1600px) * .04),106px);height:clamp(82px,calc(82px + (100vw - 1600px) * .04),106px)}
  .tile,.ripple{width:clamp(82px,calc(82px + (100vw - 1600px) * .04),106px);height:clamp(82px,calc(82px + (100vw - 1600px) * .04),106px)}
}


/* ---- ชี้ซีกไหน ซีกนั้นขยายมาบังอีกซีก (จอกว้างเท่านั้น) ----
   สองซีกไม่ได้วางข้างกันแบบ flex แล้ว แต่เป็น "เลเยอร์เต็มจอสองชั้นซ้อนกัน" ที่ถูกตัดด้วย clip-path
   ให้เห็นคนละฝั่ง เวลาขยายก็แค่ขยับเส้นตัด — ทำแบบนี้เพราะ:
     - ตำแหน่งเนื้อหาไม่เปลี่ยนเลย (ซ้ายเกาะขอบซ้าย ขวาเกาะขอบขวา อยู่แล้ว) จึงไม่ตัดบรรทัดใหม่
       = ไม่เกิด layout สักเฟรม ต่างจาก flex-grow ที่วัดได้ 66 ครั้งต่อการ hover 2 ที
     - ซีกที่ถูกบังไม่ต้องบีบข้อความให้เละ แค่จางหายไปใต้ม่าน
   ใช้หน่วย vw ทั้งเส้นตัดและเสาแสง เพื่อให้สองอย่างอ้างอิงฐานเดียวกันเสมอ
   ไม่มีอาการสั่นกลับไปกลับมา เพราะเส้นตัดวิ่ง "หนี" เคอร์เซอร์เสมอ (ชี้ซ้าย เส้นไป 65vw ซึ่งอยู่ขวามือ
   ของเคอร์เซอร์เสมอ) ช่วง 35-65vw จึงเป็น hysteresis ที่ซีกเดิมถือสิทธิ์ไว้ */
@media (min-width:901px){
  /* ทั้งรอยต่อ (mask), เสาแสง (transform) และขอบเขตการกด (clip-path) ต้องใช้จังหวะเดียวกันเป๊ะ
     ไม่งั้นจะเห็นสามอย่างวิ่งไม่พร้อมกัน — โค้งนี้ชะลอตัวยาว ๆ ตอนท้าย ไม่ใช่วิ่งเรียบ ๆ แบบเครื่องจักร */
  .portal{--split:50vw;--split-ease:.72s cubic-bezier(.16,.84,.34,1)}
  .half{position:absolute;inset:0;width:100%;flex:none;
    transition:clip-path var(--split-ease),filter .45s ease}
  /* ตัวซีกกว้างเต็มจอแล้ว ขอบในเดิมจึงไม่สร้างช่องกลางอีกต่อไป (ที่ 1024 คอลัมน์สองฝั่งทับกัน
     ที่ 2560 เนื้อหากระเด็นไปคนละที่) — ต้องดันขอบในให้ถึงกึ่งกลางจอก่อน แล้วค่อยบวกช่องกลางเดิม
     ผลลัพธ์: กล่องเนื้อหาได้ขนาดเท่าเดิมเป๊ะทุกความกว้าง เหมือนตอนที่ซีกยังกว้าง 50% */
  .half-daily{padding-right:calc(50vw + var(--pad-in-d))}
  .half-inv{padding-left:calc(50vw + var(--pad-in-i))}
  /* ตัวลิงก์ยังตัดด้วย clip-path เพื่อคุม "กดตรงไหนได้ระบบไหน" เท่านั้น — มองไม่เห็นแล้ว
     เพราะพื้นหลังย้ายไปเวทีที่ละลายเข้าหากัน และเนื้อหาไม่เคยเข้าใกล้รอยต่อ */
  .half-daily{clip-path:inset(0 calc(100% - var(--split)) 0 0);background:transparent}
  .half-inv{clip-path:inset(0 0 0 var(--split));background:transparent}
  /* ของตกแต่งชุดในตัวลิงก์ใช้เฉพาะจอแคบ จอกว้างใช้ชุดบนเวทีแทน */
  .half > .art,.half > .dot-tex,.half > .circuit,.half > .vignette,.half > .bleed,.half > .spot{display:none}

  .stage{position:absolute;inset:0;z-index:0;pointer-events:none;overflow:hidden}
  .bg{position:absolute;inset:0}
  /* 65vw = ความกว้างสูงสุดที่แผงขยายได้ ถ้าตรึงไว้ 50vw แถบที่โผล่ตอน hover จะเป็นสีพื้นเรียบ
     ไม่มีลายเลย (วัดได้ 288px ที่จอ 1920) อ่านเป็น "ครึ่งที่ยังไม่ได้ทำ" */
  .art,.dot-tex,.circuit{width:65vw}
  .bg-daily .art,.bg-daily .dot-tex{left:0;right:auto}
  .bg-inv .art,.bg-inv .circuit{left:auto;right:0}
  /* canvas ต้องกว้าง "เต็มจอ" ไม่ใช่ 65vw ตาม .art ที่มันอยู่ข้างใน
     เพราะตอนชี้เมาส์ รอยต่อวิ่งไปได้ถึง 65vw พอดี — ถ้า canvas กว้างแค่ 65vw มันจะหมดขอบตรงจุดนั้น
     กลายเป็นรอยตัดแข็ง ๆ จาก "ภาพทึบ" เป็น "ไม่มีอะไร" ก่อนที่ mask จะทันไล่จางเสร็จ
     (ตอนเป็น gradient จาง ๆ ปัญหานี้มองไม่เห็น พอเปลี่ยนเป็นภาพทึบเลยโผล่ชัด)
     กว้างเต็มจอแล้วให้ mask ของ .bg-* เป็นตัวตัดสินการจางฝ่ายเดียว จึงไม่มีขอบอื่นมาแข่ง
     ส่วนที่ล้นออกนอก .art ถูก .stage (overflow:hidden) ตัดให้พอดีจออยู่แล้ว */
  .bg-daily .velaris{left:0;right:auto;width:100vw}
  .bg-inv .velaris{left:auto;right:0;width:100vw}
  .bg-daily .dot-tex{
    -webkit-mask-image:radial-gradient(62% 70% at 23% 20%,#000,transparent 75%);
    mask-image:radial-gradient(62% 70% at 23% 20%,#000,transparent 75%)}
  .bg-inv .circuit{
    -webkit-mask-image:radial-gradient(65% 75% at 77% 30%,#000,transparent 78%);
    mask-image:radial-gradient(65% 75% at 77% 30%,#000,transparent 78%)}

  /* หัวใจของการแก้ "เส้นตรงเลื่อนดูแข็ง": ซีกขวาไม่ได้ถูกตัด แต่ถูก mask ให้ค่อย ๆ ปรากฏ
     ข้ามแถบกว้าง 130px จึงเป็นการละลายเข้าหากัน ไม่มีเส้นให้เห็น
     ใช้ mask-position (ซึ่ง transition ได้) ไม่ใช่ mask-image (ซึ่ง interpolate ไม่ได้) —
     ภาพ mask กว้าง 100vw วางเลื่อนไปมา แทนที่จะแก้ตำแหน่ง color stop ข้างใน */
  /* ฝั่งซ้ายต้องจางออกคู่กับฝั่งขวาที่จางเข้า ไม่งั้นมันจบแบบตัดตรงที่ 50vw แล้วเหลือรอยจาง ๆ
     (วัดได้ 27/765 ต่อพิกเซลที่ x=719) — ต้องใช้ mask สองชั้นบวกกัน เพราะชั้นเดียววางตำแหน่งได้
     แค่ "จากตรงนี้ไปทางขวา" ไม่มีทางทำให้ทึบทางซ้ายของตำแหน่งนั้นได้
       ชั้น A = แผ่นทึบคลุมทุกอย่างทางซ้ายของแถบ   ชั้น B = แถบไล่จาง 130px */
  /* ความกว้างของแถบไล่จางตรงรอยต่อ — กว้างขึ้นจาก 130px เดิมเป็น 320px ตั้งแต่ใส่ Velaris
     ของเดิมสองฝั่งเป็น gradient สีใกล้กันมาก 130px ก็พอกลบรอยแล้ว แต่ตอนนี้สองฝั่งเป็นลาย noise
     คนละชุดกันคนละทิศ (ตั้งใจให้ต่างกัน) การไล่จางสั้น ๆ จะอ่านเป็น "ขอบที่ลายเปลี่ยน" ทันที
     ต้องใช้ระยะยาวพอให้ตาไม่จับว่ามีเส้น
     --seam-half มีไว้ให้ mask-position จัดแถบนี้คร่อมรอยต่อพอดีกึ่งกลาง แก้ที่ --seam-fade ที่เดียวพอ */
  .portal{--seam-fade:320px;--seam-half:160px}
  .bg-daily{
    -webkit-mask-image:linear-gradient(#000,#000),linear-gradient(90deg,#000 0,transparent var(--seam-fade));
    mask-image:linear-gradient(#000,#000),linear-gradient(90deg,#000 0,transparent var(--seam-fade));
    -webkit-mask-size:100vw 100%,var(--seam-fade) 100%;mask-size:100vw 100%,var(--seam-fade) 100%;
    -webkit-mask-repeat:no-repeat,no-repeat;mask-repeat:no-repeat,no-repeat;
    -webkit-mask-position:calc(var(--split) - var(--seam-half) - 100vw) 0,calc(var(--split) - var(--seam-half)) 0;
    mask-position:calc(var(--split) - var(--seam-half) - 100vw) 0,calc(var(--split) - var(--seam-half)) 0;
    -webkit-mask-composite:source-over;mask-composite:add;
    transition:-webkit-mask-position var(--split-ease),mask-position var(--split-ease);
  }
  .bg-inv{
    -webkit-mask-image:linear-gradient(90deg,transparent 0,#000 var(--seam-fade));
    mask-image:linear-gradient(90deg,transparent 0,#000 var(--seam-fade));
    -webkit-mask-size:100vw 100%;mask-size:100vw 100%;
    -webkit-mask-repeat:no-repeat;mask-repeat:no-repeat;
    -webkit-mask-position:calc(var(--split) - var(--seam-half)) 0;mask-position:calc(var(--split) - var(--seam-half)) 0;
    transition:-webkit-mask-position var(--split-ease),mask-position var(--split-ease);
  }

  /* เสาแสงรวมเป็นชิ้นเดียวคร่อมรอยต่อ (เดิมเป็นครึ่งซ้าย+ครึ่งขวาคนละชิ้น) ขยับด้วย transform ล้วน
     ตอนกำลังเลื่อนจะสว่างขึ้นเพื่อกลบขอบและทำให้รู้สึกว่า "แสงพาไป" ไม่ใช่ "เส้นลาก" */
  .seam-glow{position:absolute;top:0;bottom:0;left:0;width:clamp(300px,42vw,600px);
    mix-blend-mode:screen;
    background:linear-gradient(90deg,transparent 0,rgba(99,102,241,.20) 23%,var(--seam-glow) 50%,rgba(16,185,129,.18) 77%,transparent 100%);
    -webkit-mask-image:linear-gradient(180deg,transparent 0,rgba(0,0,0,.28) 15%,#000 42%,#000 60%,rgba(0,0,0,.3) 88%,transparent 100%);
    mask-image:linear-gradient(180deg,transparent 0,rgba(0,0,0,.28) 15%,#000 42%,#000 60%,rgba(0,0,0,.3) 88%,transparent 100%);
    transform:translateX(calc(var(--split) - 50%));
    transition:transform var(--split-ease),opacity .45s ease}
  .portal:has(.half:hover) .seam-glow,.portal:has(.half:focus-visible) .seam-glow{opacity:.92}
  .seam-glow{opacity:.34}

  .stage .spot{position:absolute;inset:0;opacity:0;transition:opacity .4s ease;
    background:radial-gradient(340px circle at var(--mx,50%) var(--my,50%),var(--spot,transparent),transparent 72%)}

  .body{transition:opacity .45s ease,transform .55s cubic-bezier(.4,0,.2,1)}
}

@media (min-width:901px) and (hover:hover){
  .portal:has(.half-daily:hover),.portal:has(.half-daily:focus-visible){--split:65vw}
  .portal:has(.half-inv:hover),.portal:has(.half-inv:focus-visible){--split:35vw}
  .half:hover,.half:focus-visible{filter:brightness(1.06)}
  /* ซีกที่ถูกบัง: หรี่ลง + เนื้อหาจางหายพร้อมเลื่อนออกทางขอบนอกของตัวเอง */
  .portal:has(.half:hover) .half:not(:hover),
  .portal:has(.half:focus-visible) .half:not(:focus-visible){filter:brightness(.7) saturate(.8)}
  .portal:has(.half-inv:hover) .half-daily .body,
  .portal:has(.half-inv:focus-visible) .half-daily .body{opacity:.1;transform:translateX(-46px)}
  .portal:has(.half-daily:hover) .half-inv .body,
  .portal:has(.half-daily:focus-visible) .half-inv .body{opacity:.1;transform:translateX(46px)}
  /* ซีกที่ชนะเลื่อนเข้าหากลาง = ผลักกันจริง ๆ ไม่ใช่ฝั่งหนึ่งหายไปเฉย ๆ (transform ล้วน ไม่แตะ layout) */
  .portal:has(.half-daily:hover) .half-daily .body,
  .portal:has(.half-daily:focus-visible) .half-daily .body{transform:translateX(58px)}
  .portal:has(.half-inv:hover) .half-inv .body,
  .portal:has(.half-inv:focus-visible) .half-inv .body{transform:translateX(-58px)}
}

/* คอลัมน์สองฝั่งกว้างไม่เท่ากัน + ข้อความคนละความยาว = ตัดบรรทัดคนละจำนวน = ปุ่มสองฝั่งไม่ตรงกัน
   จองความสูงของสองบล็อกที่ยืดหดได้ ให้ทั้งสองฝั่งกินที่เท่ากันเสมอ ปุ่มจึงอยู่ระดับเดียวกันทุกความกว้าง
   (ตัวเลขมาจากการวัดจริง ไม่ได้กะเอา — ดูคอมเมนต์ผลวัดในสรุปงาน) */
/* จองความสูงคำอธิบายเท่าที่ "จำเป็นจริง" เท่านั้น — วัดแล้วพบว่าสองฝั่งตัดบรรทัดไม่เท่ากัน
   เฉพาะจอแคบกว่า 1120px (ซ้าย 2 / ขวา 3) ส่วนตั้งแต่ 1120px ขึ้นไปเป็น 2 บรรทัดเท่ากันทั้งคู่
   ของเดิมจอง 3 บรรทัดทุกความกว้าง = เปิดรูเปล่า ๆ 33px บนจอใหญ่ทั้งที่ไม่มีอะไรจะไปเติม */
@media (min-width:901px){
  .lede{min-height:calc(2.05 * 1.8em)}
}
@media (min-width:901px) and (max-width:1119px){
  .lede{min-height:calc(3.05 * 1.8em)}
}

/* จอเตี้ย (โน้ตบุ๊ก 1366x768 ฯลฯ) — ตัวอักษรที่โตขึ้นทำให้ต้องเลื่อนหน้า ย่อลงเฉพาะที่นี่ */
@media (min-width:901px) and (max-height:820px){
  .half{padding-block:calc(142px + env(safe-area-inset-top)) calc(32px + env(safe-area-inset-bottom))}
  .badge{padding:16px 84px 22px;gap:9px}
  .badge-tile{width:68px;height:68px}
  .wordmark{font-size:17px}
  .tile-wrap{margin-top:26px;width:70px;height:70px}
  .tile,.ripple{width:70px;height:70px}
  .pill{margin-top:22px}
  .title{font-size:clamp(30px,3vw,38px);margin:18px 0 12px}
  .lede{font-size:16px;line-height:1.7}
  .specs{margin-top:24px}
  .foot{margin-top:38px}
  .cta{font-size:16px;padding:14px 26px}
}

/* จอแคบ: วางซ้อนกันแนวตั้ง ป้ายพอร์ทัลยังปักอยู่บนสุด */
@media (max-width:900px){
  .portal{flex-direction:column}
  .stage{display:none}
  /* flex-basis:0 + overflow:hidden ในแนวตั้งจะบีบซีกละ 50dvh แล้วตัดเนื้อหาทิ้ง — ต้องสูงตามเนื้อหา */
  .half{flex:0 0 auto;min-height:auto;
    padding:38px calc(24px + env(safe-area-inset-right)) 36px calc(24px + env(safe-area-inset-left))}
  .half-daily{padding-top:calc(134px + env(safe-area-inset-top))}
  .half-inv{padding-bottom:calc(40px + env(safe-area-inset-bottom))}
  .half-inv{align-items:flex-start;text-align:left}
  /* เสาแสงหมุน 90° กลายเป็นแถบแสงแนวนอนคร่อมรอยต่อ (ซีกบนวาดครึ่งล่าง ซีกล่างวาดครึ่งบน) */
  .bleed{top:auto;bottom:0;left:0;right:0;width:auto;height:130px;
    -webkit-mask-image:linear-gradient(90deg,transparent,#000 18%,#000 82%,transparent);
    mask-image:linear-gradient(90deg,transparent,#000 18%,#000 82%,transparent)}
  .half-daily .bleed{background:linear-gradient(180deg,transparent,rgba(99,102,241,.18) 46%,var(--seam-glow) 100%)}
  .half-inv .bleed{top:0;bottom:auto;background:linear-gradient(0deg,transparent,rgba(16,185,129,.16) 46%,var(--seam-glow) 100%)}
  .half-daily .body,.half-inv .body{max-width:none}
  .half-inv .body{align-items:flex-start}
  .half-inv .pill{align-self:flex-start}
  /* ตัวอักษรโตขึ้นแล้วบนเดสก์ท็อป แต่บนมือถือถ้าเว้นระยะเท่ากันหน้าจะยาวเกินจำเป็น — บีบระยะลง
     โดยไม่ลดขนาดตัวอักษร (คำอธิบายยังคง 17.5px อ่านสบายบนมือถือ) */
  /* บีบทุกระยะเพื่อให้ "ตัวเลือกที่ 2" โผล่พ้นขอบจอ — วัดก่อนแก้: ซีกแรกสูง 761px ทำให้ซีกที่ 2
     เริ่มที่ y=761 ซึ่งบน iPhone SE (จอ 720) มองไม่เห็นเลยแม้แต่พิกเซลเดียว
     ผู้ใช้จึงสรุปได้ว่าหน้านี้มีระบบเดียว ซึ่งขัดกับหน้าที่เดียวของหน้านี้ */
  .tile-wrap{margin-top:20px;width:60px;height:60px}
  .tile,.ripple{width:60px;height:60px}
  .tile svg{width:30px;height:30px}
  .pill{margin-top:16px}
  .title{font-size:30px;margin:12px 0 10px}
  .lede{font-size:16.5px;line-height:1.65}
  .foot{margin-top:20px}
  .status{margin-top:14px}
  .cta{font-size:16px;padding:14px 26px}
  /* chips + เส้นคั่น = 90px ที่จำเป็นต้องแลกไป เป็นข้อมูลเสริม (แท็กฟีเจอร์) ไม่ใช่สิ่งที่ใช้ตัดสินใจ
     ส่วนคำอธิบายใต้หัวข้อเก็บไว้ เพราะบอกว่าระบบนั้นทำอะไร ซึ่งจำเป็นต่อการเลือก */
  .specs{display:none}
  .sub-wide{display:none}
  .sub-narrow{display:inline;font-family:var(--font-body);font-size:11.5px;letter-spacing:.02em;text-transform:none}
  .half-inv .status{justify-content:flex-start}
  .vignette{display:none}
  /* ป้ายพอร์ทัลกลายเป็นแถบแนวนอน — แนวตั้งจะสูงจนทับ eyebrow ของซีกบน
     เดิม background เป็น radial-gradient ผูกกับความกว้างของตัว .badge เอง ซึ่งบนมือถือ .badge
     ไม่มี width กำหนดไว้ (แค่ left:50%+translateX(-50%) จัดกึ่งกลาง) เลยหุบตัวพอดีเนื้อหา (~330px)
     — ผลคือเห็นเป็น "กล่องดำ" ทรงสี่เหลี่ยมลอยอยู่กลางจอ มีขอบซ้าย/ขวาชนกับลายพื้นหลังชัดเจน
     (ยืนยันจริงจากภาพหน้าจอมือถือของผู้ใช้) แก้โดยให้ .badge กว้างเต็มจอ (width:100%) แล้วเปลี่ยนเป็น
     linear-gradient ไล่จากบนลงล่างแทน — ไม่มีขอบซ้าย/ขวาให้เห็นอีกต่อไป อ่านเป็นวีเนียตกลมกลืนกับพื้น
     หลัง ไม่ใช่กล่องลอย */
  .badge{flex-direction:row;align-items:center;gap:14px;width:100%;
    padding:calc(26px + env(safe-area-inset-top)) 26px 34px;text-align:left;
    background:linear-gradient(180deg,rgba(4,6,10,.92) 0%,rgba(4,6,10,.62) 52%,transparent 100%)}
  .badge-tile{width:62px;height:62px;flex:none}
  /* บนมือถือระยะเหนือโลโก้แคบกว่าจอกว้าง แสงเรืองที่เบลอออกนอกกรอบ (.beam) จึงชนขอบบนสุดของหน้า
     (ซึ่งไม่มีอะไรให้ไล่เฉดต่อ) กลายเป็นเส้นตัดตรงๆ — ลดระยะเบลอ/บานลงเฉพาะจุดนี้ */
  .beam{inset:-15px;filter:blur(9px)}
  .badge-text{align-items:flex-start;gap:5px}
  .wordmark{font-size:16.5px;white-space:nowrap}
}

@media (prefers-reduced-motion:reduce){
  .portal *,.portal *::before,.portal *::after{animation:none !important;transition:none !important}
  /* ปิดการขยายซีกไปเลย ไม่ใช่แค่ตัด transition — ไม่งั้นจะกลายเป็นกระโดดทันที ซึ่งแย่กว่าเลื่อนนุ่ม ๆ
     สำหรับคนที่ขอลดการเคลื่อนไหว เหลือแค่หรี่/สว่างซึ่งไม่ใช่การเคลื่อนที่ */
  .portal:has(.half:hover),.portal:has(.half:focus-visible){--split:50vw !important}
  .body{opacity:1 !important;transform:none !important}
  .ripple,.shimmer{display:none}
}
`;

type Side = {
  key: "daily" | "inv";
  href: string;
  external: boolean;
  eyebrow: string;
  caret: boolean;
  pill: string;
  title: React.ReactNode;
  /** ชื่อระบบแบบข้อความล้วน สำหรับ aria-label ของลิงก์ทั้งซีก */
  label: string;
  lede: string;
  chips: string[];
  cta: string;
  /**
   * บอกว่ากดแล้วจะเจออะไร — **ไม่ใช่สถานะระบบ**
   * เดิมเขียนว่า "ALL SYSTEMS OK · UPTIME 99.98%" / "ONLINE" พร้อมจุดเขียวกะพริบ ทั้งที่เป็น
   * สตริงตายตัวในโค้ด ไม่ได้ต่อ health check อะไรเลย และระบบนี้ไม่มีทางรู้ว่า Daily Check
   * (คนละแอป คนละ deployment) ขึ้นอยู่จริงไหม — ทีม IT ที่เปิดหน้านี้ทุกเช้าแล้วเห็น
   * "ALL SYSTEMS OK" ตอนแอปปลายทางล่ม คือข้อมูลผิดที่อันตรายกว่าไม่มีข้อมูล
   * ถ้าจะเอาสถานะสดจริง ๆ ต้องต่อ health endpoint ก่อน แล้วค่อยเปลี่ยนช่องนี้เป็นค่าที่คำนวณได้
   */
  note: string;
  noteIcon: React.ReactNode;
  eyebrowColor: string;
  pillStyle: React.CSSProperties;
  ledeColor: string;
  /** สีบรรทัดสเปกใต้คำอธิบาย */
  specColor: string;
  /** สีข้อความบรรทัดล่าง — สว่างกว่าสเปกเดิม (#64748b/#5b8a77) ที่วัดแล้วไม่ผ่าน WCAG AA บนพื้นเข้ม */
  statusColor: string;
  rippleBorder: string;
};

const DAILY: Side = {
  key: "daily",
  href: INSPECTION_URL,
  external: true,
  // เปลี่ยนชื่อแบรนด์จาก "ตรวจระบบ IT ประจำวัน" (ไทยล้วน) เป็น "SEMed Checkpoint" (อังกฤษ)
  // ตามที่ผู้ใช้ขอ — ให้จับคู่กับฝั่ง Nexus ได้ (Checkpoint = จุดตรวจ ↔ Nexus = จุดเชื่อม) คำอื่น
  // ในการ์ดนี้ (eyebrow/pill/title) ปรับให้เดินตามแพทเทิร์นเดียวกับฝั่ง Nexus ทุกจุด: eyebrow/pill
  // ใช้แท็กไลน์เดียวกัน ("DAILY CHECK"), title แยก "SEMed" ออกจากชื่อสินค้าเป็น 2 บรรทัดเหมือนกัน
  // (แค่สลับว่าบรรทัดไหนหนัก ตามกติกาเดิมของไฟล์นี้ว่าสองฝั่งต้องไม่เป็นกระจกเงากันเป๊ะ)
  // ส่วน lede/cta ยังคงเป็นไทยเหมือนฝั่ง Nexus เอง (บรรทัดอธิบาย/ปุ่มของ Nexus ก็เป็นไทย ไม่ใช่อังกฤษ
  // ทั้งหมด) เพราะผู้ใช้งานหน้านี้คือพยาบาล/ธุรการทั้งโรงพยาบาล ไม่ใช่สายเทคทั้งหมด
  eyebrow: "SEMED CHECKPOINT // DAILY CHECK",
  caret: true,
  pill: "CHECKPOINT · DAILY CHECK",
  title: (<><span className="t-strong">SEMed</span><span className="t-soft title-fit">Checkpoint</span></>),
  label: "เข้าสู่ระบบ SEMed Checkpoint",
  lede: "ระบบตรวจเช็คระบบ IT ประจำวัน ครบทั้งห้องเซิร์ฟเวอร์ ฐานข้อมูล งานสำรองข้อมูล และขั้นตอนอนุมัติ",
  chips: ["Server Room", "Database", "Backup", "Approval"],
  cta: "เข้าสู่ระบบ Checkpoint",
  // ผู้ใช้ขอให้ข้อความบรรทัดนี้เขียนเหมือนกันทั้ง 2 ฝั่ง (เดิมต่างกันเพราะบอกพฤติกรรมจริงคนละแบบ —
  // ฝั่งนี้ออกจากหน้าไปเว็บอื่น ฝั่ง Nexus ต้อง login) แก้เป็นข้อความกลางที่ "จริงกับทั้งคู่" แทน
  // การก็อปข้อความอีกฝั่งมาใช้ตรงๆ (จะกลายเป็นเท็จ) ส่วนไอคอนยังคงต่างกันตามเดิม (ลิงก์ออก vs ล็อก)
  // เพราะไอคอนสื่อความต่างของพฤติกรรมจริงได้โดยไม่ต้องยืนยันด้วยคำเขียน
  note: "กดเพื่อเข้าใช้งานระบบ",
  noteIcon: (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
      <path d="M15 3h6v6M10 14 21 3" />
    </svg>
  ),
  // ฟ้าอ่อนขึ้นจาก #38bdf8 เดิม — พอเนื้อหาสั้นลงจากการเก็บกวาด eyebrow ถูกจัดกลางใหม่แล้วเลื่อนลง
  // ไปอยู่ในโซนที่แสงพื้นหลังสว่างกว่า วัดได้ 3.82:1 ตกเกณฑ์ (สีเดิมยังใช้กับวงเล็บมุมที่ขอบจอตามเดิม)
  // ทำแบบเดียวกับฝั่งขวาที่เปลี่ยนเป็นมิ้นต์อ่อนไปแล้วด้วยเหตุผลเดียวกัน
  eyebrowColor: "#7dd3fc",
  pillStyle: { color: "#a5b4fc", background: "rgba(129,140,248,.10)", border: "1px solid rgba(129,140,248,.30)" },
  ledeColor: "#9aa3bd",
  specColor: "#aab5e4",
  statusColor: "#8a97b0",
  rippleBorder: "1px solid rgba(129,140,248,.5)",
};

const INVENTORY: Side = {
  key: "inv",
  href: INVENTORY_URL,
  external: false,
  // เดิมชื่อ "ระบบคลังทรัพย์สิน IT" — เปลี่ยนแบรนด์เป็น "SEMed Nexus" แล้ว (ดู login-client.tsx)
  // เพราะระบบขยายเกินคำว่า "คลัง" ไปไกลมาก (ซ่อม/จัดซื้อ/งบประมาณ/KPI/HIS-CRM/IPAM/M365 ฯลฯ)
  // แท็กไลน์อังกฤษ/ไทยด้านล่างต้องตรงกับที่ตกลงกันไว้แล้วเป๊ะ ห้ามแต่งเองใหม่
  eyebrow: "SEMED NEXUS // UNIFIED PLATFORM",
  caret: false,
  pill: "NEXUS · UNIFIED PLATFORM",
  title: (<><span className="t-soft">SEMed</span><span className="t-strong">Nexus</span></>),
  label: "เข้าสู่ระบบ SEMed Nexus",
  lede: "แพลตฟอร์มศูนย์รวมโครงสร้างพื้นฐานและการจัดการสินทรัพย์อัจฉริยะ ครบทั้งอุปกรณ์ งานซ่อม จัดซื้อ และงบประมาณ",
  chips: ["Assets", "Service Desk", "Procurement", "Budget"],
  cta: "เข้าสู่ระบบ Nexus",
  // ข้อความเดียวกับฝั่ง Checkpoint ตามที่ผู้ใช้ขอ (ดูเหตุผลเต็มที่คอมเมนต์ของฝั่งนั้น) — ไอคอนล็อก
  // ยังคงอยู่เพื่อสื่อว่าต้อง login ก่อน (จริงตามที่ตรวจแล้ว: ขอ /dashboard โดยไม่ล็อกอินได้ 307
  // เด้งไป /login) โดยไม่ต้องพึ่งคำเขียนยืนยันซ้ำ
  note: "กดเพื่อเข้าใช้งานระบบ",
  noteIcon: (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="4" y="10.5" width="16" height="10.5" rx="2" />
      <path d="M8 10.5V7a4 4 0 0 1 8 0v3.5" />
    </svg>
  ),
  // มิ้นต์อ่อน ไม่ใช่ #34d399 เดิม — สีเดิมตรงกับจุดโหนดบนลายวงจรที่อยู่ข้างหลังพอดี ตัวหนังสือเลยจม
  // แถมยังทำให้ซีกนี้เป็นเขียวเฉดเดียวทั้งซีก เพิ่มเฉดอ่อนเข้ามาช่วยให้มีชั้นเชิงขึ้นด้วย
  eyebrowColor: "#9df0cd",
  pillStyle: { color: "#34d399", background: "rgba(16,185,129,.10)", border: "1px solid rgba(16,185,129,.30)" },
  ledeColor: "#8fb0a2",
  specColor: "#93cbb2",
  statusColor: "#7ba694",
  rippleBorder: "1px solid rgba(52,211,153,.5)",
};

const ARROW = (
  <svg className="cta-arrow" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <line x1="5" y1="12" x2="19" y2="12" />
    <polyline points="12 5 19 12 12 19" />
  </svg>
);

const DAILY_ICON = (
  <svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="#eef2ff" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <rect x="8" y="2" width="8" height="4" rx="1" />
    <path d="M9 4H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-3" />
    <path d="m9 14 2 2 4-4" />
  </svg>
);

const INVENTORY_ICON = (
  <svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="#34d399" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M21 8V16a2 2 0 0 1-1 1.73l-7 4a2 2 0 0 1-2 0l-7-4A2 2 0 0 1 3 16V8a2 2 0 0 1 1-1.73l7-4a2 2 0 0 1 2 0l7 4A2 2 0 0 1 21 8z" />
    <path d="m3.3 7 8.7 5 8.7-5" />
    <path d="M12 22V12" />
  </svg>
);

/** เนื้อหาในซีก — ลูกโดยตรงของ .body ทุกตัวคือหนึ่งจังหวะของอนิเมชันตอนเข้าหน้า (ดู nth-child ใน CSS) */
function SideBody({ side, icon }: { side: Side; icon: React.ReactNode }) {
  return (
    <div className="body">
      <div className="eyebrow" translate="no" style={{ color: side.eyebrowColor }}>
        {side.eyebrow}
        {side.caret && <span className="caret" aria-hidden style={{ background: side.eyebrowColor }} />}
      </div>

      <div className="tile-wrap">
        <span className="ripple" aria-hidden style={{ border: side.rippleBorder }} />
        <span className="ripple" aria-hidden style={{ border: side.rippleBorder, animationDelay: "1.7s" }} />
        <div className={`tile tile-${side.key}`}>{icon}</div>
      </div>

      <span className="pill" translate="no" style={side.pillStyle}>{side.pill}</span>
      <h2 className="title">{side.title}</h2>
      <p className="lede" style={{ color: side.ledeColor }}>{side.lede}</p>

      {/* บรรทัดเดียวแบบสเปก ไม่ใช่ 4 กล่องขนาดเท่ากันเรียงกัน — กล่องทั้งสี่ไม่มีลำดับความสำคัญ
          ระหว่างกันเลย เลยอ่านเป็นแท็กที่ไม่มีหน้าที่ พอเป็นบรรทัดมอโนคั่นจุดมันเข้าชุดกับ eyebrow
          และบรรทัดล่างสุด กลายเป็นภาษาเดียวกันทั้งซีก */}
      <div className="specs" style={{ color: side.specColor }}>{side.chips.join("  ·  ")}</div>

      <div className="foot">
        {/* เป็น span ไม่ใช่ปุ่ม/ลิงก์ — ตัวลิงก์จริงคือทั้งซีก ห้ามซ้อน interactive ในลิงก์ */}
        <span className={`cta cta-${side.key}`}>
          <span
            className="shimmer"
            aria-hidden
            style={{ background: `linear-gradient(90deg,transparent,rgba(255,255,255,${side.key === "daily" ? 0.55 : 0.6}),transparent)` }}
          />
          <span className="cta-label">{side.cta}{ARROW}</span>
        </span>
        <div className="status" style={{ color: side.statusColor }}>
          {side.noteIcon}
          {side.note}
        </div>
      </div>
    </div>
  );
}

export default function Portal() {
  return (
    <main className={`portal ${display.variable} ${mono.variable}`}>
      <style dangerouslySetInnerHTML={{ __html: CSS }} />

      {/* ---------- ป้ายพอร์ทัลกลางจอ (คร่อมทั้งสองซีก) ----------
          วางเป็นก้อนแรกใน DOM เพราะ h1 ต้องมาก่อน h2 ของแต่ละซีก
          ตำแหน่งบนจอไม่ขึ้นกับลำดับนี้ (position:absolute) */}
      <div className="badge">
        <div className="badge-tile">
          <span className="beam" aria-hidden />
          <div className="badge-face">
            <Image src="/semed-nexus-badge.png" alt="" width={70} height={70} priority aria-hidden />
          </div>
        </div>
        <div className="badge-text">
          {/* สะกด "Inteligent" ตามแบรนด์เดิมของลูกค้า — ตั้งใจไม่แก้เป็น Intelligent */}
          <h1 className="wordmark" translate="no">SEMed Inteligent System</h1>
          <div className="sublabel">
            <span className="sub-wide">Select System</span>
            {/* บนมือถือซีกที่ 2 อยู่ใต้ขอบจอ ต้องบอกตรง ๆ ว่ามีกี่ตัวเลือก ไม่งั้นผู้ใช้สรุปว่ามีระบบเดียว */}
            <span className="sub-narrow">เลือก 1 จาก 2 ระบบ · เลื่อนลง</span>
          </div>
        </div>
      </div>

      {/* ---------- เวทีพื้นหลัง (เฉพาะจอกว้าง) ----------
          พื้นหลังของสองซีกอยู่ที่นี่ ไม่ได้อยู่ในตัวลิงก์ เพราะรอยต่อต้องเป็น "สองภาพละลายเข้าหากัน"
          ไม่ใช่ "ม่านตัด" — clip-path ให้ขอบคมเป๊ะ 100% เลยเห็นเป็นเส้นตรงเลื่อน ส่วนตัวลิงก์ยังใช้
          clip-path ต่อไปเพื่อคุมว่ากดตรงไหนได้ระบบไหน (มองไม่เห็นเพราะเนื้อหาไม่เคยเข้าใกล้รอยต่อ) */}
      <div className="stage" aria-hidden>
        <div className="bg bg-daily">
          <div className="art">
            <VelarisField className="velaris" palette={DAILY_PALETTE} motion={DAILY_MOTION} {...VELARIS} />
          </div>
          <div className="dot-tex" />
        </div>
        <div className="bg bg-inv">
          <div className="art">
            <VelarisField className="velaris" palette={INVENTORY_PALETTE} motion={INVENTORY_MOTION} {...VELARIS} />
          </div>
          <svg className="circuit" viewBox="0 0 720 900" fill="none" preserveAspectRatio="xMidYMid slice">
            <g stroke="#10b981" strokeWidth="1" opacity="0.55">
              <path d="M720 140 H520 V320 H340 V120 H120 V300" />
              <path d="M720 460 H600 V680 H380 V520 H200 V720 H60" />
              <path d="M520 320 V680" /><path d="M340 120 V520" /><path d="M600 460 V240 H720" />
            </g>
            <g fill="#34d399">
              <circle cx="520" cy="140" r="3.5" /><circle cx="340" cy="320" r="3.5" /><circle cx="120" cy="300" r="3" />
              <circle cx="600" cy="460" r="3.5" /><circle cx="380" cy="680" r="3" /><circle cx="200" cy="520" r="3" />
              <circle cx="520" cy="320" r="4.5" /><circle cx="600" cy="240" r="4" />
            </g>
          </svg>
        </div>
        {/* เงาล่างชั้นเดียวคลุมทั้งเวที — ถ้าใส่ไว้ในทั้งสอง bg มันจะซ้อนกันในฝั่งที่ bg-inv ทับอยู่
            ทำให้มุมล่างขวาเข้มกว่ามุมล่างซ้ายทั้งที่ควรเท่ากัน */}
        <div className="vignette" />
        <div className="seam-glow" />
        <div className="spot" />
      </div>

      {/* ---------- ซีกซ้าย: ระบบตรวจ IT ประจำวัน (ลิงก์ทั้งซีก) ---------- */}
      <a className="half half-daily" href={DAILY.href} aria-label={DAILY.label}>
        <div className="art" aria-hidden>
          <VelarisField className="velaris" palette={DAILY_PALETTE} motion={DAILY_MOTION} {...VELARIS} />
        </div>
        <div className="dot-tex" aria-hidden />
        <div className="vignette" aria-hidden />
        <div className="spot" aria-hidden />
        <div className="bleed" aria-hidden />
        <div className="bracket bracket-tl" aria-hidden />
        <SideBody side={DAILY} icon={DAILY_ICON} />
        <span className="focus-frame" aria-hidden />
      </a>

      {/* ---------- ซีกขวา: ระบบคลังทรัพย์สิน IT (ลิงก์ทั้งซีก) ---------- */}
      <Link className="half half-inv" href={INVENTORY.href} aria-label={INVENTORY.label}>
        <div className="art" aria-hidden>
          <VelarisField className="velaris" palette={INVENTORY_PALETTE} motion={INVENTORY_MOTION} {...VELARIS} />
        </div>
        <svg className="circuit" viewBox="0 0 720 900" fill="none" preserveAspectRatio="xMidYMid slice" aria-hidden>
          <g stroke="#10b981" strokeWidth="1" opacity="0.55">
            <path d="M720 140 H520 V320 H340 V120 H120 V300" />
            <path d="M720 460 H600 V680 H380 V520 H200 V720 H60" />
            <path d="M520 320 V680" />
            <path d="M340 120 V520" />
            <path d="M600 460 V240 H720" />
          </g>
          <g fill="#34d399">
            <circle cx="520" cy="140" r="3.5" />
            <circle cx="340" cy="320" r="3.5" />
            <circle cx="120" cy="300" r="3" />
            <circle cx="600" cy="460" r="3.5" />
            <circle cx="380" cy="680" r="3" />
            <circle cx="200" cy="520" r="3" />
            <circle cx="520" cy="320" r="4.5" />
            <circle cx="600" cy="240" r="4" />
          </g>
        </svg>
        <div className="vignette" aria-hidden />
        <div className="spot" aria-hidden />
        <div className="bleed" aria-hidden />
        <div className="bracket bracket-br" aria-hidden />
        <SideBody side={INVENTORY} icon={INVENTORY_ICON} />
        <span className="focus-frame" aria-hidden />
      </Link>
      <div className="grain" aria-hidden />
      <PortalSpotlight />
    </main>
  );
}
