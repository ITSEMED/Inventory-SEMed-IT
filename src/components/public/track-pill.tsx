import Link from "next/link";
import { Search, ArrowRight, ArrowLeft } from "lucide-react";
import { cn } from "@/lib/utils";
import type { PublicServiceDef } from "@/lib/public-services";

/**
 * ปุ่มเม็ดยา "ไปหน้าติดตามสถานะ" ของหน้าสาธารณะ — เดิมมี 4 ก๊อปปี้ที่ className ไม่ตรงกัน
 * (บางอันมี hover:shadow เรืองแสง บางอันไม่มี, บางอันเป็น <a> บางอันเป็น <Link>) รวมเป็นตัวเดียว
 * และเลือกใช้แบบ "มีเงา" กับ <Link> ให้ทุกที่ — เงาช่วยให้สังเกตว่ากดได้บนพื้นหลัง nebula มืด
 * และ <Link> ทำให้ย้ายหน้าแบบ client-side ไม่โหลดใหม่ทั้งหน้า
 *
 * direction: "forward" = จากฟอร์มไปหน้าติดตาม (ค้นหา → ลูกศรขวา)
 *            "back"    = จากหน้าผลลัพธ์กลับไปค้นหารหัสอื่น (ลูกศรซ้าย → ค้นหา)
 *
 * skin ออปชัน (2569-09-05) — หน้าสาธารณะที่มีสีประจำบริการส่ง service.skin มาแทนสีเขียวเริ่มต้น
 * ไม่ส่ง = พฤติกรรมเดิมทุกประการ (ยังมีที่เรียกไม่ส่ง skin อยู่)
 */
export function TrackPill({
  href = "/service",
  label,
  direction = "forward",
  skin,
}: {
  href?: string;
  label: string;
  direction?: "forward" | "back";
  skin?: PublicServiceDef["skin"];
}) {
  return (
    <Link
      href={href}
      className={cn(
        "inline-flex min-h-[44px] items-center gap-2 rounded-full border px-4 py-2 text-xs font-medium backdrop-blur-sm transition-all sm:min-h-0",
        skin
          ? cn(skin.pillBorder, skin.pillBg, skin.text, skin.pillHoverBorder, skin.pillHoverBg)
          : "border-primary/30 bg-primary/[0.07] text-primary hover:border-primary/50 hover:bg-primary/[0.12] dark:hover:shadow-[0_0_20px_-6px_hsl(var(--primary)/0.6)]",
      )}
    >
      {direction === "back" ? (
        <>
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          {label}
          <Search className="h-3.5 w-3.5" aria-hidden="true" />
        </>
      ) : (
        <>
          <Search className="h-3.5 w-3.5" aria-hidden="true" />
          {label}
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </>
      )}
    </Link>
  );
}
