"use client";

import Link from "next/link";
import { ChevronDown, FileBarChart } from "lucide-react";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { REPAIR_REPORT_LINKS } from "@/lib/repair-report-links";

/**
 * มือถือ: รวมลิงก์รายงาน 4 ปุ่มเป็นเมนูเดียว — เดิมปุ่มรายงานกินจอแรกของ /repairs ทั้งจอ ใบซ่อมที่กำลังทำ
 * ต้องเลื่อนเกือบ 2 จอกว่าจะเห็น (ไล่ดูหน้างานบริการบนมือถือ 2569-09-29) · จอ sm ขึ้นไปยังเป็นปุ่มเรียงเหมือนเดิม
 */
export function RepairReportsMenu({ className }: { className?: string }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className={cn(
          "inline-flex min-h-11 touch-manipulation items-center gap-1.5 rounded-xl border border-border bg-card/70 px-3.5 py-2 text-xs font-medium text-muted-foreground backdrop-blur transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 data-[state=open]:border-primary/40 data-[state=open]:text-foreground",
          className,
        )}
      >
        <FileBarChart className="h-3.5 w-3.5" aria-hidden="true" /> รายงาน
        <ChevronDown className="h-3.5 w-3.5 transition-transform [[data-state=open]_&]:rotate-180" aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        {REPAIR_REPORT_LINKS.map(({ href, label, icon: Icon }) => (
          <DropdownMenuItem key={href} asChild className="min-h-11 text-sm">
            <Link href={href}>
              <Icon className="h-4 w-4 text-muted-foreground" aria-hidden="true" /> {label}
            </Link>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
