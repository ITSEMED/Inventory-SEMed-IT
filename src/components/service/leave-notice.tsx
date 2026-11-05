import { Info } from "lucide-react";
import type { LeaveNotice } from "@/lib/service-leave-server";
import "./leave-notice.css";

/**
 * ประกาศ "ผู้ให้บริการไม่อยู่" บนหน้าสาธารณะ — ขึ้นเฉพาะวันที่มีวันลาที่ติ๊กประกาศไว้ (ตั้งที่ /settings/service-desk แท็บวันลา)
 * ผู้แจ้งยังส่งคำร้องได้ตามปกติ แค่รู้ล่วงหน้าว่าจะเริ่มดำเนินการเมื่อไร
 */
export function LeaveNoticeBanner({ notices, label }: { notices: LeaveNotice[]; label?: (n: LeaveNotice) => string }) {
  if (notices.length === 0) return null;
  return (
    <div className="lvn-wrap">
      {notices.map((n) => (
        <div key={n.streamCode} className="lvn" role="status">
          <Info aria-hidden="true" />
          <div>
            {label ? label(n) : `เจ้าหน้าที่ ${n.streamName}`} ไม่อยู่{n.partText ? `${n.partText}` : ""}วันที่ {n.rangeText} เรื่องที่แจ้งจะเริ่มดำเนินการ <b>{n.resumeText}</b>
            {n.note && <small>{n.note}</small>}
          </div>
        </div>
      ))}
    </div>
  );
}
