"use client";

import { Laptop, Monitor, Tablet, Tv, Printer, Smartphone, Package, type LucideIcon } from "lucide-react";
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
 * เลือกอุปกรณ์ด้วยการ์ด — ใช้ radio จริงซ่อนไว้ใต้ label เพื่อให้ได้ keyboard navigation
 * และ form semantics ฟรี (ลูกศรเลื่อนระหว่างตัวเลือกได้เองตามพฤติกรรมของ radio group)
 *
 * เครื่องที่ติดจองยังเลือกได้ ไม่ disable — ผู้ใช้อาจขอยืมวันหลังจากที่จองหมดแล้ว
 * ป้ายวันเป็นข้อมูลประกอบ การเช็คชนจริงทำฝั่ง server ตอน submit
 */
export function LoanDevicePicker({
  assets, value, onChange,
}: { assets: LoanableAsset[]; value: string; onChange: (v: string) => void }) {
  if (assets.length === 0) {
    return (
      <p className="rounded-xl border border-border bg-foreground/[0.02] px-3 py-6 text-center text-sm text-muted-foreground">
        ตอนนี้ยังไม่มีอุปกรณ์ที่เปิดให้ยืม — กรุณาติดต่อฝ่าย IT โดยตรง
      </p>
    );
  }

  return (
    <div role="radiogroup" aria-label="อุปกรณ์ที่ต้องการยืม" className="grid grid-cols-2 gap-2.5">
      {assets.map((a) => {
        const Icon = ICON[a.iconKey];
        const selected = String(a.id) === value;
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
              type="radio"
              name="loan-asset"
              value={a.id}
              checked={selected}
              onChange={(e) => onChange(e.target.value)}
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
            <span className="text-sm font-bold leading-tight text-foreground">{a.label}</span>
            {a.sublabel && <span className="mt-0.5 text-xs text-muted-foreground">{a.sublabel}</span>}
            <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
              {a.bookedUntil ? (
                <span className="rounded px-1.5 py-0.5 text-2xs font-semibold text-amber-600 dark:text-amber-400 bg-amber-500/15">
                  ติดจองถึง {formatDate(a.bookedUntil)}
                </span>
              ) : (
                <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-2xs font-semibold text-emerald-600 dark:text-emerald-400">
                  ว่าง
                </span>
              )}
              <span className="font-mono text-2xs text-muted-foreground/60">{a.assetId}</span>
            </span>
          </label>
        );
      })}
    </div>
  );
}
