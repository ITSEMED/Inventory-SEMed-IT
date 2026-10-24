"use client";

import { Laptop, Monitor, Tablet, Tv, Printer, Smartphone, Package, Check, CalendarDays, type LucideIcon } from "lucide-react";
import { formatDate } from "@/lib/utils";
import type { LoanDeviceIconKey } from "@/lib/utils/loan-device-label";
import { formatRangeTH, type BookingRange } from "@/lib/loans/booking-ranges.pure";

export type LoanableAsset = {
  id: number;
  assetId: string;
  label: string;
  /** ชื่อเครื่องที่ IT ตั้ง (Asset.deviceName เช่น NB-10-01) — null = ไม่แสดงเพิ่ม */
  deviceName: string | null;
  sublabel: string;
  iconKey: LoanDeviceIconKey;
  imageUrl: string | null;
  bookedUntil: string | null;
  /** คิวที่ยังไม่จบ (รวมช่วงที่ทำให้ไม่ว่างวันนี้) — ช่วงวันที่ล้วน ไม่มีชื่อผู้ยืม/เหตุผล */
  bookings: BookingRange[];
};

/** คิวจองที่แสดงในแถว — ไม่ซ้ำกับช่วงที่บอกไปแล้วใน "ไม่ว่างวันนี้ ถึง …" */
const QUEUE_SHOWN = 2;
function futureQueue(a: LoanableAsset): BookingRange[] {
  const until = a.bookedUntil?.slice(0, 10);
  return until ? a.bookings.filter((r) => r.from > until) : a.bookings;
}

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
 * เลือกอุปกรณ์ได้หลายชิ้น — เครื่องละแถว กดได้ทั้งแถว (ธีม nx · .nxsf-lend ใน components/public/nx-public.css
 * แบบ: docs/mockups/service-parts-nx-minimal.html แบบ A ผู้ใช้เลือก 2569-10-07)
 * ช่องติ๊กจริงซ่อนอยู่ใต้แถวเพื่อให้ใช้คีย์บอร์ดได้ สถานะเลือกแสดงด้วยกล่องติ๊ก + ขอบ ไม่ใช่สีอย่างเดียว
 * เครื่องที่ติดจองยังเลือกได้ ไม่ disable — การเช็คชนจริงทำฝั่ง server ตอน submit ต่อเครื่อง
 * บรรทัด "คิวจอง" (แบบ A ของ docs/mockups/loan-booking-calendar-nx-minimal.html) บอกการจองล่วงหน้า 2 ช่วงแรก
 * currentYear (ค.ศ.) ใช้ตัดปีออกจากช่วงในปีนี้ — ผู้เรียกที่ render ฝั่ง server ส่งค่าที่คิดตามเวลาไทยมา
 */
export function LoanDevicePicker({
  assets, value, onToggle, currentYear = new Date().getFullYear(),
}: { assets: LoanableAsset[]; value: Set<number>; onToggle: (id: number) => void; currentYear?: number }) {
  if (assets.length === 0) {
    return <p className="nxsf-none">ตอนนี้ยังไม่มีอุปกรณ์ที่เปิดให้ยืม ติดต่อฝ่าย IT โดยตรง</p>;
  }

  return (
    <ul role="group" aria-label="อุปกรณ์ที่ต้องการยืม (เลือกได้มากกว่า 1 ชิ้น)" className="nxsf-lend">
      {assets.map((a) => {
        const Icon = ICON[a.iconKey];
        const queue = futureQueue(a);
        return (
          <li key={a.id}>
            <label>
              <input type="checkbox" checked={value.has(a.id)} onChange={() => onToggle(a.id)} />
              <i aria-hidden="true"><Check strokeWidth={2.4} /></i>
              <span className="pic" aria-hidden="true">
                {a.imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={a.imageUrl} alt="" />
                ) : (
                  <Icon strokeWidth={1.7} />
                )}
              </span>
              <span className="tx">
                <b>{a.label}</b>
                {a.sublabel && a.sublabel !== a.deviceName && <small>{a.sublabel}</small>}
                <span className="st">
                  {a.bookedUntil ? <span className="busy">ไม่ว่างวันนี้ ถึง {formatDate(a.bookedUntil)}</span> : <span>ว่างวันนี้</span>}
                  {a.deviceName && <code>{a.deviceName}</code>}
                  <code>{a.assetId}</code>
                </span>
                <span className={queue.length ? "q" : "q none"}>
                  <CalendarDays strokeWidth={2} aria-hidden="true" />
                  {queue.length ? (
                    <span>
                      คิวจอง{" "}
                      {queue.slice(0, QUEUE_SHOWN).map((r, i) => (
                        <span key={r.from}>{i > 0 && " · "}<em>{formatRangeTH(r, currentYear)}</em></span>
                      ))}
                      {queue.length > QUEUE_SHOWN && ` · +อีก ${queue.length - QUEUE_SHOWN} ช่วง`}
                    </span>
                  ) : "ยังไม่มีคิวจองล่วงหน้า"}
                </span>
              </span>
            </label>
          </li>
        );
      })}
    </ul>
  );
}
