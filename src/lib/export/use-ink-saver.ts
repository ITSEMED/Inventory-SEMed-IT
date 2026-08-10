"use client";

import { useEffect, useState } from "react";

/**
 * ค่าที่จำไว้ว่าจะออก PDF แบบ "สี" หรือ "ประหยัดหมึก" — ใช้ localStorage คีย์เดียวกันทุกปุ่มในเว็บ
 * เลือกครั้งเดียวที่หน้าไหนก็ได้ ติดตามไปทุกหน้า ไม่ต้องเลือกซ้ำทุกครั้งที่ออกรายงาน
 */
const KEY = "semed-pdf-ink-saver";

function readStored(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(KEY) === "1";
  } catch {
    return false; // private mode / storage ปิด — ไม่ให้ throw พังทั้งหน้า ใช้ค่าเริ่มต้น "สี" แทน
  }
}

export function useInkSaver(): [boolean, (v: boolean) => void] {
  const [value, setValue] = useState(false);

  // อ่านจาก localStorage หลัง mount เท่านั้น (SSR ไม่มี window) — กัน hydration mismatch
  useEffect(() => setValue(readStored()), []);

  const set = (v: boolean) => {
    setValue(v);
    try {
      window.localStorage.setItem(KEY, v ? "1" : "0");
    } catch {
      // เก็บไม่ได้ก็แค่ไม่จำข้ามหน้า ไม่ใช่ความผิดพลาดที่ต้องแจ้งผู้ใช้
    }
  };

  return [value, set];
}
