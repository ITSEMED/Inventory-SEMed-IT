"use client";

import * as React from "react";
import { Label } from "./label";
import { cn } from "@/lib/utils";

/**
 * Field — compound component ที่จับคู่ label↔control ให้อัตโนมัติ (WCAG 1.3.1/4.1.2)
 * แชร์ `id` + `aria-describedby` + `aria-invalid` + `aria-required` ผ่าน context (React 19 `use()`);
 * control ใน ui/ ที่ครอบด้วย <Field> จะรับค่าเหล่านี้เองโดยไม่ต้องส่ง id มือ:
 *
 *   <Field label="ชื่อเครื่อง" hint="ไม่บังคับ"><Input value={…} onChange={…} /></Field>
 *   <Field label="สถานะ" required error={err}><Select>…</Select></Field>
 *
 * ── ตัวนี้เป็น "ชุดเดียวของทั้งระบบ" (2569-09-16) ────────────────────────────────────────────
 * ก่อนหน้านี้ฟอร์มสาธารณะ 4 ใบประกาศคอมโพเนนต์แบบเดียวกันนี้ซ้ำในไฟล์ตัวเองคนละชุด
 * (`access-request-form` · `procurement-request-form` · `report-form` · `design-request-form`)
 * แล้ว **หลุดจากกันจริง** — บั๊ก "กดส่งแล้วหน้านิ่งสนิท" (fieldset กลุ่มไม่มี id ให้โฟกัส) ถูกแก้ที่
 * 2 ใน 4 สำเนาเท่านั้น ส่วนตัวกลางตัวนี้กลับเป็นตัวที่อ่อนที่สุด (ไม่มี required/aria-invalid/role=alert)
 * ทั้งที่ไดอะล็อกหลังบ้าน 25 ใบใช้มันอยู่ — จึงยุบมาเหลือชุดนี้ชุดเดียว
 * **ห้ามประกาศคอมโพเนนต์ชื่อ Field/FieldWrap ที่อื่นอีก** (มีเทสต์ใน ui-conventions.test.ts คุมไว้)
 */

type FieldCtx = {
  /** undefined เมื่อ group=true — id ไปอยู่ที่ <fieldset> แทน ห้ามให้ control ข้างในซ้ำ id */
  controlId?: string;
  describedBy?: string;
  hasLabel: boolean;
  invalid: boolean;
  required: boolean;
};
const FieldContext = React.createContext<FieldCtx | null>(null);

/** อ่าน id/aria-* จาก <Field> ที่ครอบอยู่ (ถ้าไม่มี Field → คืน id ที่ส่งมาตรงๆ) */
export function useFieldControl(explicitId?: string): {
  id?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: true;
  "aria-required"?: true;
} {
  const ctx = React.use(FieldContext);
  if (!ctx) return explicitId ? { id: explicitId } : {};
  const id = explicitId ?? ctx.controlId;
  return {
    ...(id ? { id } : {}),
    "aria-describedby": ctx.describedBy,
    // ใส่เฉพาะตอนเป็นจริง — React ตัด prop ที่เป็น undefined ทิ้งให้เอง จะได้ไม่มี aria-invalid="false"
    // เกลื่อน DOM (ค่านั้นไม่ผิด แต่ทำให้ snapshot/ตัวตรวจอ่านยากโดยไม่ได้อะไรเพิ่ม)
    ...(ctx.invalid ? { "aria-invalid": true as const } : {}),
    ...(ctx.required ? { "aria-required": true as const } : {}),
  };
}

/**
 * true เมื่อ control อยู่ใน <Field> ที่มี label แล้ว
 * ใช้กับ control ที่ปกติตั้ง aria-label สำรองไว้เอง (เช่น DatePicker ใช้ placeholder เป็นชื่อ) —
 * aria-label จะ "ทับ" ชื่อจาก <Label> เสมอ ทำให้ทุกช่องวันที่ในฟอร์มชื่อ "เลือกวันที่" เหมือนกันหมด
 * จึงต้องงดตั้ง aria-label สำรองเมื่อมี <Label> ให้ชื่ออยู่แล้ว
 */
export function useFieldHasLabel(): boolean {
  return React.use(FieldContext)?.hasLabel ?? false;
}

/**
 * sm = ไดอะล็อกหลังบ้าน (ป้ายเล็กสีจางตาม <Label> ของ ui/) — ค่าเริ่มต้น
 * lg = ฟอร์มสาธารณะบนมือถือ (ป้ายใหญ่สีเข้ม อ่านง่ายในที่แสงจ้า) — ต่างกันแค่ตัวอักษร ไม่ใช่พฤติกรรม
 */
type FieldSize = "sm" | "lg";

