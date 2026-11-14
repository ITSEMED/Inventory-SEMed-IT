"use client";

import NextLink from "next/link";
import { useState, type ComponentProps } from "react";

/**
 * `<Link>` ของทั้งแอป — prefetch เมื่อเมาส์ชี้หรือโฟกัสลิงก์เท่านั้น ไม่ใช่ทุกลิงก์ที่โผล่บนจอ
 *
 * ทำไม (2569-11-14): `(main)/loading.tsx` ทำให้ทุกหน้าใต้ (main) เป็นปลายทางที่ prefetch ได้ และ Next.js
 * prefetch ทุกลิงก์ที่เข้ามาในจอ — แต่ละครั้งเรียก function บน Vercel ให้รัน layout หลัก (อ่านผู้ใช้/สิทธิ์)
 * ใน 30 วันมี prefetch ที่ไม่มีใครกดหลายหมื่นครั้ง (`/scan` จากปุ่มบนแถบบน 37K ครั้ง, แถวในตารางคลัง/
 * อุปกรณ์/งานกราฟิกอีกหลายหมื่น) จนเกินโควตา CPU ของ Vercel Hobby แล้วโดนหยุดทั้งระบบ
 *
 * ชี้แล้วค่อย prefetch = ลิงก์ที่คนกำลังจะกดยังโหลดล่วงหน้าทันเหมือนเดิม (ตามแบบใน docs ของ Next 16
 * "prefetch only on hover") · ส่ง `prefetch` มาเอง (true/false/"auto") = ใช้ค่านั้นตรง ๆ
 * **ไฟล์ใหม่ให้ import จากที่นี่ ไม่ใช่ `next/link`** — เทสต์ใน ui-conventions.test.ts ตรวจไว้
 */
export default function Link({ prefetch, onMouseEnter, onFocus, onTouchStart, ...rest }: ComponentProps<typeof NextLink>) {
  const [warm, setWarm] = useState(false);
  if (prefetch !== undefined) {
    return <NextLink {...rest} prefetch={prefetch} onMouseEnter={onMouseEnter} onFocus={onFocus} onTouchStart={onTouchStart} />;
  }
  const wake = () => { if (!warm) setWarm(true); };
  return (
    <NextLink
      {...rest}
      prefetch={warm ? null : false}
      onMouseEnter={(e) => { wake(); onMouseEnter?.(e); }}
      onFocus={(e) => { wake(); onFocus?.(e); }}
      onTouchStart={(e) => { wake(); onTouchStart?.(e); }}
    />
  );
}
