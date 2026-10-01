"use client";

import Link from "next/link";
import * as RP from "@radix-ui/react-popover";
import { cn } from "@/lib/utils";

/**
 * ช่องสถานะ 1 งวดในตารางภาพรวม — แตะ/คลิกแล้วเห็นค่าจริง (K11)
 * เดิมค่าอยู่ใน `title` อย่างเดียว ซึ่งมือถือไม่มี hover จึงไม่มีทางเห็นเลขเลย
 * ปุ่มคงขนาดเดิม 28px (ตารางมี 13 คอลัมน์) แต่พื้นที่กดขยายด้วย .tap-target
 */
export function KpiHeatCell({ className, glyph, locked, periodLabel, statusLabel, valueText, href }: {
  className: string;
  glyph: string;
  locked: boolean;
  periodLabel: string;
  statusLabel: string;
  /** ค่า KPI ที่จัดรูปแบบแล้ว — null = ยังไม่มีค่า */
  valueText: string | null;
  href: string;
}) {
  return (
    <RP.Root>
      <RP.Trigger
        className={cn(
          "tap-target mx-auto flex h-7 w-7 items-center justify-center rounded-md border text-2xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50",
          className,
        )}
        aria-label={`${periodLabel}: ${statusLabel}${valueText ? ` (${valueText})` : ""}`}
      >
        <span aria-hidden>{locked ? "🔒" : glyph}</span>
      </RP.Trigger>
      <RP.Portal>
        <RP.Content
          side="top"
          sideOffset={6}
          collisionPadding={12}
          className="pointer-events-auto z-[120] w-52 rounded-xl border border-border bg-popover p-3 text-xs shadow-[0_18px_50px_-18px_rgba(0,0,0,0.55)]"
        >
          <p className="font-semibold text-foreground">{periodLabel}</p>
          <p className="mt-1 text-muted-foreground">{statusLabel}</p>
          <p className="mt-1 text-base font-semibold tabular-nums text-foreground">{valueText ?? "—"}</p>
          {locked && <p className="mt-1 text-2xs text-violet">ส่งรายงานแล้ว (ล็อกค่า)</p>}
          <Link href={href} className="mt-2 inline-block min-h-8 text-primary underline-offset-4 hover:underline">
            เปิดใบ KPI →
          </Link>
          <RP.Arrow className="fill-popover" />
        </RP.Content>
      </RP.Portal>
    </RP.Root>
  );
}
