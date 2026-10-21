"use client";

import * as React from "react";

/**
 * รายการที่ไล่เข้ามาทีละชิ้นตอนโหลด — ดัดแปลงจาก Magic UI `animated-list`
 * (https://magicui.design/docs/components/animated-list)
 *
 * ⚠️ ต่างจากต้นฉบับสองข้อ **โดยตั้งใจ** อย่าแก้กลับ:
 *
 * 1. ต้นฉบับใช้ state + setTimeout โชว์รายการเพิ่มทีละชิ้นทุก ๆ `delay` (ดีฟอลต์ 1000ms)
 *    → ลิสต์ 6 รายการจะไม่ครบอยู่ 5 วินาที ใช้ไม่ได้กับข้อมูลที่คนต้องอ่าน
 *    ตัวนี้เรนเดอร์ครบทุกรายการทันที ใช้ `delay` ของ spring หน่วงกันทีละ 50ms แทน
 *    → ได้ฟีลไล่เข้ามาเหมือนกัน แต่จบใน ~0.4 วิ และอ่านข้อมูลได้ครบตั้งแต่แรก
 *
 * 2. ต้นฉบับ `.reverse()` ลำดับรายการ (ของใหม่ดันของเก่าลง เหมาะกับฟีดแจ้งเตือนสด)
 *    ตัวนี้คงลำดับที่ส่งเข้ามาเป๊ะ ๆ เพราะลำดับของลิสต์ข้อมูลคือความหมาย ไม่ใช่ลูกเล่น
 *
 * scale เริ่มต้นใช้ 0.95 ไม่ใช่ 0 ของต้นฉบับ — ที่ 0 ตัวหนังสือในแถวจะถูกบีบแบนตอนสปริง
 * (ต้นฉบับใช้กับการ์ดแจ้งเตือนไอคอนใหญ่ ไม่ใช่แถวข้อมูลที่มีข้อความหลายบรรทัด)
 *
 * 3. เป็น CSS animation (`animated-list-in` ใน globals.css) ไม่ใช่ motion/react — ตัวนี้อยู่ในกระดิ่งซึ่งอยู่ทุกหน้า
 *    เดิมลาก motion ทั้งไลบรารีเข้า bundle ของทุกหน้าเพื่อเอฟเฟกต์ 0.4 วิ · fill-mode ต้องเป็น backwards
 *    (ไม่ใช่ both) — animation ที่แตะ transform แล้วค้างผลไว้หลังจบ ทำให้ stacking context ค้างถาวร
 *    (ดูคอมเมนต์ของ reveal-up ใน globals.css) · เครื่องที่ตั้งลดการเคลื่อนไหวปิดใน CSS
 */

const STAGGER_SECONDS = 0.05;

export interface AnimatedListProps extends React.ComponentPropsWithoutRef<"div"> {
  /** ระยะห่างเวลาระหว่างแต่ละชิ้น (วินาที) — เมนูที่เปิดด้วย hover ควรสั้นกว่าลิสต์บนหน้า
   *  ไม่งั้นแค่เมาส์ผ่านก็รู้สึกว่าเมนูอืด */
  stagger?: number;
}

export function AnimatedList({
  children,
  className,
  stagger = STAGGER_SECONDS,
  ...props
}: AnimatedListProps) {
  const items = React.Children.toArray(children);

  return (
    <div className={className} {...props}>
      {items.map((item, i) => (
        <div key={(item as React.ReactElement).key ?? i} className="animated-list-item" style={{ animationDelay: `${i * stagger}s` }}>
          {item}
        </div>
      ))}
    </div>
  );
}
