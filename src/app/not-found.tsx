import Link from "next/link";
import { FileQuestion, Home } from "lucide-react";

/**
 * 404 กลาง — ก่อนหน้านี้ไม่มีไฟล์นี้เลยทั้งแอป ทุก URL ที่ไม่มีจริง (เช่น asset/loan/ticket ที่ถูกลบ
 * หรือพิมพ์ผิด) ตกไปที่หน้า 404 ดิบภาษาอังกฤษของ Next ไม่มีเมนู ไม่มีทางกลับ — ครอบคลุมทั้งหน้า
 * public (เช่น /track/[token] ที่ไม่มีจริง) และหน้าที่ล็อกอินแล้ว (เช่น /assets/item/xxx ที่ถูกลบ)
 */
export default function NotFound() {
  return (
    <div className="flex min-h-screen min-h-dvh flex-col items-center justify-center gap-4 bg-background p-6 text-center">
      <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-primary/30 bg-primary/10">
        <FileQuestion className="h-7 w-7 text-primary" />
      </div>
      <div>
        <h1 className="font-manrope text-lg font-bold text-foreground">ไม่พบหน้านี้</h1>
        <p className="mt-1 max-w-md text-sm text-muted-foreground">
          ลิงก์นี้อาจพิมพ์ผิด หรือรายการที่ต้องการดูถูกลบ/ย้ายไปแล้ว
        </p>
      </div>
      <Link
        href="/dashboard"
        className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-all hover:brightness-110"
      >
        <Home className="h-4 w-4" /> กลับหน้าหลัก
      </Link>
    </div>
  );
}
