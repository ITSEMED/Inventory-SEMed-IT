import Link from "@/components/ui/link";
import type { CSSProperties } from "react";
import { ChevronRight } from "lucide-react";
import { PUBLIC_SERVICES, SERVICE_GROUPS } from "@/lib/public-services";
import { applyServiceHubOverride } from "@/lib/public-service-overrides";
import { getServiceHubOverrides } from "@/lib/public-service-overrides-server";
import { loadBusinessHours } from "@/lib/business-hours-server";
import { loadLeaveNotices } from "@/lib/service-leave-server";
import { LeaveNoticeBanner } from "@/components/service/leave-notice";
import { serviceHubHours } from "@/lib/service-hub-hours.pure";
import { nxFontVars } from "@/styles/nx-fonts";
import { CombinedTrackLookup } from "./combined-track-lookup";
import { MySentList } from "./my-sent-list";
import "@/styles/nx-theme.css";
import "./service-hub-nx.css";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "IT Services — Nexus",
  description: "แจ้งปัญหา แจ้งงานกราฟิก ขอเบิกอุปกรณ์ ขอยืมอุปกรณ์ ขอสิทธิ์ใช้งานระบบ หรือติดตามสถานะเรื่องที่แจ้งไว้ — ไม่ต้องเข้าสู่ระบบ",
};

const rv = (i: number) => ({ "--i": i }) as CSSProperties;
const HOURS_TONE = { open: "ok", break: "warn", closed: "" } as const;

/**
 * ทางเข้าเดียวสำหรับพนักงาน (QR อันเดียวแปะตามแผนก) — ธีม nx · ตัวย่อ nxhb-
 * แบบ: docs/mockups/service-hub-nx-minimal-b.html (แบบ B "ป้ายบริการ" ผู้ใช้อนุมัติ 2569-10-07)
 *
 * คนส่วนใหญ่แจ้งจากมือถือ และต้องแยกให้ออกในแวบเดียวว่าเรื่องของตัวเองคือป้ายไหน:
 *  - บริการจัดเป็น 3 กลุ่มตามสิ่งที่จะทำ (SERVICE_GROUPS) แต่ละบริการเป็นป้ายแยกใบ มีสีประจำบริการแบบหม่น
 *    (ข้อยกเว้นเรื่องสีของหน้านี้ ดู DESIGN.md §15) — repair/his/crm ยังแยกใบและลิงก์ `?stream=` ของตัวเอง
 *    เหตุผลเดิมอยู่ที่หัวไฟล์ public-services.ts (กันเรื่อง HIS/CRM หลุดเข้าคิว IT)
 *  - ช่องรหัสติดตามรวมทุกประเภท (CombinedTrackLookup) อยู่บนสุด จอแคบพับเป็นปุ่มแถวเดียว
 *  - ชื่อ/คำอธิบายของป้ายแก้ได้ที่ /settings/service-hub (override) ค่าที่ยังไม่แก้มาจาก public-services.ts
 *  - เวลาทำการมาจากค่าตั้งชุดเดียวกับนาฬิกา SLA (/settings/service-desk) คิดฝั่ง server ตอนเปิดหน้า
 */
export default async function ServicePortalPage() {
  const [overrides, hoursState] = await Promise.all([getServiceHubOverrides(), loadBusinessHours()]);
  const hours = serviceHubHours(new Date(), hoursState.config);
  // วันลาของผู้ให้บริการที่ติ๊กประกาศไว้ (แท็บวันลาของ /settings/service-desk) — ทุกช่องที่ลาวันนี้
  const notices = await loadLeaveNotices(hoursState.config);

  return (
    <div className={nxFontVars}>
      <div className="nasx nxhb-root">
        <div className="nxhb">
          <div className="nxhb-wrap">
            <div className="nxhb-brand nx-rv" style={rv(0)}>
              <b>IT Services</b>
              <span>ฝ่ายเทคโนโลยีสารสนเทศ</span>
            </div>

            <main className="nxhb-main">
              <div className="nxhb-lead">
                <header className="nxhb-head nx-rv" style={rv(1)}>
                  <h1>วันนี้ให้ฝ่าย IT ช่วยเรื่องอะไร</h1>
                  <p>เลือกเรื่อง กรอกแบบฟอร์ม แล้วรับรหัสติดตาม ไม่ต้องเข้าสู่ระบบ</p>
                </header>
                <LeaveNoticeBanner notices={notices} label={(n) => (n.streamCode === "it_support" ? "เจ้าหน้าที่ IT" : `ผู้ดูแล${n.streamName}`)} />
                <CombinedTrackLookup />
                <MySentList />
                {hours && (
                  <section className="nxhb-hours nx-rv" style={rv(3)} aria-label="เวลาทำการของฝ่าย IT">
                    <span className={`nxhb-st ${HOURS_TONE[hours.state]}`}>{hours.statusText}</span>
                    <p>{hours.scheduleText}</p>
                    {hours.noteText && <p className="dim">{hours.noteText}</p>}
                  </section>
                )}
              </div>

              <div className="nxhb-svc">
                {SERVICE_GROUPS.map((group, gi) => (
                  <section key={group.key} className="nxhb-grp nx-rv" style={rv(gi + 2)}>
                    <h2>
                      {group.title} <small>{group.hint}</small>
                    </h2>
                    <ul className="nxhb-list">
                      {group.services.map((key) => {
                        const s = applyServiceHubOverride(PUBLIC_SERVICES[key], overrides[key]);
                        const Icon = s.icon;
                        return (
                          <li key={s.key}>
                            <Link href={s.href} className="nxhb-row" data-s={s.key}>
                              <span className="nxhb-ic">
                                <Icon strokeWidth={1.9} aria-hidden="true" />
                              </span>
                              <span className="nxhb-tx">
                                <b>{s.hubTitle}</b>
                                <span>{s.hubDesc}</span>
                              </span>
                              <ChevronRight className="nxhb-ch" strokeWidth={2.2} aria-hidden="true" />
                            </Link>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                ))}
              </div>
            </main>

            <footer className="nxhb-foot nx-rv" style={rv(6)}>
              <span>ฝ่ายเทคโนโลยีสารสนเทศ · หน้านี้ไม่ต้องเข้าสู่ระบบ</span>
              <Link href="/login" prefetch={false}>เจ้าหน้าที่ IT เข้าสู่ระบบ</Link>
            </footer>
          </div>
        </div>
      </div>
    </div>
  );
}
