import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * ปุ่ม "← กลับ..." มาตรฐานของทั้งแอป — pill ที่มองเห็นชัดว่ากดได้ (ก่อนหน้านี้แต่ละหน้าใช้
 * text-xs text-muted-foreground เขียนซ้ำกันเอง เล็ก+จางเกินจะสังเกตว่าคลิกได้)
 */
export function BackLink({ href, label, className }: { href: string; label: string; className?: string }) {
  return (
    <Link
      href={href}
      className={cn(
        "group inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-card/60 px-3.5 text-sm font-semibold text-foreground backdrop-blur-sm transition-all",
        "hover:border-primary/45 hover:bg-primary/[0.08] hover:shadow-[0_0_18px_-8px_hsl(var(--primary)/0.6)]",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
        className
      )}
    >
      <ArrowLeft className="h-3.5 w-3.5 text-primary transition-transform group-hover:-translate-x-0.5" aria-hidden="true" />
      {label}
    </Link>
  );
}
