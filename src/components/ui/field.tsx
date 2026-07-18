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

type FieldCtx = { controlId: string; describedBy?: string };
const FieldContext = React.createContext<FieldCtx | null>(null);

/** อ่าน id/aria-describedby จาก <Field> ที่ครอบอยู่ (ถ้าไม่มี Field → คืน id ที่ส่งมาตรงๆ) */
export function useFieldControl(explicitId?: string): { id?: string; "aria-describedby"?: string } {
  const ctx = React.use(FieldContext);
  if (!ctx) return explicitId ? { id: explicitId } : {};
  return { id: explicitId ?? ctx.controlId, "aria-describedby": ctx.describedBy };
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
    <FieldContext value={{ controlId: id, describedBy }}>
      <div className={cn("grid gap-1.5", className)}>
        {label != null && <Label htmlFor={id}>{label}</Label>}
        {children}
        {error != null ? (
          <p id={`${id}-error`} className="text-[11px] text-destructive">{error}</p>
        ) : hint != null ? (
          <p id={`${id}-hint`} className="text-[11px] text-muted-foreground">{hint}</p>
        ) : null}
      </div>
    </FieldContext>
  );
}
