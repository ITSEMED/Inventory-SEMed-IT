"use client";

import { useState, useRef, useEffect } from "react";
import Link from "@/components/ui/link";
import { LogOut, UserCircle, ChevronsUpDown } from "lucide-react";
import { initials, roleLabel } from "@/lib/user-display";
import { SignOutForm } from "@/components/layout/signout-form";

/** เดิมนิยามซ้อนในตัว ProfileMenu ทุก hover เปิด/ปิดเมนู (useState open) ทำให้ React
 * unmount+remount avatar ใหม่ทั้งคู่โดยไม่จำเป็น — ย้ายออกมาเป็น component ระดับโมดูล */
function Avatar({ size, photoUrl, display, ini }: { size: number; photoUrl?: string | null; display: string; ini: string }) {
  return photoUrl ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={photoUrl} alt={display} className="nxs-av" style={{ height: size, width: size }} />
  ) : (
    <div className="nxs-av" style={{ height: size, width: size, fontSize: size * 0.34 }}>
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
        <div className="nxs-pm">
          <div className="nxs-pm-id">
            <Avatar size={44} photoUrl={photoUrl} display={display} ini={ini} />
            <b>{display}</b>
            {email && <small>{email}</small>}
            <span className="nxs-pm-role">{isAdmin && <i aria-hidden="true" />}{roleLabel(roleNames)}</span>
          </div>
          <Link href="/profile" onClick={() => setOpen(false)} className="nxs-pm-it">
            <UserCircle aria-hidden="true" /> โปรไฟล์ของฉัน
          </Link>
          <SignOutForm>
            <button type="submit" className="nxs-pm-it out">
              <LogOut aria-hidden="true" /> ออกจากระบบ
            </button>
          </SignOutForm>
        </div>
      )}

      {/* บล็อกโปรไฟล์ (แสดงตลอด) */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="nxs-prof"
      >
        <Avatar size={38} photoUrl={photoUrl} display={display} ini={ini} />
        <div className="nxs-pt">
          <b>{display}</b>
          <span>{sub}</span>
        </div>
        <ChevronsUpDown className="h-4 w-4 shrink-0" style={{ color: "var(--nx-muted)" }} aria-hidden="true" />
      </button>
    </div>
  );
}
