import Link from "next/link";
import { Cpu, ClipboardCheck, Boxes, ArrowRight } from "lucide-react";

export const metadata = {
  title: "SEMed IT — เลือกระบบ",
  description: "เลือกเข้าใช้งาน: ระบบตรวจอุปกรณ์ IT ประจำวัน หรือ ระบบคลังทรัพย์สิน IT",
};

const INSPECTION_URL = process.env.NEXT_PUBLIC_INSPECTION_URL ?? "https://semed-it-daily-check.vercel.app/";

export default function Portal() {
  return (
    <main className="relative flex min-h-screen flex-col overflow-hidden bg-background px-4 py-10 md:px-8">
      {/* ── nebula ambient ── */}
      <div className="pointer-events-none absolute inset-0 z-0" aria-hidden style={{ background: "radial-gradient(900px 640px at 12% -8%, rgba(34,197,150,0.16), transparent 55%), radial-gradient(900px 640px at 92% 108%, rgba(60,120,255,0.20), transparent 55%)" }} />
      <div className="pointer-events-none absolute -left-32 top-10 z-0 h-96 w-96 rounded-full bg-emerald-500/10 blur-[120px]" aria-hidden />
      <div className="pointer-events-none absolute -right-32 bottom-10 z-0 h-96 w-96 rounded-full bg-primary/15 blur-[120px]" aria-hidden />

      {/* ── header ── */}
      <div className="relative z-10 mb-10 flex flex-col items-center gap-4 text-center md:mb-14">
        <div className="relative flex h-14 w-14 items-center justify-center rounded-2xl border border-primary/30 bg-gradient-to-br from-primary/25 to-violet-500/10 shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_8px_24px_-10px_hsl(var(--primary)/0.7)]">
          <Cpu className="h-7 w-7 text-primary" aria-hidden />
        </div>
        <div>
          <h1 className="text-gradient font-manrope text-2xl font-bold tracking-tight md:text-3xl">SEMed IT</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">เลือกระบบที่ต้องการเข้าใช้งาน · บริษัท เซเมด จำกัด</p>
        </div>
      </div>

      {/* ── two choices ── */}
      <div className="relative z-10 mx-auto grid w-full max-w-4xl flex-1 items-stretch gap-5 md:grid-cols-2 md:gap-6">
        {/* ซ้าย — ตรวจระบบประจำวัน */}
        <a
          href={INSPECTION_URL}
          aria-label="เข้าระบบตรวจอุปกรณ์ IT ประจำวัน"
          className="group relative flex min-h-[220px] flex-col justify-between overflow-hidden rounded-3xl border border-emerald-500/25 bg-gradient-to-br from-emerald-500/[0.12] via-teal-500/[0.06] to-transparent p-7 transition-transform duration-300 hover:-translate-y-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/60 md:p-8"
        >
          <div className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-emerald-400/15 blur-3xl transition-opacity duration-300 group-hover:opacity-100 md:opacity-60" aria-hidden />
          <div className="relative">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-emerald-500/30 bg-emerald-500/15 text-emerald-500 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]">
              <ClipboardCheck className="h-6 w-6" aria-hidden />
            </span>
            <h2 className="mt-4 font-manrope text-xl font-bold tracking-tight text-foreground md:text-2xl">ตรวจระบบ IT ประจำวัน</h2>
            <p className="mt-1.5 text-sm text-muted-foreground">ตรวจเช็คอุปกรณ์ / ระบบสารสนเทศ ประจำวัน (Daily Inspection)</p>
          </div>
          <span className="relative mt-6 inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-500 transition-transform duration-300 group-hover:translate-x-1">
            เข้าสู่ระบบตรวจ <ArrowRight className="h-4 w-4" aria-hidden />
          </span>
        </a>

        {/* ขวา — คลังทรัพย์สิน */}
        <Link
          href="/dashboard"
          aria-label="เข้าระบบคลังทรัพย์สิน IT (Inventory)"
          className="group relative flex min-h-[220px] flex-col justify-between overflow-hidden rounded-3xl border border-primary/25 bg-gradient-to-br from-primary/[0.14] via-violet-500/[0.07] to-transparent p-7 transition-transform duration-300 hover:-translate-y-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 md:p-8"
        >
          <div className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-primary/20 blur-3xl transition-opacity duration-300 group-hover:opacity-100 md:opacity-60" aria-hidden />
          <div className="relative">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-primary/30 bg-primary/15 text-primary shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]">
              <Boxes className="h-6 w-6" aria-hidden />
            </span>
            <h2 className="mt-4 font-manrope text-xl font-bold tracking-tight text-foreground md:text-2xl">ระบบคลังทรัพย์สิน IT</h2>
            <p className="mt-1.5 text-sm text-muted-foreground">จัดการทรัพย์สิน · สต๊อก · ซ่อม · งบประมาณ · Ticket (Inventory)</p>
          </div>
          <span className="relative mt-6 inline-flex items-center gap-1.5 text-sm font-semibold text-primary transition-transform duration-300 group-hover:translate-x-1">
            เข้าสู่ระบบคลัง <ArrowRight className="h-4 w-4" aria-hidden />
          </span>
        </Link>
      </div>

      <p className="relative z-10 mt-10 text-center text-[11px] text-muted-foreground">© บริษัท เซเมด จำกัด · IT Department</p>
    </main>
  );
}
