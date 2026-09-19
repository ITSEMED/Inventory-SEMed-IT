"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * FormPanel — กล่องครอบ "ฟิลด์ที่เพิ่งถูกเปิดขึ้นมา" ในฟอร์ม/ไดอะล็อก
 *
 * ใช้กับ progressive disclosure: ผู้ใช้เลือกตัวเลือกหนึ่งแล้วมีช่องเพิ่มโผล่ตามมา — กล่องนี้ทำให้เห็นว่า
 * ช่องที่โผล่มา "เป็นพวกเดียวกับตัวเลือกที่เพิ่งกด" ไม่ใช่ช่องลอยๆ ที่อยู่ดีๆ ก็เพิ่มขึ้นมากลางฟอร์ม
 * **ต้องวางติดกับตัวที่เปิดมันเสมอ** (กติกา progressive-disclosure) ห้ามไปโผล่ท้ายฟอร์ม
 *
 * ก่อนหน้านี้กล่องแบบนี้ถูกเขียนสดกระจายอยู่ทั่วแอปด้วยค่าความทึบ/ระยะขอบที่ไม่ตรงกันเลย
 * (border-primary/20 · /25 · /30 กับ p-3 · p-4 · px-3 py-2 ปนกันหมด) — ตัวนี้เป็นค่ามาตรฐานตัวเดียว
 *
 * ความหมายของโทน (กำหนดไว้ใน DESIGN.md §7 — ห้ามเลือกตามความสวย):
 * - `primary`     ชุดฟิลด์เพิ่มเติมตามปกติ (ค่าเริ่มต้น)
 * - `violet`      ชุดฟิลด์ "ทางเลือกที่สอง" ในไดอะล็อกเดียวกัน ที่ต้องแยกให้เห็นว่าคนละชุดกับ primary
 *                 (เช่น ชุดฟิลด์ของงานเคลม เทียบกับชุดของงานซ่อมปกติในไดอะล็อกเดียวกัน)
 * - `warm`        ต้องอ่านก่อนกดยืนยัน เพราะมีผลต่อเนื่องที่ผู้ใช้อาจไม่ได้ตั้งใจ
 * - `destructive` การกระทำที่ย้อนกลับไม่ได้ (ปลดระวาง · ทำลายข้อมูล · ลบถาวร)
 */
const TONE = {
  primary: "border-primary/30 bg-primary/5",
  violet: "border-violet/30 bg-violet/[0.05]",
  warm: "border-warm/30 bg-warm/5",
  destructive: "border-destructive/30 bg-destructive/5",
} as const;

export type FormPanelTone = keyof typeof TONE;

export function FormPanel({
  tone = "primary",
  title,
  className,
  children,
}: {
  tone?: FormPanelTone;
  /** หัวข้อสั้นๆ ของกลุ่ม (ไม่บังคับ) — ไม่ใช่ป้ายของช่องใดช่องหนึ่ง ช่องต้องมี <Field label> ของตัวเอง */
  title?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    // min-w-0 + grid: กล่องนี้มักเป็น grid item ของฟอร์มที่ครอบมัน ถ้าไม่มี min-w-0 ช่องที่มีค่ายาว
    // ข้างในจะดันกล่อง (และไดอะล็อกทั้งใบ) กว้างเกินจอ — เหตุผลเดียวกับที่ <Field> ต้องมี
    // content-start: ด้วยเหตุผลเดียวกับ <Field> เช่นกัน — ถ้ากล่องถูกยืดให้สูงเท่าเพื่อนในแถวเดียวกัน
    // แถวข้างในต้องไม่ถูกยืดถ่างตาม (ให้เนื้อหาชิดบน เหลือที่ว่างไว้ด้านล่างแทน)
    <div className={cn("grid min-w-0 content-start gap-3 rounded-xl border p-3", TONE[tone], className)}>
      {title != null && (
        <p className="text-xs font-medium tracking-tight text-muted-foreground">{title}</p>
      )}
      {children}
    </div>
  );
}
