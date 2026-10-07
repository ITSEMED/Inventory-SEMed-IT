"use client";

import { useSyncExternalStore } from "react";
import { TH_TIME_ZONE } from "@/lib/utils";

/**
 * นาฬิกาตัวเลข + คำทักตามช่วงเวลา ของหน้าเลือกระบบ ( / ) — หน้าตาเดียวกับนาฬิกามุมขวาบนของ Dashboard
 *
 * หน้านี้ถูก prerender เป็นหน้านิ่ง เวลาจึงต้องคิดฝั่ง client เท่านั้น (คิดฝั่ง server จะได้เวลาตอน build)
 * ใช้ useSyncExternalStore ให้ server กับรอบ hydrate แรกได้ค่า 0 ตรงกัน (แสดงขีดไว้ก่อน) แล้วค่อยเดินจริง
 * — ไม่ setState ใน effect และไม่มี hydration mismatch · เวลาเป็นเวลาไทยเสมอ ไม่ตามโซนของเครื่องผู้ใช้
 */

const fmtTime = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false, timeZone: TH_TIME_ZONE });
const fmtDate = new Intl.DateTimeFormat("th-TH", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: TH_TIME_ZONE });

function subscribe(onTick: () => void) {
  const id = window.setInterval(onTick, 1000);
  return () => window.clearInterval(id);
}
const getSecond = () => Math.floor(Date.now() / 1000);
const getServerSecond = () => 0;

function useThaiClock() {
  const sec = useSyncExternalStore(subscribe, getSecond, getServerSecond);
  if (sec === 0) return null;
  const d = new Date(sec * 1000);
  const [h, m, s] = fmtTime.format(d).split(":");
  return { hour: Number(h) % 24, hm: `${h}:${m}`, ss: s, date: fmtDate.format(d) };
}

export function PortalClock() {
  const now = useThaiClock();
  return (
    <div className="nxlp-clock" aria-hidden>
      <span className="nxlp-time">
        {now ? now.hm : "--:--"}
        <i>:{now ? now.ss : "--"}</i>
      </span>
      <span className="nxlp-date">{now?.date}</span>
    </div>
  );
}

/** "อรุณสวัสดิ์" 05–11 · "สวัสดีตอนบ่าย" 12–17 · "สวัสดีตอนค่ำ" ที่เหลือ — ก่อนรู้เวลาแสดง "สวัสดี" */
export function PortalGreeting() {
  const now = useThaiClock();
  const h = now?.hour;
  const text = h === undefined ? "สวัสดี" : h >= 5 && h < 12 ? "อรุณสวัสดิ์" : h >= 12 && h < 18 ? "สวัสดีตอนบ่าย" : "สวัสดีตอนค่ำ";
  return <b>{text}</b>;
}
