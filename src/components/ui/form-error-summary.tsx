"use client";

import * as React from "react";
import { AlertCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { focusFieldByKey } from "@/lib/focus-first-error";

/**
 * FormErrorSummary — กล่องสรุปช่องที่ยังไม่ถูกต้อง ด้านบนฟอร์ม
 *
 * กติกา error-summary + focus-management: เมื่อผิดหลายช่องพร้อมกัน การโฟกัสไปช่องแรกเฉยๆ ทำให้
 * ผู้ใช้ไม่รู้ว่ายังเหลืออีกกี่จุด ต้องไล่เจอทีละอันเอง — กล่องนี้บอกทั้งหมดในที่เดียวและกดข้ามไปได้
 * **ไม่ได้มาแทน error ใต้ช่อง** (กติกา error-placement) ทั้งสองอย่างต้องมีคู่กันเสมอ
 *
 * โผล่เฉพาะตอนผิดตั้งแต่ 2 ช่องขึ้นไป — ผิดช่องเดียวโฟกัสไปช่องนั้นตรงๆ พอ กล่องสรุปจะรกเปล่าๆ
 * ข้อความที่แสดงคือข้อความ error ของช่องนั้นเอง (เขียนให้บอกสาเหตุ+วิธีแก้อยู่แล้วตามกติกา
 * error-clarity) จึงไม่ต้องมีตาราง label แยกให้หลุดจากกันทีหลัง
 */
export const FormErrorSummary = React.forwardRef<
  HTMLDivElement,
  {
    errors: Record<string, string | undefined>;
    /** คำนำหน้า id ของช่อง ต้องตรงกับที่ส่งให้ <Field id> และ focusFirstError */
    idPrefix?: string;
    className?: string;
  }
>(function FormErrorSummary({ errors, idPrefix = "f-", className }, ref) {
  const entries = Object.entries(errors).filter((e): e is [string, string] => !!e[1]);
  if (entries.length < 2) return null;
  return (
    <div
      ref={ref}
      role="alert"
      aria-live="polite"
      tabIndex={-1}
      className={cn(
        "rounded-xl border border-destructive/40 bg-destructive/5 px-4 py-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-destructive/40 focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        className
      )}
    >
      <p className="flex items-center gap-2 text-sm font-medium text-destructive">
        <AlertCircle className="h-4 w-4 shrink-0" aria-hidden />
        ยังกรอกไม่ครบ {entries.length} จุด — กดที่รายการเพื่อไปยังช่องนั้น
      </p>
      <ul className="mt-2 grid gap-1">
        {entries.map(([key, msg]) => (
          <li key={key}>
            <button
              type="button"
              onClick={() => focusFieldByKey(key, idPrefix)}
              className="inline-flex min-h-[44px] items-center text-left text-sm text-destructive underline decoration-destructive/40 underline-offset-4 hover:decoration-destructive"
            >
              {msg}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
});
