"use client";

import Link from "@/components/ui/link";
import { AlertTriangle } from "lucide-react";
import { isSimilarVendorName, normalizeVendorName } from "@/lib/vendor-name";

type VendorRef = { id: number; name: string };

/**
 * เตือนใต้ช่องพิมพ์ชื่อร้านเมื่อชื่อที่พิมพ์ "ยังไม่มีในระบบ แต่คล้ายกับร้านที่มีอยู่แล้ว" — กดชื่อที่แนะนำเพื่อใช้ร้านเดิม
 *
 * ช่องร้านทุกจุดเป็น Combobox ที่พิมพ์ชื่อใหม่ได้ และฝั่ง server สร้างร้านใหม่ให้อัตโนมัติ
 * (findOrCreateVendorId) — เดิมป้าย "ชื่อคล้ายกัน" มีแค่ในตาราง /vendors หลังจากร้านซ้ำเกิดขึ้นไปแล้ว
 * ตอนนี้เตือนตั้งแต่ตอนพิมพ์ ไม่บล็อก (ร้านชื่อคล้ายกันจริง ๆ ก็มี) · เช็คฝั่ง client จากรายชื่อที่โหลดมาแล้ว
 *
 * variant (2569-09-23 — ไดอะล็อกเพิ่ม/แก้ไขผู้ให้บริการใช้ฟอร์มกลางตัวเดียว):
 * - `pick` (ค่าเริ่มต้น) — Combobox เลือกร้าน: ชื่อตรงเป๊ะ = ไม่เตือน, กดชื่อที่แนะนำ = ใช้ร้านนั้น (onPick)
 * - `create` — ไดอะล็อกเพิ่มร้าน: ชื่อตรงเป๊ะ **ต้องเตือน** (server จะปฏิเสธอยู่แล้ว บอกก่อนกดดีกว่า)
 *   และชื่อที่แนะนำเป็นลิงก์ไปหน้าร้านเดิม (นำทาง = <Link> ไม่ใช่ปุ่ม)
 * - `rename` — ไดอะล็อกแก้ไข: ไม่นับร้านตัวเอง เตือนเฉพาะตอนชื่อเปลี่ยนจากเดิม แนะนำให้ใช้ "รวม"
 */
export function VendorNameHint({ value, options, onPick, variant = "pick", vendors, excludeId, originalName }: {
  value: string;
  /** ใช้กับ variant pick */
  options?: string[];
  onPick?: (name: string) => void;
  variant?: "pick" | "create" | "rename";
  /** ใช้กับ variant create/rename (ต้องมี id เพื่อลิงก์ไปหน้าร้าน/ตัดร้านตัวเองออก) */
  vendors?: VendorRef[];
  excludeId?: number;
  originalName?: string;
}) {
  const typed = value.trim();
  if (!typed) return null;
  const key = normalizeVendorName(typed);

  if (variant === "pick") {
    const opts = options ?? [];
    // ตรงกับร้านที่มีอยู่แล้ว (ไม่สนตัวพิมพ์/ช่องว่าง/จุด) = ไม่ต้องเตือน
    if (opts.some((o) => normalizeVendorName(o) === key)) return null;
    const similar = opts.filter((o) => isSimilarVendorName(typed, o)).slice(0, 3);
    if (similar.length === 0) return null;
    return (
      <p role="status" className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-warm">
        <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden />
        <span>ยังไม่มีร้านชื่อนี้ แต่คล้ายกับ</span>
        {similar.map((name) => (
          <button
            key={name}
            type="button"
            onClick={() => onPick?.(name)}
            className="inline-flex min-h-8 items-center rounded-md border border-warm/40 bg-warm/10 px-2 font-medium hover:bg-warm/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-warm/50"
          >
            {name}
          </button>
        ))}
        <span className="text-muted-foreground">— กดเพื่อใช้ร้านเดิม หรือบันทึกต่อเพื่อสร้างร้านใหม่</span>
      </p>
    );
  }

  // create / rename
  if (variant === "rename" && originalName != null && typed === originalName.trim()) return null;
  const pool = (vendors ?? []).filter((v) => v.id !== excludeId);
  const exact = pool.find((v) => normalizeVendorName(v.name) === key);
  const similar = exact ? [exact] : pool.filter((v) => isSimilarVendorName(typed, v.name)).slice(0, 3);
  if (similar.length === 0) return null;

  const lead = exact ? "มีร้านนี้อยู่แล้ว:" : "คล้ายกับร้านที่มีอยู่แล้ว:";
  const tail = variant === "create"
    ? (exact ? "— บันทึกซ้ำไม่ได้ กดเพื่อเปิดร้านเดิม" : "— กดเพื่อเปิดร้านเดิม หรือบันทึกต่อถ้าเป็นคนละร้าน")
    : "— ถ้าเป็นร้านเดียวกันให้ใช้ปุ่ม “รวม” ที่หน้ารายชื่อแทน";

  return (
    <p role="status" className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-warm">
      <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden />
      <span>{lead}</span>
      {similar.map((v) =>
        variant === "create" ? (
          <Link
            key={v.id}
            href={`/vendors/${v.id}`}
            className="inline-flex min-h-8 items-center rounded-md border border-warm/40 bg-warm/10 px-2 font-medium hover:bg-warm/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-warm/50"
          >
            {v.name}
          </Link>
        ) : (
          <span key={v.id} className="font-medium">{v.name}</span>
        ),
      )}
      <span className="text-muted-foreground">{tail}</span>
    </p>
  );
}
