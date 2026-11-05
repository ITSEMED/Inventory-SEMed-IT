"use client";

import * as React from "react";
import {
  type BusinessHoursConfig,
  type BusinessHoursDto,
  DEFAULT_BUSINESS_HOURS,
  makeBusinessHours,
} from "@/lib/business-hours";

/**
 * ส่งค่าตั้ง "เวลาทำการ + วันหยุดองค์กร" จาก server ลงมาให้คอมโพเนนต์ฝั่ง client ใช้ร่วมกัน
 *
 * ทำไมต้องมี: แถบ SLA บนบอร์ดคำร้องคำนวณ "เหลืออีกกี่ชั่วโมง" ฝั่ง client (เดินนาฬิกาทุก 60 วิ)
 * ถ้าฝั่ง client ยังนับ 24 ชม. ขณะที่ฝั่ง server (เส้นตาย + KPI) นับเวลาทำการ ตัวเลขสองฝั่งจะขัดกัน
 * เช่นตอน 18:00 แถบจะบอก "เหลือ 30 นาที" ทั้งที่งานจริงเริ่มนับต่อ 08:00 วันรุ่งขึ้น
 *
 * `Set` ส่งข้าม server→client boundary ไม่ได้ จึงส่งวันหยุดเป็น string[] แล้วประกอบเป็น config ที่นี่
 */


const BusinessHoursContext = React.createContext<BusinessHoursConfig | null>(null);

export function BusinessHoursProvider({
  value,
  children,
}: {
  value: BusinessHoursDto;
  children: React.ReactNode;
}) {
  // ประกอบ Set ใหม่เมื่อค่าจริงเปลี่ยนเท่านั้น — ไม่งั้นทุก re-render จะสร้าง config ใหม่
  // แล้วคอมโพเนนต์ลูกที่ memo ไว้จะคำนวณใหม่ทั้งหมดทุกครั้งที่นาฬิกาเดิน (ทุก 60 วิ)
  const cfg = React.useMemo(
    () =>
      makeBusinessHours({
        workdays: value.workdays,
        startMinute: value.startMinute,
        endMinute: value.endMinute,
        holidays: value.holidays,
        // ช่วงพักต้องส่งต่อด้วย — เดิมตกหล่น ฝั่งเบราว์เซอร์นับ 12:00–13:00 เป็นเวลาทำการ (วันละ 480 แทน 420 นาที)
        // แถบ SLA/เวลาคงเหลือบนหน้าจอจึงไม่ตรงกับเส้นตายที่ server คำนวณ
        breakStartMinute: value.breakStartMinute,
        breakEndMinute: value.breakEndMinute,
        // วันลาของผู้ให้บริการ — คอมโพเนนต์ลูกต้องเลือกช่องเองด้วย withStreamLeave(cfg, streamCode)
        leaveDays: value.leaveDays,
      }),
    [value.workdays, value.startMinute, value.endMinute, value.holidays, value.breakStartMinute, value.breakEndMinute, value.leaveDays]
  );
  return <BusinessHoursContext value={cfg}>{children}</BusinessHoursContext>;
}

/**
 * อ่านค่าตั้งเวลาทำการที่ครอบอยู่
 * ไม่มี Provider → คืนค่าเริ่มต้น (จ.-ส. 08:00-17:00 ไม่รวมวันหยุด) ซึ่งยังเป็นเวลาทำการอยู่ดี
 * — ยอมให้ผลต่างเรื่องวันหยุด ดีกว่าตกกลับไปนับ 24 ชม. ที่ผิดคนละเรื่องกับฝั่ง server
 */
export function useBusinessHours(): BusinessHoursConfig {
  return React.use(BusinessHoursContext) ?? DEFAULT_BUSINESS_HOURS;
}
