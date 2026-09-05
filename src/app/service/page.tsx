import Link from "next/link";
import { Wrench, ShoppingCart, Laptop, ShieldCheck, ChevronRight, Search, KeyRound, Palette, type LucideIcon } from "lucide-react";
import { PublicShell } from "@/components/public/public-shell";
import { PublicFooter } from "@/components/public/public-footer";
import { CombinedTrackLookup } from "./combined-track-lookup";

export const metadata = {
  title: "SEMed IT Services — โรงพยาบาลซีเมดลีฟวิ่งแคร์",
  description: "แจ้งปัญหา แจ้งงานกราฟิก ขอเบิกอุปกรณ์ ขอยืมอุปกรณ์ ขอสิทธิ์ใช้งานระบบ หรือติดตามสถานะเรื่องที่แจ้งไว้ — ไม่ต้องเข้าสู่ระบบ",
};

/**
 * ทางเข้าเดียวสำหรับพนักงาน — เดิมมี 6 ลิงก์แยกกัน (report-issue / procurement-request / loan-request /
 * track / track-request / track-loan) ต้องปริ้น QR แยกและอธิบายว่าอันไหนใช้ตอนไหน รวมเป็นหน้าเดียวแปะ QR
 * อันเดียวได้ เพิ่มบริการใหม่ทีหลังก็แค่เพิ่มการ์ด ไม่ต้องปริ้น QR ใหม่ — ลิงก์เดิมทั้งหมดยังเข้าตรงได้เหมือนเดิม
 *
 * การ์ด "ติดตามสถานะ" เดิมมี 3 อันแยกตามประเภท (ซ่อม/เบิก/ยืม) ผู้แจ้งต้องรู้ก่อนว่าเรื่องของตัวเองเป็น
 * ประเภทไหนถึงจะกดถูกการ์ด ทั้งที่รหัสหน้าตาเหมือนกันหมด — รวมเป็นช่องค้นหาเดียว (CombinedTrackLookup)
 * ให้ resolveTrackToken() เดาประเภทให้แทน ดูรายละเอียดที่ src/lib/actions/track-lookup.ts
 */
const SERVICES: { href: string; icon: LucideIcon; title: string; desc: string; accent: string }[] = [
  { href: "/report-issue", icon: Wrench, title: "แจ้งปัญหาทั่วไป, HIS, CRM / แจ้งซ่อม", desc: "อุปกรณ์ IT เสีย ใช้งานไม่ได้ หรือปัญหาระบบ HIS/CRM ให้ช่าง/ผู้ดูแลระบบเข้าตรวจ", accent: "amber" },
  { href: "/design-request", icon: Palette, title: "แจ้งออกแบบสั่งทำงานกราฟิก", desc: "ป้ายไวนิล อินโฟกราฟิก สื่อประชาสัมพันธ์ และสิ่งพิมพ์อื่นๆ", accent: "rose" },
  { href: "/procurement-request", icon: ShoppingCart, title: "ขอเบิกอุปกรณ์", desc: "ขอเบิกของสิ้นเปลืองหรืออุปกรณ์ IT ใหม่", accent: "violet" },
  { href: "/loan-request", icon: Laptop, title: "ขอยืมอุปกรณ์", desc: "ยืมโน้ตบุ๊ก แท็บเล็ต หรืออุปกรณ์สำรองชั่วคราว", accent: "emerald" },
  { href: "/access-request", icon: KeyRound, title: "ขอสิทธิ์การใช้งานระบบสารสนเทศ", desc: "ขอสิทธิ์เข้าใช้งานระบบสารสนเทศ/แอปพลิเคชัน", accent: "sky" },
];

const ACCENT: Record<string, string> = {
  amber: "border-warm/25 bg-warm/10 text-warm",
  violet: "border-violet/25 bg-violet/10 text-violet",
  emerald: "border-primary/25 bg-primary/10 text-primary",
  primary: "border-primary/25 bg-primary/10 text-primary",
  sky: "border-sky/25 bg-sky/10 text-sky",
  rose: "border-destructive/25 bg-destructive/10 text-destructive",
};

export default function ServicePortalPage() {
  return (
    <PublicShell width="md">
      <div className="mb-8 flex flex-col items-center gap-4 text-center">
        <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10">
          <div className="absolute inset-0 rounded-2xl bg-primary/15 blur-md" />
          <ShieldCheck className="relative z-10 h-8 w-8 text-primary" />
        </div>
        <div>
          <h1 className="font-manrope text-2xl font-bold tracking-tight text-display">SEMed IT Services</h1>
          <p className="mt-1 text-sm tracking-wide text-muted-foreground">โรงพยาบาลซีเมดลีฟวิ่งแคร์ · วันนี้ต้องการทำอะไร?</p>
        </div>
      </div>

      <div className="space-y-3">
        {SERVICES.map((s, i) => {
          const Icon = s.icon;
          return (
            <Link
              key={s.href}
              href={s.href}
              className="surface surface-interactive surface-opaque flex min-h-[76px] animate-in fade-in slide-in-from-bottom-2 items-center gap-4 rounded-2xl p-4 duration-500"
              style={{ animationDelay: `${i * 80}ms`, animationFillMode: "both" }}
            >
              <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border ${ACCENT[s.accent]}`}>
                <Icon className="h-5 w-5" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-manrope text-sm font-semibold text-foreground">{s.title}</span>
                <span className="block text-sm text-muted-foreground">{s.desc}</span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            </Link>
          );
        })}
      </div>

      <div className="surface surface-opaque mt-4 animate-in fade-in slide-in-from-bottom-2 rounded-2xl p-5 duration-500"
        style={{ animationDelay: `${SERVICES.length * 80}ms`, animationFillMode: "both" }}>
        <div className="mb-3 flex items-center gap-2">
          <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${ACCENT.primary}`}>
            <Search className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <p className="font-manrope text-sm font-semibold text-foreground">ติดตามสถานะ</p>
            <p className="text-sm text-muted-foreground">ใช้รหัสติดตามเดียวกันได้ทั้งเรื่องแจ้งซ่อม / งานกราฟิก / ขอเบิก / ขอยืม / ขอสิทธิ์ใช้งานระบบ</p>
          </div>
        </div>
        <CombinedTrackLookup />
      </div>

        <PublicFooter />
    </PublicShell>
  );
}
