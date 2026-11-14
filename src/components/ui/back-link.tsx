import Link from "@/components/ui/link";
import { ArrowLeft } from "lucide-react";
import { cn } from "@/lib/utils";
import type { PublicServiceDef } from "@/lib/public-services";

/**
 * ปุ่ม "← กลับ..." มาตรฐานของทั้งแอป — pill ที่มองเห็นชัดว่ากดได้ (ก่อนหน้านี้แต่ละหน้าใช้
 * text-xs text-muted-foreground เขียนซ้ำกันเอง เล็ก+จางเกินจะสังเกตว่าคลิกได้)
 * border-primary/25 + bg-primary/[0.06] แทน border-border + bg-card/60 เดิม — คอนทราสต์เดิมจางเกินไป
 * บนพื้นหลัง nebula มืด ทำให้สังเกตยากว่ากดได้
 */
/**
 * whitespace-nowrap สำคัญ: pill นี้สูงคงที่ (h-11/h-9) ถ้าปล่อยให้ป้ายยาว ๆ ขึ้นบรรทัดใหม่ ตัวหนังสือ
 * จะทะลุออกนอกกรอบวงรี — เจอจริงที่หน้าทะเบียนซอฟต์แวร์บนมือถือ ป้าย "กลับทะเบียนซอฟต์แวร์" แตกเป็น
 * 3 บรรทัดล้นออกจาก pill เพราะมันเป็น flex item เดียวในแถวที่ยอมหดได้ จึงรับแรงบีบทั้งหมดไว้เอง
 * (ผู้ใช้แจ้ง 2569-08-30) — แถวที่ครอบต้องมี flex-wrap ควบคู่ไปด้วย
 */
// 2569-09-03 — minimal modern pass (ฝั่งสว่างเท่านั้น): เอาเรืองแสง hover ออกในโหมดสว่าง (dark:
// เท่านั้น) border/bg ที่เปลี่ยนตอน hover ก็บอกสถานะกดได้ชัดอยู่แล้วโดยไม่ต้องมีแสงเรือง
export const BACK_PILL_CLASS =
  "group inline-flex h-11 sm:h-9 items-center gap-1.5 whitespace-nowrap rounded-full border border-primary/25 bg-primary/[0.06] px-3.5 text-sm font-semibold text-foreground backdrop-blur-sm transition-[border-color,background-color,box-shadow] hover:border-primary/45 hover:bg-primary/[0.08] dark:hover:shadow-[0_0_18px_-8px_hsl(var(--primary)/0.6)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40";

/** เนื้อในของปุ่มย้อนกลับ (ลูกศร + label) — ใช้ร่วมกันระหว่าง BackLink (มี href แน่นอน) และ BackButton (router.back())
 * arrowClassName ออปชัน — หน้าสาธารณะที่ตั้งสีบริการไว้ส่ง skin.text มาแทน text-primary เริ่มต้น */
export function BackPillInner({ label, arrowClassName }: { label: string; arrowClassName?: string }) {
  return (
    <>
      <ArrowLeft className={cn("h-4 w-4 transition-transform group-hover:-translate-x-0.5", arrowClassName ?? "text-primary")} aria-hidden="true" />
      {label}
    </>
  );
}

/**
 * skin ออปชัน (2569-09-05) — หน้าสาธารณะที่มีสีประจำบริการ (ดู src/lib/public-services.ts) ส่ง
 * service.skin มาแทนที่ border/bg/hover สีเขียวเริ่มต้น ไม่ส่ง = พฤติกรรมเดิมทุกประการ (ปุ่มนี้ถูก
 * เรียกอยู่ ~40 จุดใน (main) ต้องไม่กระทบของเดิมแม้แต่จุดเดียว)
 */
export function BackLink({
  href,
  label,
  className,
  skin,
}: {
  href: string;
  label: string;
  className?: string;
  skin?: PublicServiceDef["skin"];
}) {
  const skinClass = skin
    ? cn(skin.pillBorder, skin.pillBg, skin.pillHoverBorder, skin.pillHoverBg)
    : undefined;
  return (
    <Link href={href} className={cn(BACK_PILL_CLASS, skinClass, className)}>
      <BackPillInner label={label} arrowClassName={skin?.text} />
    </Link>
  );
}
