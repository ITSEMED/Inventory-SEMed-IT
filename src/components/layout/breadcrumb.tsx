import Link from "@/components/ui/link";
import { ChevronRight } from "lucide-react";

/**
 * เส้นทางว่า "อยู่ตรงไหนของระบบ" — ใช้เฉพาะหน้ารายละเอียดที่ลึกจากหน้ารวม
 *
 * รับ `items` แบบระบุตรง ๆ **ไม่ไล่จาก `usePathname()`** โดยตั้งใจ: segment สุดท้ายเป็นรหัสทึบ
 * (`11001005`, `PR-20260802-0001`) ถ้าไล่เองจะได้ crumb เป็นรหัสดิบ หรือไม่ก็ต้อง query DB
 * ต่อ segment ทุกครั้งที่ render — ส่ง prop จาก server component ที่โหลด record อยู่แล้วไม่มีต้นทุน
 *
 * ใช้คู่กับ `<BackLink>` ได้ ไม่ซ้ำซ้อนกัน: breadcrumb ตอบ "อยู่ตรงไหน" ส่วน BackLink ตอบ "มาจากไหน"
 */
export type Crumb = { label: string; href?: string };

export function Breadcrumb({ items }: { items: Crumb[] }) {
  if (items.length === 0) return null;
  return (
    <nav aria-label="เส้นทางหน้า">
      <ol className="flex flex-wrap items-center gap-1 text-2xs text-muted-foreground">
        {items.map((c, i) => {
          const last = i === items.length - 1;
          return (
            <li key={`${c.label}-${i}`} className="flex items-center gap-1">
              {i > 0 && <ChevronRight className="h-3 w-3 shrink-0 opacity-60" aria-hidden="true" />}
              {c.href && !last ? (
                <Link href={c.href} className="rounded transition-colors hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
                  {c.label}
                </Link>
              ) : (
                <span className={last ? "font-medium text-foreground" : undefined} aria-current={last ? "page" : undefined}>
                  {c.label}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
