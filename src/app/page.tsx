import type { Metadata, Viewport } from "next";
import Image from "next/image";
import Link from "next/link";
import "@/styles/nx-theme.css";
import "@/components/portal/nx-portal.css";
import { nxFontVars } from "@/styles/nx-fonts";
import { PortalField } from "@/components/portal/portal-field";
import { PortalClock, PortalGreeting } from "@/components/portal/portal-clock";

/**
 * หน้า Landing / System Portal — ให้ผู้ใช้เลือกเข้าระบบใดระบบหนึ่งใน 2 ระบบ
 * ธีมดาร์กมินิมอล (nx) แบบ B "หน้าปัดของวัน กับ แผนที่ของระบบ" — docs/mockups/landing-nx-minimal-b.html
 *
 * - เต็มจอสองซีก ซ้าย = SEMed Checkpoint (แอปอีกตัว คนละ deployment) · ขวา = SEMed Nexus (แอปนี้)
 * - ทั้งซีกเป็นลิงก์ ไม่ใช่แค่ปุ่ม — หน้านี้มีหน้าที่เดียวคือ "เลือก 1 ใน 2" เป้ากดจึงเต็มซีก
 *   ปุ่มข้างในเป็น <span> ที่หน้าตาเหมือนปุ่ม (ห้ามซ้อนลิงก์ในลิงก์)
 * - ภาพหลังและการขยายซีกตอนชี้อยู่ใน <PortalField /> (client) ที่เหลือเป็น server component
 * - มืดเสมอ ไม่ตามโหมดของแอป: ครอบด้วย .dark ให้ token ของ .nasx เป็นชุดมืด
 *   (ข้อยกเว้นของหน้านี้ รวมถึงสีครามของซีก Checkpoint — ดูหัวไฟล์ nx-portal.css)
 * - ไม่มีข้อความสถานะระบบ: หน้านี้ไม่ได้ต่อ health check อะไร และไม่มีทางรู้ว่า Checkpoint ขึ้นอยู่จริงไหม
 *   ถ้าจะแสดงสถานะสด ต้องต่อ health endpoint ก่อน
 */

export const metadata: Metadata = {
  title: "SEMed Inteligent System — เลือกระบบ",
  description:
    "เลือกเข้าใช้งาน: SEMed Checkpoint — ระบบตรวจเช็คอุปกรณ์ IT ประจำวัน หรือ SEMed Nexus — แพลตฟอร์มศูนย์รวมโครงสร้างพื้นฐานและการจัดการสินทรัพย์อัจฉริยะ",
};

/**
 * ต้องทับ themeColor ของ layout.tsx (ซึ่งตามธีมสว่าง/มืดของแอป) ไม่งั้นผู้ใช้ที่เลือกธีมสว่าง
 * จะเห็นแถบ URL บนมือถือเป็นสีขาวคร่อมหน้าจอดำ · ค่านี้ = --nx-bg โหมดมืด
 */
export const viewport: Viewport = {
  themeColor: "#060709",
};

const INSPECTION_URL = process.env.NEXT_PUBLIC_INSPECTION_URL ?? "https://semed-it-daily-check.vercel.app/";
const INVENTORY_URL = "/dashboard";

const ARROW = (
  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <line x1="5" y1="12" x2="19" y2="12" />
    <polyline points="12 5 19 12 12 19" />
  </svg>
);

/**
 * เนื้อหาในซีก · ข้อความ "กดเพื่อเข้าใช้งานระบบ" เขียนเหมือนกันสองซีกตามที่ผู้ใช้ขอ
 * ความต่างของพฤติกรรมจริง (ซีกซ้ายออกไปเว็บอื่น · ซีกขวาต้องล็อกอิน) บอกด้วยไอคอน
 * คำอธิบายของ Nexus ต้องตรงกับแท็กไลน์ที่ตกลงกันไว้ ห้ามแต่งใหม่ (ดู login-client.tsx)
 */
function SideBody({ name, lede, cta, noteIcon }: { name: string; lede: string; cta: string; noteIcon: React.ReactNode }) {
  return (
    <div className="nxlp-body nx-enter">
      <h2 className="nxlp-name" translate="no">
        <small>SEMed</small>
        <b>{name}</b>
      </h2>
      <p className="nxlp-lede">{lede}</p>
      <div className="nxlp-foot">
        <span className="nxlp-go">
          {cta}
          {ARROW}
        </span>
        <span className="nxlp-note">
          {noteIcon}
          กดเพื่อเข้าใช้งานระบบ
        </span>
      </div>
    </div>
  );
}

export default function Portal() {
  return (
    <div className={`dark ${nxFontVars}`}>
      <main className="nasx nxlp" data-on="">
        <i className="nxlp-seam" aria-hidden />
        <i className="nxlp-grain" aria-hidden />
        <PortalField />

        {/* h1 ต้องมาก่อน h2 ของแต่ละซีกใน DOM · ตำแหน่งบนจอกว้างไม่ขึ้นกับลำดับนี้ (position:absolute) */}
        <header className="nxlp-head">
          <Image src="/semed-nexus-badge.png" alt="" width={48} height={48} priority aria-hidden />
          <div>
            {/* สะกด "Inteligent" ตามแบรนด์เดิมของลูกค้า — ตั้งใจไม่แก้เป็น Intelligent */}
            <h1 translate="no">SEMed Inteligent System</h1>
            <p>
              <PortalGreeting /> เลือกระบบที่จะเข้าใช้งาน
            </p>
          </div>
        </header>
        <PortalClock />

        <a className="nxlp-half l" href={INSPECTION_URL} aria-label="เข้าสู่ระบบ SEMed Checkpoint">
          <SideBody
            name="Checkpoint"
            lede="ระบบตรวจเช็คระบบ IT ประจำวัน ครบทั้งห้องเซิร์ฟเวอร์ ฐานข้อมูล งานสำรองข้อมูล และขั้นตอนอนุมัติ"
            cta="เข้าสู่ระบบ Checkpoint"
            noteIcon={
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
                <path d="M15 3h6v6M10 14 21 3" />
              </svg>
            }
          />
        </a>

        <Link className="nxlp-half r" href={INVENTORY_URL} aria-label="เข้าสู่ระบบ SEMed Nexus">
          <SideBody
            name="Nexus"
            lede="แพลตฟอร์มศูนย์รวมโครงสร้างพื้นฐานและการจัดการสินทรัพย์อัจฉริยะ ครบทั้งอุปกรณ์ งานซ่อม จัดซื้อ และงบประมาณ"
            cta="เข้าสู่ระบบ Nexus"
            noteIcon={
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <rect x="4" y="10.5" width="16" height="10.5" rx="2" />
                <path d="M8 10.5V7a4 4 0 0 1 8 0v3.5" />
              </svg>
            }
          />
        </Link>
      </main>
    </div>
  );
}
