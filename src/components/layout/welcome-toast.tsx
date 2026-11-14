"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "@/components/ui/link";
import "@/styles/nx-theme.css";
import "./nx-welcome.css";
import { nxFontVars } from "@/styles/nx-fonts";
import { getWelcomeCard } from "@/lib/actions/welcome";
import { TH_TIME_ZONE } from "@/lib/utils";
import type { MyWork, MyWorkIcon } from "@/lib/my-work.pure";

export type WelcomeCard = {
  name: string | null;
  jobTitle: string | null;
  department: string | null;
  email: string | null;
  permLabel: string;
  isAdmin: boolean;
  isActive: boolean;
  deviceCount: number;
  photoUrl: string | null;
};

function initials(name: string): string {
  const p = name.trim().split(/\s+/);
  return ((p[0]?.[0] ?? "") + (p[1]?.[0] ?? "")).toUpperCase() || "?";
}

const fmtHour = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hour12: false, timeZone: TH_TIME_ZONE });
function greetingNow(): string {
  const h = Number(fmtHour.format(new Date())) % 24;
  return h >= 5 && h < 12 ? "อรุณสวัสดิ์" : h >= 12 && h < 18 ? "สวัสดีตอนบ่าย" : "สวัสดีตอนค่ำ";
}

const ICON = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;
/** ไอคอนของกองงาน — เส้นบาง 1.3 ชุดเดียวกับหน้าเข้าสู่ระบบ */
const WORK_ICON: Record<MyWorkIcon, React.ReactNode> = {
  request: <><path d="M5 6.5h14v9.6h-7.4L8 19.6v-3.5H5z" /><path d="M9 11.3h6" /></>,
  pm: <><rect x="4.5" y="5.5" width="15" height="14" rx="2.6" /><path d="M4.5 10h15M8.5 3.5v3.2M15.5 3.5v3.2M9.4 14.7l1.8 1.8 3.5-3.5" /></>,
  approve: <><path d="M12 3.5 5 6.3v5.2c0 4.3 2.9 7.4 7 9 4.1-1.6 7-4.7 7-9V6.3z" /><path d="m9.3 12 1.9 1.9 3.6-3.7" /></>,
  design: <><path d="M4.5 18.5 15 8l3 3L7.5 21.5H4.5z" /><path d="m13 6 2-2 5 5-2 2" /></>,
};

/** เวลาที่การ์ดค้างไว้ก่อนปิดเอง (เฉพาะตอนไม่มีงานค้าง) — ต้องตรงกับ nxwc-drain ใน nx-welcome.css */
const AUTO_CLOSE_MS = 4300;
const LEAVE_MS = 380;

/**
 * การ์ดต้อนรับหลังล็อกอิน — ธีม nx · แบบที่อนุมัติ docs/mockups/welcome-nx-minimal.html (2569-10-07) · CSS: nx-welcome.css
 * ซ้าย = ยืนยันว่าเข้าระบบด้วยบัญชีไหน สิทธิ์อะไร · ขวา = งานที่รอผู้ใช้อยู่ แต่ละแถวกดไปหน้านั้นได้เลย
 *
 * ข้อมูลถูกดึง **หลัง** ผ่านเช็ค sessionStorage แล้วเท่านั้น (ไม่ใช่รับมาทาง prop จาก layout)
 * เพราะ layout รันใหม่ทุกครั้งที่เปลี่ยนหน้า การดึงไว้ก่อนจึงเสีย query ต่อการกดทุกครั้ง ทั้งที่ได้ใช้ครั้งเดียวตอนเพิ่งล็อกอิน
 *
 * การปิด: มีงานค้าง → อยู่จนกว่าจะกดเลือกงาน กดปุ่ม คลิกพื้นหลัง หรือกด Esc (4.3 วินาทีอ่านรายการไม่ทัน)
 *         ไม่มีงานค้าง → ปิดเองเมื่อเส้นนับเวลาหมด (ชี้หรือโฟกัสในการ์ดแล้วเส้นหยุด การ์ดจึงไม่ปิดใส่มือ)
 * ตามโหมดสว่าง/มืดของแอป (ต่างจากหน้า login ที่มืดเสมอ)
 */
