"use client";

import { AlertTriangle } from "lucide-react";
import { isSimilarVendorName, normalizeVendorName } from "@/lib/vendor-name";

/**
 * เตือนใต้ช่องพิมพ์ชื่อร้านเมื่อชื่อที่พิมพ์ "ยังไม่มีในระบบ แต่คล้ายกับร้านที่มีอยู่แล้ว" — กดชื่อที่แนะนำเพื่อใช้ร้านเดิม
 *
 * ช่องร้านทุกจุดเป็น Combobox ที่พิมพ์ชื่อใหม่ได้ และฝั่ง server สร้างร้านใหม่ให้อัตโนมัติ
 * (findOrCreateVendorId) — เดิมป้าย "ชื่อคล้ายกัน" มีแค่ในตาราง /vendors หลังจากร้านซ้ำเกิดขึ้นไปแล้ว
 * ตอนนี้เตือนตั้งแต่ตอนพิมพ์ ไม่บล็อก (ร้านชื่อคล้ายกันจริง ๆ ก็มี) · เช็คฝั่ง client จากรายชื่อที่โหลดมาแล้ว
 */
export function VendorNameHint({ value, options, onPick }: {
  value: string;
  options: string[];
  onPick: (name: string) => void;
}) {
  const typed = value.trim();
  if (!typed) return null;
  const key = normalizeVendorName(typed);
  // ตรงกับร้านที่มีอยู่แล้ว (ไม่สนตัวพิมพ์/ช่องว่าง/จุด) = ไม่ต้องเตือน
  if (options.some((o) => normalizeVendorName(o) === key)) return null;
  const similar = options.filter((o) => isSimilarVendorName(typed, o)).slice(0, 3);
  if (similar.length === 0) return null;

  return (
    <p role="status" className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-warm">
      <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden />
      <span>ยังไม่มีร้านชื่อนี้ แต่คล้ายกับ</span>
      {similar.map((name) => (
        <button
          key={name}
          type="button"
          onClick={() => onPick(name)}
          className="inline-flex min-h-8 items-center rounded-md border border-warm/40 bg-warm/10 px-2 font-medium hover:bg-warm/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-warm/50"
        >
          {name}
        </button>
      ))}
      <span className="text-muted-foreground">— กดเพื่อใช้ร้านเดิม หรือบันทึกต่อเพื่อสร้างร้านใหม่</span>
    </p>
  );
}
