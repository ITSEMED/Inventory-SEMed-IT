"use client";

import { useState } from "react";
import Link from "@/components/ui/link";
import { ChevronRight } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { NX_DLG } from "@/styles/nx-fonts";

export type StatItem = {
  id: string | number;
  href?: string;
  primary: string;
  secondary?: string | null;
  meta?: string | null;
  badge?: string | null;
};

/**
 * ทำให้ block ในแดชบอร์ดคลิกได้ — เปิด popup แสดงรายการข้อมูลเบื้องหลังตัวเลขนั้น
 * ใช้ครอบการ์ดสถิติ: <StatDetailDialog title=".." items={..}>{การ์ด}</StatDetailDialog>
 */
export function StatDetailDialog({
  title, items, children, empty = "ไม่มีรายการ", footerHref, footerLabel,
}: {
  title: string;
  items: StatItem[];
  children: React.ReactNode;
  empty?: string;
  footerHref?: string;
  footerLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="block w-full text-left focus:outline-none">
        {children}
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className={`${NX_DLG} max-h-[80dvh] max-w-lg overflow-hidden`}>
          <DialogHeader>
            <DialogTitle>{title} · {items.length}</DialogTitle>
          </DialogHeader>
          <div className="-mx-1 max-h-[58dvh] space-y-1 overflow-y-auto px-1">
            {items.length === 0 && <p className="py-10 text-center text-sm text-muted-foreground">{empty}</p>}
            {items.map((it) => {
              const inner = (
                <div className="flex items-center gap-3 rounded-lg border border-border bg-card px-3 py-2 transition-colors hover:border-primary/40 hover:bg-muted/30">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-foreground">{it.primary}</p>
                    {it.secondary && <p className="truncate text-xs text-muted-foreground">{it.secondary}</p>}
                  </div>
                  {it.badge && <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-2xs font-medium text-muted-foreground">{it.badge}</span>}
                  {it.meta && <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{it.meta}</span>}
                  {it.href && <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />}
                </div>
              );
              return it.href ? (
                <Link key={it.id} href={it.href} onClick={() => setOpen(false)} className="block">{inner}</Link>
              ) : (
                <div key={it.id}>{inner}</div>
              );
            })}
          </div>
          {footerHref && (
            <Link href={footerHref} onClick={() => setOpen(false)}
              className="mt-1 flex items-center justify-center gap-1 rounded-lg border border-border py-2 text-xs font-medium text-primary hover:bg-muted/30">
              {footerLabel ?? "ดูทั้งหมด"} <ChevronRight className="h-3.5 w-3.5" />
            </Link>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
