import type { Metadata, Viewport } from "next";
import type { CSSProperties, ReactNode } from "react";
import Link from "@/components/ui/link";
import "@/styles/nx-theme.css";
import "@/components/portal/nx-portal.css";
import { nxFontVars } from "@/styles/nx-fonts";
import { PortalWire } from "@/components/portal/portal-stage";
import { NEXUS_CORE_ICON, NEXUS_MAIN, NEXUS_SUB } from "@/components/portal/portal-net-data";
import { PortalDayRing, PortalGreeting } from "@/components/portal/portal-clock";

/**
 * หน้า Landing / System Portal — ให้ผู้ใช้เลือกเข้าระบบใดระบบหนึ่งใน 2 ระบบ
 * ธีมดาร์กมินิมอล (nx) แบบ F "หน้าต่างกระจกสองบานลอยในห้อง" — docs/mockups/landing-nx-minimal-f.html
 * บาน Nexus ปรับเป็นแบบ G (docs/mockups/landing-nx-minimal-g.html): ไอคอน ชิปกลาง ทิศของโมดูล และอนิเมชั่นชุดเดียวกับหน้าเข้าสู่ระบบ
 *
 * - แต่ละระบบเป็นหน้าต่างกระจกบานใหญ่ เอียงเข้าหากันในมิติ 3D · ซ้าย = SEMed Checkpoint (แอปอีกตัว คนละ deployment)
 *   ขวา = SEMed Nexus (แอปนี้) · ในบานคือตัวอย่างของสิ่งที่อยู่ข้างใน (วงแหวนของวัน + รอบตรวจ / แผนที่โมดูล)
 * - ทั้งบานเป็นลิงก์ ไม่ใช่แค่ปุ่ม — หน้านี้มีหน้าที่เดียวคือ "เลือก 1 ใน 2" · ปุ่มข้างในเป็น <span> (ห้ามซ้อนลิงก์ในลิงก์)
 * - ส่วนที่ขยับอยู่ใน client component: portal-stage.tsx (ชี้บาน เอียงตามเมาส์ เส้นแสง) และ portal-clock.tsx (คำทัก วงแหวนของวัน)
 *   ไม่มีนาฬิกามุมขวาบนแล้ว (ผู้ใช้สั่ง 2569-11-10 — ซ้ำกับเวลากลางวงแหวน)
 * - มืดเสมอ ไม่ตามโหมดของแอป: ครอบด้วย .dark ให้ token ของ .nasx เป็นชุดมืด (ข้อยกเว้นของหน้านี้ — ดูหัวไฟล์ nx-portal.css)
 * - ไม่มีข้อความสถานะระบบ: หน้านี้ไม่ได้ต่อ health check อะไร และไม่มีทางรู้ว่า Checkpoint ขึ้นอยู่จริงไหม
 *   รายการ 4 ข้อของ Checkpoint เป็นลำดับของรอบตรวจ ไม่ใช่ผลตรวจ จึงไม่มีเครื่องหมายถูก
 * - จอแคบ: ตัวอย่างอยู่เหนือชื่อระบบ ชื่อ "Nexus" จึงอยู่ใต้ขอบจอแรกที่ 360×686 — ผู้ใช้เลือกคงไว้แบบนี้ (2569-10-07)
 */

export const metadata: Metadata = {
  title: "Information Technology Portal — เลือกระบบ",
  description:
    "เลือกเข้าใช้งาน: Checkpoint — ระบบตรวจเช็คอุปกรณ์ IT ประจำวัน หรือ Nexus — แพลตฟอร์มศูนย์รวมโครงสร้างพื้นฐานและการจัดการสินทรัพย์อัจฉริยะ",
};

/**
 * ต้องทับ themeColor ของ layout.tsx (ซึ่งตามธีมสว่าง/มืดของแอป) ไม่งั้นผู้ใช้ที่เลือกธีมสว่าง
 * จะเห็นแถบ URL บนมือถือเป็นสีขาวคร่อมหน้าจอดำ · ค่านี้ = --nx-bg โหมดมืด
 */
export const viewport: Viewport = {
  themeColor: "#060709",
};

const INSPECTION_URL = process.env.NEXT_PUBLIC_INSPECTION_URL ?? "https://it-semed-daily-check.vercel.app/";
const INVENTORY_URL = "/dashboard";

/** ตัวแปร CSS ที่ส่งผ่าน style (--x/--y = ตำแหน่งเป็น % ของกล่องรูป · --n = ลำดับ) */
const vars = (v: Record<string, string | number>) => v as CSSProperties;

/** รอบตรวจของ Checkpoint ตามลำดับ · code = รหัสแบบฟอร์มจริง (FM-IT-04 ตรวจห้องเซิร์ฟเวอร์ประจำวัน · 05/06/07 สำรองข้อมูล) */
const CHECK_STEPS: { label: string; code?: string }[] = [
  { label: "ห้องเซิร์ฟเวอร์", code: "FM-IT-04" },
  { label: "ฐานข้อมูล" },
  { label: "สำรองข้อมูล", code: "FM-IT-05 / 06 / 07" },
  { label: "อนุมัติ" },
];

/** ไอคอนโมดูลชุดเดียวกับหน้าเข้าสู่ระบบ (ข้อความ SVG ด้านในเป็นค่าคงที่ในโค้ด — ดู login-network-data.ts) */
const MODULE_ICON = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeLinecap: "round", strokeLinejoin: "round" } as const;

