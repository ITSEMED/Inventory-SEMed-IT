"use client";

import { useSyncExternalStore } from "react";
import { TH_TIME_ZONE } from "@/lib/utils";

/**
 * ส่วนที่ผูกกับเวลาจริงของหน้าเลือกระบบ ( / ): นาฬิกาตัวเลข · คำทักตามช่วงเวลา · วงแหวนของวัน
 * (นาฬิกากับวงแหวนยกหน้าตามาจาก Dashboard)
 *
 * หน้านี้ถูก prerender เป็นหน้านิ่ง เวลาจึงต้องคิดฝั่ง client เท่านั้น (คิดฝั่ง server จะได้เวลาตอน build)
 * ใช้ useSyncExternalStore ให้ server กับรอบ hydrate แรกได้ค่า 0 ตรงกัน (แสดงขีดไว้ก่อน) แล้วค่อยเดินจริง
 * — ไม่ setState ใน effect และไม่มี hydration mismatch · เวลาเป็นเวลาไทยเสมอ ไม่ตามโซนของเครื่องผู้ใช้
 */

const fmtTime = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false, timeZone: TH_TIME_ZONE });
const fmtDate = new Intl.DateTimeFormat("th-TH", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: TH_TIME_ZONE });
const fmtShort = new Intl.DateTimeFormat("th-TH", { day: "numeric", month: "short", year: "numeric", timeZone: TH_TIME_ZONE });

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
  const hour = Number(h) % 24;
  return {
    hour,
    hm: `${h}:${m}`,
    ss: s,
    date: fmtDate.format(d),
    shortDate: fmtShort.format(d),
    /** สัดส่วนของวันที่ผ่านมาแล้ว 0–1 */
    frac: (hour * 3600 + Number(m) * 60 + Number(s)) / 86400,
  };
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

const RING_R = 82;
const RING_C = 2 * Math.PI * RING_R;

/**
 * วงแหวนของวันในบาน Checkpoint: ส่วนโค้ง = เวลาของวันที่ผ่านมาแล้ว (เที่ยงคืนอยู่บนสุด) ตรงกลางคือเวลาและวันที่จริง
 * เป็น "เวลาของวัน" ไม่ใช่ความคืบหน้าของงานตรวจ — หน้านี้ไม่รู้ว่า Checkpoint ตรวจไปถึงไหนแล้ว
 */
export function PortalDayRing() {
  const now = useThaiClock();
  return (
    <div className="nxlp-ring">
      <svg viewBox="0 0 200 200">
        <defs>
          <linearGradient id="nxlp-g" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#22d3ee" />
            <stop offset="1" stopColor="#818cf8" />
          </linearGradient>
        </defs>
        <circle className="tk" cx="100" cy="100" r="97" />
        <circle className="tr" cx="100" cy="100" r={RING_R} />
        <circle
          className="pg"
          cx="100"
          cy="100"
          r={RING_R}
          transform="rotate(-90 100 100)"
          strokeDasharray={RING_C.toFixed(1)}
          strokeDashoffset={(RING_C * (1 - (now?.frac ?? 0))).toFixed(1)}
        />
      </svg>
      <div className="nxlp-ring-c">
        <b>{now ? now.hm : "--:--"}</b>
        <span>{now ? now.shortDate : "วันนี้"}</span>
      </div>
    </div>
  );
}
