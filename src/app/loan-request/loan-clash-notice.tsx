"use client";

import { formatRangeTH, type BookingRange } from "@/lib/loans/booking-ranges.pure";
import type { LoanableAsset } from "./loan-device-picker";

/**
 * กล่องเตือนใต้ช่องวันที่ เมื่อช่วงที่เลือกชนคิวจองของเครื่องที่เลือก — ใช้ทั้งฟอร์มสาธารณะ /loan-request
 * และหน้าต่าง "สร้างรายการยืม" ของเจ้าหน้าที่ (แบบ A ของ docs/mockups/loan-booking-calendar-nx-minimal.html)
 * submitted = กดส่งแล้วยังชน → สีผิดพลาด (role=alert) · ข้อความคิดจาก clashes ปัจจุบันเสมอ
 * สไตล์: .nasx .nxsf-clash (nx-public.css) และ .dialog-content .nxsf-clash (nx-loans.css)
 */
export function LoanClashNotice({ id, clashes, suggestion, submitted, currentYear, onRemove, onUseSuggestion }: {
  id?: string;
  clashes: { asset: LoanableAsset; ranges: BookingRange[] }[];
  suggestion: BookingRange | null;
  submitted: boolean;
  currentYear: number;
  onRemove: (assetId: number) => void;
  onUseSuggestion: (range: BookingRange) => void;
}) {
  if (clashes.length === 0) return null;
  return (
    <div id={id} role={submitted ? "alert" : "status"} className={submitted ? "nxsf-clash err" : "nxsf-clash"}>
      <p className="hd">
        ช่วงวันที่ที่เลือกชนกับคิวจอง {clashes.length} เครื่อง{submitted && " — เปลี่ยนวันที่หรือเอาเครื่องที่ชนออกก่อนบันทึก"}
      </p>
      <ul>
        {clashes.map(({ asset, ranges }) => (
          <li key={asset.id}>
            <span><b>{asset.deviceName ?? asset.assetId}</b> · {asset.label} ติดคิว {ranges.map((r, i) => <em key={r.from}>{i > 0 && ", "}{formatRangeTH(r, currentYear)}</em>)}</span>
            <button type="button" className="nx-chip" onClick={() => onRemove(asset.id)}>เอาเครื่องนี้ออก</button>
          </li>
        ))}
      </ul>
      {suggestion && (
        <button type="button" className="nx-chip" onClick={() => onUseSuggestion(suggestion)}>
          ใช้วันที่ {formatRangeTH(suggestion, currentYear)} แทน (ว่างทุกเครื่อง)
        </button>
      )}
    </div>
  );
}

/** คำอธิบายใต้ปฏิทินว่าวันที่ปิดเป็นคิวของเครื่องไหน */
export function bookedNote(picked: readonly LoanableAsset[]): string | undefined {
  const tags = picked.filter((a) => a.bookings.length > 0).map((a) => a.deviceName ?? a.assetId);
  return tags.length ? `มีคนจองแล้ว เลือกไม่ได้ · ${tags.join(", ")}` : undefined;
}
