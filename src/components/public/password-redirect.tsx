import Link from "@/components/ui/link";
import { ArrowRight, Lock } from "lucide-react";
import { PUBLIC_SERVICES } from "@/lib/public-services";

/**
 * ส่งต่อเรื่อง "ลืมรหัสผ่าน / บัญชีถูกล็อก / เข้าระบบไม่ได้" ไปช่องแจ้งซ่อมของ IT (มี SLA + นับ KPI M2)
 * แทนที่จะยื่นเป็นคำขอสิทธิ์ (FM-IT-01/09 ที่ต้องผ่านสายอนุมัติ 4 ขั้นและยิง LINE หาผู้อนุมัติ)
 * แบบ B ของ docs/mockups/access-not-password-nx-minimal.html (ผู้ใช้เลือก 2569-10-24)
 * full = แทนฟอร์มทั้งใบเมื่อเลือกประเภท "ลืมรหัสผ่าน" · slim = ใต้ช่องเหตุผลเมื่อพิมพ์คำที่เข้าข่าย
 */
export function PasswordRedirect({ slim = false }: { slim?: boolean }) {
  return (
    <div className={slim ? "nxsf-redirect slim" : "nxsf-redirect"} role={slim ? "note" : "region"} aria-label={slim ? undefined : "เรื่องลืมรหัสผ่าน"}>
      <p className="hd">
        <Lock aria-hidden="true" />
        <span>{slim ? "ถ้าเป็นเรื่องลืมรหัสผ่านหรือบัญชีถูกล็อก แจ้ง IT ได้เลย ไม่ต้องรออนุมัติ" : "ลืมรหัสผ่าน บัญชีถูกล็อก หรือเข้าระบบไม่ได้ ไม่ต้องใช้ฟอร์มนี้"}</span>
      </p>
      {!slim && (
        <p>
          ฟอร์มนี้สำหรับขอ user ใหม่ หรือเพิ่ม/ลดสิทธิ์ ซึ่งต้องผ่านผู้อนุมัติหลายขั้น
          เรื่องรหัสผ่าน (Microsoft 365, HIS, คอมพิวเตอร์) ฝ่าย IT รีเซ็ตให้ได้ทันที
        </p>
      )}
      <Link className="go" href={PUBLIC_SERVICES.repair.href}>
        {slim ? "ไปแจ้ง IT" : "แจ้ง IT ให้รีเซ็ตรหัสผ่าน"}
        <ArrowRight aria-hidden="true" />
      </Link>
    </div>
  );
}