const ARROW = (
  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <line x1="5" y1="12" x2="19" y2="12" />
    <polyline points="12 5 19 12 12 19" />
  </svg>
);

/**
 * ชื่อระบบ คำอธิบาย ปุ่ม · ข้อความ "กดเพื่อเข้าใช้งานระบบ" เขียนเหมือนกันสองบานตามที่ผู้ใช้ขอ
 * ความต่างของพฤติกรรมจริง (บานซ้ายออกไปเว็บอื่น · บานขวาต้องล็อกอิน) บอกด้วยไอคอน
 * คำอธิบายของ Nexus ต้องตรงกับแท็กไลน์ที่ตกลงกันไว้ ห้ามแต่งใหม่ (ดู login-client.tsx)
 */
/** logo = ใช้โลโก้แทนชื่อที่พิมพ์ (public/brand/) · "nexus" = .nx-wordmark ใน nx-theme.css · "checkpoint" = lockup ชุด R3 (.nxlp-cp ใน nx-portal.css, ผู้ใช้ให้ไฟล์มา 2569-11-10)
 *  ไม่มีคำว่า "SEMed" นำหน้าชื่อระบบทั้งสองบาน — ผู้ใช้เลือก 2569-11-04 (หัวหน้าจอบอกชื่อองค์กรอยู่แล้ว) */
function WinText({ name, lede, cta, noteIcon, logo }: { name: string; lede: string; cta: string; noteIcon: ReactNode; logo?: "nexus" | "checkpoint" }) {
  return (
    <div>
      <h2 className="nxlp-name" translate="no">
        {logo ? (
          <b className={logo === "nexus" ? "nx-wordmark" : "nxlp-cp"} role="img" aria-label={name} />
        ) : (
          <b>{name}</b>
        )}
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
      <div className="nasx nxlp" data-on="">
        <i className="nxlp-env" aria-hidden />
        <i className="nxlp-grain" aria-hidden />

        <header className="nxlp-head">
          {/* ไม่มีคำว่า SEMed / ชื่อโรงพยาบาลในหน้าเว็บ (ผู้ใช้สั่ง 2569-11-04) — สัญลักษณ์ X ชุดเดียวกับ favicon */}
          <span className="nx-mark" aria-hidden />
          <div>
            <h1 translate="no">Information Technology Portal</h1>
            <p>
              <PortalGreeting /> เลือกระบบที่จะเข้าใช้งาน
            </p>
          </div>
        </header>

        <main className="nxlp-stage nx-enter">
          <a className="nx-card nxlp-win l" href={INSPECTION_URL} aria-label="เข้าสู่ระบบ Checkpoint">
            <i className="nxlp-tex" aria-hidden />
            <i className="nxlp-refl" aria-hidden />
            <div className="nxlp-fig" aria-hidden>
              <div className="nxlp-day">
                <PortalDayRing />
                <ul className="nxlp-steps">
                  {CHECK_STEPS.map((s, i) => (
                    <li key={s.label} style={vars({ "--n": i })}>
                      {s.label}
                      {s.code && <code>{s.code}</code>}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
            <WinText
              name="Checkpoint"
              logo="checkpoint"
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

          <Link className="nx-card nxlp-win r" href={INVENTORY_URL} aria-label="เข้าสู่ระบบ Nexus">
            <PortalWire />
            <i className="nxlp-refl" aria-hidden />
            <div className="nxlp-fig" aria-hidden>
              <div className="nxlp-net">
                {/* ลำดับ element ในกล่องนี้ห้ามสลับ: portal-stage.tsx จับเส้นและโมดูลตามลำดับ (หลัก 4 แล้วย่อย 8 ของเส้น · ย่อย 8 แล้วหลัก 4 ของโมดูล) */}
                <svg className="nxlp-links" viewBox="0 0 100 100" preserveAspectRatio="none">
                  {NEXUS_MAIN.map((n) => (
                    <line key={n.label} x1="50" y1="50" x2={n.x} y2={n.y} />
                  ))}
                  {NEXUS_SUB.map((n) => (
                    <line key={n.label} className="s" x1={NEXUS_MAIN[n.parent].x} y1={NEXUS_MAIN[n.parent].y} x2={n.x} y2={n.y} />
                  ))}
                </svg>
                <canvas className="nxlp-flow" />
                {NEXUS_SUB.map((n) => (
                  <span key={n.label} className={`nxlp-nd s${n.lt ? " lt" : ""}`} style={vars({ "--x": `${n.x}%`, "--y": `${n.y}%` })}>
                    <i />
                    <span>{n.label}</span>
                  </span>
                ))}
                {NEXUS_MAIN.map((n) => (
                  <span key={n.label} className="nxlp-nd" style={vars({ "--x": `${n.x}%`, "--y": `${n.y}%` })}>
                    <i>
                      <svg {...MODULE_ICON} width="15" height="15" strokeWidth="1.5" dangerouslySetInnerHTML={{ __html: n.icon }} />
                    </i>
                    <span>{n.label}</span>
                  </span>
                ))}
                <i className="nxlp-hub">
                  <svg {...MODULE_ICON} width="19" height="19" strokeWidth="1.4" dangerouslySetInnerHTML={{ __html: NEXUS_CORE_ICON }} />
                </i>
              </div>
            </div>
            <WinText
              name="Nexus"
              logo="nexus"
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
          <i className="nxlp-floor nx-still" aria-hidden />
        </main>
      </div>
    </div>
  );
}
