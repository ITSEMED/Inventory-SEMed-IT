"use client";

import { useState, useRef, useEffect } from "react";
import Link from "next/link";
import { LogOut, UserCircle, ChevronsUpDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { initials, roleLabel, roleBadgeClass } from "@/lib/user-display";
import { SignOutForm } from "@/components/layout/signout-form";

/** เดิมนิยามซ้อนในตัว ProfileMenu ทุก hover เปิด/ปิดเมนู (useState open) ทำให้ React
 * unmount+remount avatar ใหม่ทั้งคู่โดยไม่จำเป็น — ย้ายออกมาเป็น component ระดับโมดูล */
function Avatar({ size, photoUrl, display, ini }: { size: number; photoUrl?: string | null; display: string; ini: string }) {
  return photoUrl ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={photoUrl} alt={display} className="shrink-0 rounded-xl border border-primary/25 object-cover" style={{ height: size, width: size }} />
  ) : (
    <div className="flex shrink-0 items-center justify-center rounded-xl border border-primary/25 bg-primary/10 font-bold text-primary"
      style={{ height: size, width: size, fontSize: size * 0.34 }}>
      {ini}
    </div>
  );
}

export function ProfileMenu({ email, name, roleNames = [], isAdmin = false, jobTitle, photoUrl }: {
  email?: string | null;
  name?: string | null;
  roleNames?: string[];
  isAdmin?: boolean;
  jobTitle?: string | null;
  photoUrl?: string | null;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const display = name?.trim() || email?.split("@")[0] || "ผู้ใช้งาน";
  const ini = initials(name, email);
  const sub = jobTitle?.trim() || roleLabel(roleNames);

  // เปิดเมื่อชี้เมาส์ · ปิดแบบหน่วงเล็กน้อยเมื่อเมาส์ออก
  const openNow = () => { if (closeTimer.current) clearTimeout(closeTimer.current); setOpen(true); };
  const closeSoon = () => { if (closeTimer.current) clearTimeout(closeTimer.current); closeTimer.current = setTimeout(() => setOpen(false), 150); };

  // ปิดเมื่อคลิกนอกเมนู
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  useEffect(() => () => { if (closeTimer.current) clearTimeout(closeTimer.current); }, []);

  return (
    <div ref={rootRef} className="relative" onMouseEnter={openNow} onMouseLeave={closeSoon}>
      {/* ป๊อปอัพ (เปิดขึ้นบน) */}
      {open && (
        <div className="surface-menu absolute bottom-full left-0 right-0 mb-2 overflow-hidden rounded-2xl dark:shadow-[0_20px_60px_-16px_rgba(0,0,0,0.7),0_0_40px_-14px_hsl(var(--primary)/0.4)] animate-in fade-in-0 zoom-in-95 slide-in-from-bottom-1 duration-150">
          {/* header */}
          <div className="flex items-center gap-2.5 border-b border-border p-3">
            <Avatar size={40} photoUrl={photoUrl} display={display} ini={ini} />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-foreground">{display}</p>
              {jobTitle?.trim() && <p className="truncate text-xs text-primary/80">{jobTitle}</p>}
              {email && <p className="truncate text-xs text-muted-foreground">{email}</p>}
            </div>
          </div>
          <div className="px-3 py-2">
            <span className={cn("inline-flex items-center rounded-full border px-2 py-0.5 text-2xs font-medium", roleBadgeClass(isAdmin, roleNames.length > 0))}>
              {roleLabel(roleNames)}
            </span>
          </div>
          {/* actions */}
          <div className="space-y-0.5 border-t border-border p-1.5">
            <Link
              href="/profile"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-sm font-medium text-muted-foreground transition-all duration-200 hover:bg-foreground/[0.05] hover:text-foreground"
            >
              <UserCircle className="h-4 w-4" /> ดูโปรไฟล์
            </Link>
            <SignOutForm>
              <button
                type="submit"
                className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-sm font-medium text-muted-foreground transition-all duration-200 hover:bg-destructive/10 hover:text-destructive"
              >
                <LogOut className="h-4 w-4" /> ออกจากระบบ
              </button>
            </SignOutForm>
          </div>
        </div>
      )}

      {/* บล็อกโปรไฟล์ (แสดงตลอด) */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={cn(
          "flex w-full items-center gap-2.5 rounded-xl border border-transparent px-2 py-2 text-left transition-all duration-200 hover:bg-foreground/[0.04]",
          open && "border-border bg-foreground/[0.04]"
        )}
      >
        <Avatar size={32} photoUrl={photoUrl} display={display} ini={ini} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-foreground">{display}</p>
          <p className="truncate text-xs text-muted-foreground">{sub}</p>
        </div>
        <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
      </button>
    </div>
  );
}
