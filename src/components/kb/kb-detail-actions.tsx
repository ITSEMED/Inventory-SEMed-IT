"use client";

import Link from "next/link";
import { Pencil, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";

/** ปุ่ม "แก้ไข" (ไปหน้า /kb/[id]/edit) + "พิมพ์" บนหน้ารายละเอียด — แยกเป็น client component เพราะต้องใช้ window.print() */
export function KbDetailActions({ articleId }: { articleId: number }) {
  return (
    <div className="flex items-center gap-2">
      <Button asChild variant="outline" size="sm" className="gap-1.5 text-xs">
        <Link href={`/kb/${articleId}/edit`}><Pencil className="h-3.5 w-3.5" /> แก้ไข</Link>
      </Button>
      <button
        type="button"
        onClick={() => window.print()}
        className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card/50 px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
      >
        <Printer className="h-3.5 w-3.5" /> พิมพ์
      </button>
    </div>
  );
}
