import Link from "@/components/ui/link";
import { FileQuestion, Home } from "lucide-react";
import { nxFontVars } from "@/styles/nx-fonts";
import "@/styles/nx-theme.css";
import "@/styles/nx-status.css";

/**
 * 404 กลาง — ก่อนหน้านี้ไม่มีไฟล์นี้เลยทั้งแอป ทุก URL ที่ไม่มีจริง (เช่น asset/loan/ticket ที่ถูกลบ
 * หรือพิมพ์ผิด) ตกไปที่หน้า 404 ดิบภาษาอังกฤษของ Next ไม่มีเมนู ไม่มีทางกลับ — ครอบคลุมทั้งหน้า
 * public (เช่น /track/[token] ที่ไม่มีจริง) และหน้าที่ล็อกอินแล้ว (เช่น /assets/item/xxx ที่ถูกลบ)
 * ธีม nx (2569-10-20): หน้าตาอยู่ที่ styles/nx-status.css (ใช้ร่วมกับ (main)/error.tsx)
 */
export default function NotFound() {
  return (
    <div className={`nasx nxst nxst-full ${nxFontVars}`}>
      <div className="nxst-card">
        <span className="nxst-ic"><FileQuestion aria-hidden="true" /></span>
        <span className="nxst-code">404</span>
        <h1>ไม่พบหน้านี้</h1>
        <p>ลิงก์นี้อาจพิมพ์ผิด หรือรายการที่ต้องการดูถูกลบ/ย้ายไปแล้ว</p>
        <div className="nxst-act">
          <Link href="/dashboard" className="nxst-btn solid"><Home aria-hidden="true" /> กลับหน้าหลัก</Link>
          <Link href="/service" className="nxst-btn">หน้าบริการ IT</Link>
        </div>
      </div>
    </div>
  );
}
