"use client";

import { Laptop, Monitor, Tablet, Tv, Printer, Smartphone, Package, Check, type LucideIcon } from "lucide-react";
import { formatDate } from "@/lib/utils";
import type { LoanDeviceIconKey } from "@/lib/utils/loan-device-label";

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
 * เลือกอุปกรณ์ได้หลายชิ้น — เครื่องละแถว กดได้ทั้งแถว (ธีม nx · .nxsf-lend ใน components/public/nx-public.css
 * แบบ: docs/mockups/service-parts-nx-minimal.html แบบ A ผู้ใช้เลือก 2569-10-07)
 * ช่องติ๊กจริงซ่อนอยู่ใต้แถวเพื่อให้ใช้คีย์บอร์ดได้ สถานะเลือกแสดงด้วยกล่องติ๊ก + ขอบ ไม่ใช่สีอย่างเดียว
 * เครื่องที่ติดจองยังเลือกได้ ไม่ disable — การเช็คชนจริงทำฝั่ง server ตอน submit ต่อเครื่อง
 */
export function LoanDevicePicker({
  assets, value, onToggle,
}: { assets: LoanableAsset[]; value: Set<number>; onToggle: (id: number) => void }) {
  if (assets.length === 0) {
    return <p className="nxsf-none">ตอนนี้ยังไม่มีอุปกรณ์ที่เปิดให้ยืม ติดต่อฝ่าย IT โดยตรง</p>;
  }

  return (
    <ul role="group" aria-label="อุปกรณ์ที่ต้องการยืม (เลือกได้มากกว่า 1 ชิ้น)" className="nxsf-lend">
      {assets.map((a) => {
        const Icon = ICON[a.iconKey];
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
                  {a.bookedUntil ? <span className="busy">ติดจองถึง {formatDate(a.bookedUntil)}</span> : <span>ว่าง</span>}
                  {a.deviceName && <code>{a.deviceName}</code>}
                  <code>{a.assetId}</code>
                </span>
              </span>
            </label>
          </li>
        );
      })}
    </ul>
  );
}
