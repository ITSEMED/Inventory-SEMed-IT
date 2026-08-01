import Link from "next/link";
import { Wrench, ShoppingCart, Laptop, ShieldCheck, ChevronRight, Search, type LucideIcon } from "lucide-react";
import { NebulaAmbient } from "@/components/layout/nebula-ambient";
import { CombinedTrackLookup } from "./combined-track-lookup";

export const metadata = {
  title: "SEMed IT Services — โรงพยาบาลซีเมดลีฟวิ่งแคร์",
  description: "แจ้งปัญหา ขอเบิกอุปกรณ์ ขอยืมอุปกรณ์ หรือติดตามสถานะเรื่องที่แจ้งไว้ — ไม่ต้องเข้าสู่ระบบ",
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
  { href: "/report-issue", icon: Wrench, title: "แจ้งปัญหา / แจ้งซ่อม", desc: "อุปกรณ์เสีย ใช้งานไม่ได้ หรือต้องการให้ช่าง IT เข้าตรวจ", accent: "amber" },
  { href: "/procurement-request", icon: ShoppingCart, title: "ขอเบิกอุปกรณ์", desc: "ขอเบิกของสิ้นเปลืองหรืออุปกรณ์ IT ใหม่", accent: "violet" },
  { href: "/loan-request", icon: Laptop, title: "ขอยืมอุปกรณ์", desc: "ยืมโน้ตบุ๊ก แท็บเล็ต หรืออุปกรณ์สำรองชั่วคราว", accent: "emerald" },
];

const ACCENT: Record<string, string> = {
  amber: "border-amber-500/25 bg-amber-500/10 text-amber-500",
  violet: "border-violet-500/25 bg-violet-500/10 text-violet-500",
  emerald: "border-emerald-500/25 bg-emerald-500/10 text-emerald-500",
  primary: "border-primary/25 bg-primary/10 text-primary",
};

export default function ServicePortalPage() {
  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-background px-4 py-10">
      <NebulaAmbient />
      <div className="relative z-10 w-full max-w-md">
        <div className="mb-8 flex flex-col items-center gap-4 text-center">
          <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10">
            <div className="absolute inset-0 rounded-2xl bg-primary/15 blur-md" />
            <ShieldCheck className="relative z-10 h-8 w-8 text-primary" />
          </div>
          <div>
            <h1 className="font-manrope text-2xl font-bold tracking-tight text-display">SEMed IT Services</h1>
            <p className="mt-1 text-xs tracking-wide text-muted-foreground">โรงพยาบาลซีเมดลีฟวิ่งแคร์ · วันนี้ต้องการทำอะไร?</p>
          </div>
        </div>

        <div className="space-y-3">
          {SERVICES.map((s, i) => {
            const Icon = s.icon;
            return (
              <Link
                key={s.href}
                href={s.href}
                className="surface surface-interactive flex min-h-[76px] animate-in fade-in slide-in-from-bottom-2 items-center gap-4 rounded-2xl p-4 duration-500"
                style={{ animationDelay: `${i * 80}ms`, animationFillMode: "both" }}
              >
                <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border ${ACCENT[s.accent]}`}>
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-manrope text-sm font-semibold text-foreground">{s.title}</span>
                  <span className="block text-xs text-muted-foreground">{s.desc}</span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              </Link>
            );
          })}
        </div>

        <div className="surface mt-4 animate-in fade-in slide-in-from-bottom-2 rounded-2xl p-5 duration-500"
          style={{ animationDelay: `${SERVICES.length * 80}ms`, animationFillMode: "both" }}>
          <div className="mb-3 flex items-center gap-2">
            <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${ACCENT.primary}`}>
              <Search className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <p className="font-manrope text-sm font-semibold text-foreground">ติดตามสถานะ</p>
              <p className="text-xs text-muted-foreground">ใช้รหัสติดตามเดียวกันได้ทั้งเรื่องแจ้งซ่อม / ขอเบิก / ขอยืม</p>
            </div>
          </div>
          <CombinedTrackLookup />
        </div>

        <div className="mt-6 flex flex-col items-center gap-1.5 text-center text-xs tracking-tight text-muted-foreground">
          <div className="flex items-center gap-1.5"><ShieldCheck className="h-3.5 w-3.5 text-primary/70" /> โรงพยาบาลซีเมดลีฟวิ่งแคร์ · IT Department</div>
          <p>ระบบนี้ไม่ต้องเข้าสู่ระบบ</p>
        </div>
      </div>
    </div>
  );
}
