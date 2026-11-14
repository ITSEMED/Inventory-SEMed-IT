"use client";

import Link from "@/components/ui/link";
import { ListChecks, MoreHorizontal, QrCode, Settings } from "lucide-react";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from "@/components/ui/dropdown-menu";

/**
 * เครื่องมือรองของโมดูล PM (แม่แบบ Checklist · ตั้งค่าแม่แบบใบบันทึกผล · พิมพ์สติ๊กเกอร์ QR) รวมเป็นเมนู ⋯ เดียว (P3)
 * เดิมเป็นปุ่มสองปุ่มลอยบนสุด มือถือกินสองแถวแรกก่อนจะเห็นงาน PM จริง
 */
export function PmToolsMenu({ nx }: { /** หน้าในธีม nx: ปุ่มเปิดเป็น .nxr-btn */ nx?: boolean } = {}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label="เครื่องมืออื่นของ PM"
        className={nx ? "nxr-btn" : "inline-flex min-h-11 touch-manipulation items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 sm:min-h-9"}
      >
        <MoreHorizontal className="h-4 w-4" aria-hidden /> เครื่องมือ
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuItem asChild className="min-h-11 text-sm">
          <Link href="/pm/checklists"><ListChecks className="h-4 w-4 text-muted-foreground" aria-hidden /> แม่แบบ Checklist</Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild className="min-h-11 text-sm">
          <Link href="/pm/settings"><Settings className="h-4 w-4 text-muted-foreground" aria-hidden /> ตั้งค่าแม่แบบใบบันทึกผล</Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild className="min-h-11 text-sm">
          <Link href="/pm/labels"><QrCode className="h-4 w-4 text-muted-foreground" aria-hidden /> พิมพ์สติ๊กเกอร์ QR (PM)</Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
