"use client";

import { useState } from "react";
import Link from "@/components/ui/link";
import { ChevronRight } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { StatItem } from "@/components/dashboard/stat-detail-dialog";
import { NX_DLG } from "@/styles/nx-fonts";
import "./nx-report-executive.css";

/**
 * การ์ดตัวเลขของหน้า /reports/executive ที่กดแล้วเปิดรายการเบื้องหลังตัวเลขนั้น
 * พฤติกรรมและเนื้อในหน้าต่างเหมือน components/dashboard/stat-detail-dialog.tsx ทุกอย่าง — แยกมาเพราะปุ่มเปิดของตัวกลาง
 * เป็นปุ่มเปล่าที่ตัดเส้นโฟกัสทิ้ง ใช้เป็นการ์ดในธีม nx ไม่ได้ · หน้าต่างอยู่นอก .nasx จึงใช้ token กลางตามเดิม
 */
export function NxStatDialogTile({ label, value, sub, title, items, empty = "ไม่มีรายการ", footerHref, footerLabel }: {
  label: string; value: string; sub: string;
  title: string; items: StatItem[]; empty?: string;
  footerHref?: string; footerLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="nx-card nx-still nxdm-tile nxex-tb" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <span className="nxex-k">{label}</span>
        <strong className="md">{value}</strong>
        <small>{sub}</small>
        <span className="nxex-more">ดูรายการ<ChevronRight aria-hidden="true" /></span>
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
                <div className="flex items-center gap-3 rounded-lg border border-border bg-card px-3 py-2 transition-colors hover:bg-muted/30">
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
              className="mt-1 flex min-h-11 items-center justify-center gap-1 rounded-lg border border-border py-2 text-xs font-medium text-foreground hover:bg-muted/30">
              {footerLabel ?? "ดูทั้งหมด"} <ChevronRight className="h-3.5 w-3.5" />
            </Link>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