export function WelcomeToast() {
  const [data, setData] = useState<{ card: WelcomeCard; work: MyWork | null; greeting: string } | null>(null);
  const [show, setShow] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);

  const dismiss = useCallback(() => {
    setLeaving(true);
    window.setTimeout(() => setShow(false), LEAVE_MS);
  }, []);

  useEffect(() => {
    if (sessionStorage.getItem("show_welcome") !== "1") return;
    sessionStorage.removeItem("show_welcome"); // แสดงครั้งเดียวต่อการล็อกอิน
    let alive = true;
    getWelcomeCard()
      .then((res) => {
        if (!alive || !res) return;
        setData({ ...res, greeting: greetingNow() });
        setShow(true);
      })
      .catch(() => { /* ไม่ขึ้นการ์ดก็ไม่กระทบการใช้งาน */ });
    return () => { alive = false; };
  }, []);

  const hasWork = (data?.work?.total ?? 0) > 0;

  useEffect(() => {
    if (!show) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") dismiss(); };
    document.addEventListener("keydown", onKey);
    // มีรายการให้อ่าน/กด → ย้ายโฟกัสเข้าการ์ด · ไม่มี → ไม่แตะโฟกัส (การ์ดจะปิดเอง)
    if (hasWork) cardRef.current?.focus({ preventScroll: true });
    // ผู้ที่ตั้งลดการเคลื่อนไหวไม่มีเส้นนับเวลา (CSS ซ่อน) จึงไม่มี animationend ให้ฟัง ใช้ตัวจับเวลาแทน
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timer = !hasWork && reduce ? window.setTimeout(dismiss, AUTO_CLOSE_MS) : 0;
    return () => {
      document.removeEventListener("keydown", onKey);
      window.clearTimeout(timer);
    };
  }, [show, hasWork, dismiss]);

  if (!show || !data) return null;
  const { card, work, greeting } = data;
  const displayName = card.name || "ผู้ใช้งาน";
  const subtitle = [card.jobTitle, card.department].filter(Boolean).join(" · ");

  return (
    <div className={nxFontVars}>
      <div
        className={`nasx nxwc${leaving ? " out" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="nxwc-name"
        onClick={(e) => { if (e.target === e.currentTarget) dismiss(); }}
      >
        <div ref={cardRef} tabIndex={-1} className="nx-card nxwc-card" style={{ outline: "none" }}>
          <i className="nxwc-edge" aria-hidden />

          <section className="nxwc-me">
            <div className={`nxwc-photo${card.photoUrl ? "" : " none"}`}>
              {card.photoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={card.photoUrl} alt="" />
              ) : (
                <div className="nxwc-ini" aria-hidden>{initials(displayName)}</div>
              )}
              <span className="nxwc-tag">
                <svg {...ICON} width="14" height="14" strokeWidth="1.5">{WORK_ICON.approve}</svg>
                {card.permLabel}
              </span>
            </div>
            <div className="nxwc-who">
              <p className="nxwc-hi">{greeting}</p>
              <h2 id="nxwc-name">{displayName}</h2>
              {subtitle && <p>{subtitle}</p>}
              {card.email && <p className="nxwc-mail" translate="no">{card.email}</p>}
            </div>
          </section>

          <section className="nxwc-work">
            {work && (
              <>
                <h3>
                  <span>งานที่รอคุณอยู่</span>
                  {hasWork && <b>{work.total} รายการ</b>}
                </h3>
                {hasWork ? (
                  <ul className="nxwc-list">
                    {work.rows.map((r) => (
                      <li key={r.key}>
                        <Link className={`nxwc-row${r.tone === "late" ? " late" : ""}`} href={r.href} onClick={dismiss}>
                          <i><svg {...ICON} width="19" height="19" strokeWidth="1.3">{WORK_ICON[r.icon]}</svg></i>
                          <span>
                            <b>{r.label}</b>
                            <small className={r.tone || undefined}>{r.note}</small>
                          </span>
                          <em>{r.count}</em>
                          <svg {...ICON} width="18" height="18" strokeWidth="1.8"><path d="m9 6 6 6-6 6" /></svg>
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="nxwc-none">
                    <svg {...ICON} width="20" height="20" strokeWidth="1.5"><circle cx="12" cy="12" r="8.5" /><path d="m8.6 12.2 2.3 2.3 4.5-4.7" /></svg>
                    ไม่มีงานที่มอบหมายให้คุณค้างอยู่
                  </p>
                )}
                {work.teamTotal > 0 && (
                  <Link className="nxwc-team" href="/today" onClick={dismiss}>
                    งานประจำวันของทีม {work.teamTotal} รายการ
                  </Link>
                )}
              </>
            )}
            <div className="nxwc-foot">
              <button type="button" className="nxwc-go" onClick={dismiss}>เข้าสู่ Dashboard</button>
              {!hasWork && (
                <div className="nxwc-timer" aria-hidden>
                  <i onAnimationEnd={dismiss} />
                </div>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
