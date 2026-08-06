"use client";

import * as React from "react";
import { Label } from "./label";
import { cn } from "@/lib/utils";

/**
 * Field — compound component ที่จับคู่ label↔control ให้อัตโนมัติ (WCAG 1.3.1/4.1.2)
 * แชร์ `id` + `aria-describedby` ผ่าน context (React 19 `use()`); control ใน ui/ ที่ครอบด้วย
 * <Field> จะรับค่าเหล่านี้เองโดยไม่ต้องส่ง id มือ:
 *
 *   <Field label="ชื่อเครื่อง" hint="ไม่บังคับ"><Input value={…} onChange={…} /></Field>
 *   <Field label="สถานะ" error={err}><Select>…</Select></Field>
 */

type FieldCtx = { controlId: string; describedBy?: string; hasLabel: boolean };
const FieldContext = React.createContext<FieldCtx | null>(null);

/** อ่าน id/aria-describedby จาก <Field> ที่ครอบอยู่ (ถ้าไม่มี Field → คืน id ที่ส่งมาตรงๆ) */
export function useFieldControl(explicitId?: string): { id?: string; "aria-describedby"?: string } {
  const ctx = React.use(FieldContext);
  if (!ctx) return explicitId ? { id: explicitId } : {};
  return { id: explicitId ?? ctx.controlId, "aria-describedby": ctx.describedBy };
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

export function Field({
  label,
  hint,
  error,
  className,
  children,
}: {
  label?: React.ReactNode;
  hint?: React.ReactNode;
  error?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  const id = React.useId();
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
  return (
    <FieldContext value={{ controlId: id, describedBy, hasLabel: label != null }}>
      <div className={cn("grid gap-1.5", className)}>
        {label != null && <Label htmlFor={id}>{label}</Label>}
        {children}
        {error != null ? (
          <p id={`${id}-error`} className="text-xs text-destructive">{error}</p>
        ) : hint != null ? (
          <p id={`${id}-hint`} className="text-xs text-muted-foreground">{hint}</p>
        ) : null}
      </div>
    </FieldContext>
  );
}
