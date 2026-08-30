"use client";

import { Laptop, Monitor, Tablet, Tv, Printer, Smartphone, Package, Check, type LucideIcon } from "lucide-react";
import { formatDate, cn } from "@/lib/utils";
import type { LoanDeviceIconKey } from "@/lib/utils/loan-device-label";

export type LoanableAsset = {
  id: number;
  assetId: string;
  label: string;
  sublabel: string;
  iconKey: LoanDeviceIconKey;
  imageUrl: string | null;
  bookedUntil: string | null;
  bookedPurpose: string | null;
};

// map คีย์ → ไอคอน ต้องทำฝั่ง client เท่านั้น — ส่ง component ข้าม server/client boundary ไม่ได้
const ICON: Record<LoanDeviceIconKey, LucideIcon> = {
  notebook: Laptop,
  desktop: Monitor,
  tablet: Tablet,
  tv: Tv,
  printer: Printer,
  monitor: Monitor,
  phone: Smartphone,
  other: Package,
};

/**
 * เลือกอุปกรณ์ได้หลายชิ้นด้วยการ์ด checkbox — ใช้ checkbox จริงซ่อนไว้ใต้ label เพื่อ keyboard navigation
 * เครื่องที่ติดจองยังเลือกได้ ไม่ disable — การเช็คชนจริงทำฝั่ง server ตอน submit ต่อเครื่อง
 */
export function LoanDevicePicker({
  assets, value, onToggle,
}: { assets: LoanableAsset[]; value: Set<number>; onToggle: (id: number) => void }) {
  if (assets.length === 0) {
    return (
      <p className="rounded-xl border border-border bg-foreground/[0.02] px-3 py-6 text-center text-sm text-muted-foreground">
        ตอนนี้ยังไม่มีอุปกรณ์ที่เปิดให้ยืม — กรุณาติดต่อฝ่าย IT โดยตรง
      </p>
    );
  }

  return (
    /* base grid-cols-1 ต้องมีเสมอ — เดิมมีแต่ grid-cols-2 ตายตัว ที่ 412px การ์ดเหลือ ~160px
       ชื่ออุปกรณ์ห่อ 3-4 บรรทัด (DESIGN.md §5 "grid ที่ไม่มี base") */
    <div role="group" aria-label="อุปกรณ์ที่ต้องการยืม (เลือกได้มากกว่า 1 ชิ้น)" className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
      {assets.map((a) => {
        const Icon = ICON[a.iconKey];
        const selected = value.has(a.id);
        return (
          <label
            key={a.id}
            className={cn(
              "flex cursor-pointer flex-col rounded-xl border p-3 transition-colors",
              "focus-within:ring-2 focus-within:ring-primary/40",
              selected ? "border-primary bg-primary/[0.07]" : "border-border bg-foreground/[0.02] hover:border-primary/40"
            )}
          >
            <input
              type="checkbox"
              checked={selected}
              onChange={() => onToggle(a.id)}
              className="sr-only"
            />
            <span className="mb-2 flex h-14 items-center justify-center overflow-hidden rounded-lg bg-foreground/[0.04]">
              {a.imageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={a.imageUrl} alt="" className="h-full w-full object-cover" />
              ) : (
                <Icon className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
              )}
            </span>
            {/* กล่องติ๊กที่มองเห็นจริง — input จริงเป็น sr-only (คงไว้เพื่อ keyboard/AT) เดิมสถานะ "เลือกแล้ว"
                สื่อด้วยสีขอบ/พื้นอย่างเดียว ซึ่งแทบมองไม่ออกในโหมดมืดและผิดกฎ "ห้ามสื่อสถานะด้วยสีอย่างเดียว"
                แพตเทิร์นเดียวกับ access-request-form.tsx (rounded-[5px] ตายตัว ไม่ใช้ --radius ที่กลมจน
                ดูเป็น radio) */}
            <span className="mb-1 flex items-center gap-2">
              <span
                aria-hidden="true"
                className={cn(
                  "flex h-5 w-5 shrink-0 items-center justify-center rounded-[5px] border transition-colors",
                  selected ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background/60"
                )}
              >
                {selected && <Check className="h-3.5 w-3.5" />}
              </span>
              <span className="min-w-0 flex-1 text-sm font-bold text-foreground">{a.label}</span>
            </span>
            {a.sublabel && <span className="mt-0.5 text-xs text-muted-foreground">{a.sublabel}</span>}
            <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
              {a.bookedUntil ? (
                <span className="rounded px-1.5 py-0.5 text-2xs font-semibold text-warm bg-warm/15">
                  ติดจองถึง {formatDate(a.bookedUntil)}
                </span>
              ) : (
                <span className="rounded bg-primary/15 px-1.5 py-0.5 text-2xs font-semibold text-primary">
                  ว่าง
                </span>
              )}
              <span className="font-mono text-2xs text-muted-foreground">{a.assetId}</span>
            </span>
          </label>
        );
      })}
    </div>
  );
}
