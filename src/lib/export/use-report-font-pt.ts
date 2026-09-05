"use client";

import { useEffect, useState } from "react";
import { REPORT_FONT_PT_DEFAULT, clampReportFontPt } from "./report-font";

/**
 * ขนาดตัวอักษรที่ผู้ใช้เลือกไว้สำหรับ PDF — เก็บใน localStorage คีย์เดียวกันทุกปุ่มในเว็บ
 * เลือกครั้งเดียวที่หน้าไหนก็ได้ ติดตามไปทุกหน้า (แนวคิดเดียวกับ useInkSaver)
 */
const KEY = "semed-pdf-font-pt";

function readStored(): number {
  if (typeof window === "undefined") return REPORT_FONT_PT_DEFAULT;
  try {
    const raw = window.localStorage.getItem(KEY);
    return raw ? clampReportFontPt(Number(raw)) : REPORT_FONT_PT_DEFAULT;
  } catch {
    return REPORT_FONT_PT_DEFAULT; // private mode / storage ปิด — ใช้ขนาดปกติแทน ไม่ throw
  }
}

export function useReportFontPt(): [number, (v: number) => void] {
  const [value, setValue] = useState(REPORT_FONT_PT_DEFAULT);

  // อ่านหลัง mount เท่านั้น (SSR ไม่มี window) — กัน hydration mismatch แบบเดียวกับ useInkSaver
  useEffect(() => setValue(readStored()), []);

  const set = (v: number) => {
    const next = clampReportFontPt(v);
    setValue(next);
    try {
      window.localStorage.setItem(KEY, String(next));
    } catch {
      // เก็บไม่ได้ก็แค่ไม่จำข้ามหน้า ไม่ใช่ความผิดพลาดที่ต้องแจ้งผู้ใช้
    }
  };

  return [value, set];
}