export function Field({
  id: idProp,
  label,
  hint,
  error,
  required,
  group,
  size = "sm",
  className,
  children,
}: {
  /** ส่งเมื่อต้องอ้างถึง control จากภายนอก (เช่น focusFirstError หา `f-<key>`) ไม่ส่ง = สร้างให้เอง */
  id?: string;
  label?: React.ReactNode;
  hint?: React.ReactNode;
  error?: React.ReactNode;
  required?: boolean;
  /**
   * true สำหรับกลุ่ม checkbox/radio — เรนเดอร์เป็น <fieldset id tabIndex={-1}><legend> แทน
   * label[for] ที่ไม่มี control จริงให้ชี้ (label[for] ที่ชี้ไป <div> ไม่ผูกอะไรเลยสำหรับ screen reader)
   * id + tabIndex=-1 บน fieldset สำคัญ: เดิมกลุ่มพวกนี้ไม่มี id ตอน submit แล้ว error ตกที่ช่องกลุ่ม
   * document.getElementById() จึงคืน null เงียบๆ → ไม่เลื่อนจอ ไม่โฟกัส ผู้ใช้กดส่งแล้วหน้านิ่งสนิท
   * ทั้งที่ error โผล่อยู่เหนือจอไปหนึ่งถึงสองหน้า (เจอจริงบนมือถือ 2569-08-30)
   */
  group?: boolean;
  size?: FieldSize;
  className?: string;
  children: React.ReactNode;
}) {
  const autoId = React.useId();
  const id = idProp ?? autoId;
  const hintId = hint != null ? `${id}-hint` : undefined;
  const errorId = error != null ? `${id}-error` : undefined;
  // hint ต้องอยู่ต่อได้แม้มี error — กติกา input-helper-text: คำอธิบายวิธีกรอกต้องไม่หายไปตอนที่
  // ผู้ใช้ต้องการมันที่สุด (ของเดิมชี้ได้ทีละอัน พอ error เข้ามา hint หายทั้งข้อความและ aria)
  const describedBy = [errorId, hintId].filter(Boolean).join(" ") || undefined;

  const star = required ? (
    <>
      {" "}
      <span className="text-destructive">*</span>
    </>
  ) : null;

  const messages = (
    <>
      {error != null && (
        // role="alert" ให้ screen reader อ่านทันทีที่ error โผล่ · aria-live="polite" ลดระดับจาก
        // assertive (ค่าโดยปริยายของ role=alert) เพราะตอนกดส่งทีเดียว error โผล่พร้อมกันหลายช่อง
        // assertive จะขัดจังหวะกันเองจนฟังไม่รู้เรื่อง
        <p
          id={errorId}
          role="alert"
          aria-live="polite"
          className={cn("text-destructive", size === "lg" ? "text-sm" : "text-xs")}
        >
          {error}
        </p>
      )}
      {hint != null && (
        <p id={hintId} className={cn("text-muted-foreground", size === "lg" ? "text-sm" : "text-xs")}>
          {hint}
        </p>
      )}
    </>
  );

  if (group) {
    return (
      <FieldContext
        value={{ describedBy, hasLabel: label != null, invalid: error != null, required: !!required }}
      >
        <fieldset
          id={id}
          tabIndex={-1}
          className={cn(
            "grid min-w-0 content-start gap-1.5 rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-destructive/40 focus-visible:ring-offset-2 focus-visible:ring-offset-background",
            className
          )}
        >
          {label != null && (
            <legend
              className={
                size === "lg"
                  ? "text-sm font-medium tracking-tight text-foreground"
                  : "text-xs font-medium tracking-tight text-muted-foreground"
              }
            >
              {label}
              {star}
            </legend>
          )}
          {children}
          {messages}
        </fieldset>
      </FieldContext>
    );
  }

  return (
    <FieldContext
      value={{
        controlId: id,
        describedBy,
        hasLabel: label != null,
        invalid: error != null,
        required: !!required,
      }}
    >
      {/* min-w-0: Field เป็น grid item ของฟอร์มที่ครอบมันเสมอ (เช่น <div className="grid gap-3">
          ในกล่องแก้ไขข้อมูลผู้ให้บริการ) grid/flex item มี min-width:auto โดยปริยาย ถ้า control ข้างใน
          (เช่น Combobox) มีค่ายาวมากจะดันให้ Field นี้ (และ dialog ทั้งกล่อง) กว้างเกินจอได้ทั้งที่ control
          เองมี truncate อยู่แล้ว (ผู้ใช้แจ้ง 2569-09-03 ที่ /vendors/12 ช่อง "ประเภทบริการ")

          content-start: กันช่องสองช่องที่อยู่แถวเดียวกันหลุดระดับกัน — Field เป็น grid item ที่ถูกยืด
          (align-items ปริยาย = stretch) ให้สูงเท่าช่องที่สูงที่สุดในแถว พอตัวมันเองเป็น grid ที่ไม่ได้ตั้ง
          align-content ค่าปริยาย normal จะเท่ากับ stretch → แถวข้างใน (ป้าย/control/hint) ถูกยืดตาม
          ความสูงส่วนเกินไปด้วย ดัน control ให้ต่ำลงกว่าช่องข้าง ๆ ที่ไม่มี hint ราว 19px (วัดจริงแล้ว)
          เห็นชัดสุดที่คู่ "วันที่รับคืนจริง | ผู้รับคืน" ในไดอะล็อกรับคืนจากซ่อม (ผู้ใช้แจ้ง 2569-09-18) */}
      <div className={cn("grid min-w-0 content-start gap-1.5", className)}>
        {label != null &&
          (size === "lg" ? (
            <label htmlFor={id} className="block text-sm font-medium tracking-tight text-foreground">
              {label}
              {star}
            </label>
          ) : (
            <Label htmlFor={id}>
              {label}
              {star}
            </Label>
          ))}
        {children}
        {messages}
      </div>
    </FieldContext>
  );
}
