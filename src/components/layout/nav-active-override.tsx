"use client";

import { useEffect, useSyncExternalStore } from "react";

/**
 * ให้หน้าบอกแถบเมนูเองว่า "ฉันอยู่ใต้เมนูไหน" เมื่อ URL บอกไม่ได้
 *
 * เคสจริง: ใบคำร้องทุกประเภทใช้หน้ารายละเอียดเดียวกันที่ /repairs/requests/[id] (ไม่ย้าย URL เพราะลิงก์ที่ส่งเข้า
 * Discord/ผู้แจ้งไปแล้วต้องไม่ตาย) เปิดใบ HIS/CRM แล้วเมนูซ้ายจึงไฮไลต์ "คำร้องแจ้งปัญหา" ของ IT แทนเมนูของระบบนั้น
 * แถบเมนูอยู่ใน layout เหนือหน้า จึงรับค่าผ่าน store ระดับโมดูล — หน้า unmount แล้วค่ากลับเป็น null เอง
 */
let current: string | null = null;
const listeners = new Set<() => void>();

function setCurrent(v: string | null) {
  current = v;
  listeners.forEach((fn) => fn());
}

export function useNavActiveOverride(): string | null {
  return useSyncExternalStore(
    (cb) => { listeners.add(cb); return () => { listeners.delete(cb); }; },
    () => current,
    () => null,
  );
}

export function NavActiveOverride({ href }: { href: string }) {
  useEffect(() => {
    setCurrent(href);
    return () => setCurrent(null);
  }, [href]);
  return null;
}
