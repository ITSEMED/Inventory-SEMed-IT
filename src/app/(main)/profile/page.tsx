export const dynamic = "force-dynamic";

import { LogOut, Mail, ShieldCheck, User, Briefcase, BadgeCheck, CircleDot, CalendarDays } from "lucide-react";
import { PageShell } from "@/components/layout/page-shell";
import { SignOutForm } from "@/components/layout/signout-form";
import { Card } from "@/components/ui/card";
import { Avatar } from "@/components/ui/avatar";
import { ChangePasswordCard } from "@/components/profile/change-password-card";
import { SignatureCard } from "@/components/profile/signature-card";
import { NotificationPreferencesCard } from "@/components/profile/notification-preferences-card";
import { prisma } from "@/lib/prisma";
import { getOperator } from "@/lib/actions/_session";
import { getSignedUrl } from "@/lib/media";
import { roleLabel } from "@/lib/user-display";
import { formatDate } from "@/lib/utils";

export default async function ProfilePage() {
  const { email, name, roleNames, roleDescription, isSystemAdmin, isActive, jobTitle, photoPath } = await getOperator();
  const display = name?.trim() || email?.split("@")[0] || "ผู้ใช้งาน";

  // photoUrl กับ meta ไม่ขึ้นต่อกันเลย (คนละแหล่งข้อมูล) — เดิมรอทีละตัว ยิงคู่ขนานแทน
  // signatureUrl ขึ้นกับ meta.signaturePath จริง ต้องรอ meta ก่อนเท่านั้น
  const [photoUrl, meta] = await Promise.all([
    getSignedUrl(photoPath),
    // ข้อมูลเพิ่ม (สถานะ/วันที่เข้าร่วม/ลายเซ็น) — getOperator ไม่มีค่าพวกนี้ (query แยกทุกหน้าไม่คุ้ม)
    email
      ? prisma.appUser.findUnique({ where: { email }, select: { isActive: true, createdAt: true, signaturePath: true, showSignatureImage: true } })
      : Promise.resolve(null),
  ]);
  const signatureUrl = await getSignedUrl(meta?.signaturePath ?? null);

  const stats: { icon: typeof ShieldCheck; label: string; value: string; valueClass?: string }[] = [
    { icon: ShieldCheck, label: "สิทธิ์", value: isActive ? roleLabel(roleNames) : "-", valueClass: isSystemAdmin ? "text-primary" : undefined },
    { icon: CircleDot, label: "สถานะ", value: meta?.isActive === false ? "ปิดใช้งาน" : "ใช้งาน", valueClass: meta?.isActive === false ? "text-muted-foreground" : "text-primary" },
    { icon: CalendarDays, label: "เข้าร่วมเมื่อ", value: meta?.createdAt ? formatDate(meta.createdAt) : "-" },
  ];

  const rows: { icon: typeof Mail; label: string; value: React.ReactNode }[] = [
    { icon: User, label: "ชื่อ-สกุล", value: name?.trim() || <span className="text-muted-foreground">— ยังไม่ได้ตั้งชื่อ —</span> },
    { icon: Briefcase, label: "ตำแหน่งงาน", value: jobTitle?.trim() || <span className="text-muted-foreground">-</span> },
    { icon: Mail, label: "อีเมล", value: email ?? "-" },
  ];

  return (
    <PageShell title="โปรไฟล์" subtitle="ข้อมูลบัญชีผู้ใช้งานของคุณ">
        <div className="mx-auto max-w-2xl space-y-5">
          <Card className="overflow-hidden p-0">
            {/* hero */}
            <div className="flex items-center gap-4 border-b border-border bg-gradient-to-br from-primary/[0.1] via-card to-card p-6">
              <Avatar src={photoUrl} name={name} email={email} size={72} className="text-2xl" />
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2 className="truncate font-manrope text-xl font-bold tracking-tight text-foreground">{display}</h2>
                  <BadgeCheck className={`h-5 w-5 shrink-0 ${isSystemAdmin ? "text-primary" : "text-muted-foreground"}`} aria-hidden="true" />
                </div>
                {jobTitle?.trim() && <p className="truncate text-sm text-primary/80">{jobTitle}</p>}
                {email && <p className="truncate text-sm text-muted-foreground">{email}</p>}
              </div>
            </div>

            {/* stat row */}
            <div className="grid grid-cols-3 divide-x divide-border border-b border-border">
              {stats.map((s) => (
                <div key={s.label} className="flex flex-col items-center justify-center gap-1 px-3 py-4 text-center">
                  <s.icon className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                  <span className={`text-sm font-semibold ${s.valueClass ?? "text-foreground"}`}>{s.value}</span>
                  <span className="text-2xs uppercase tracking-wider text-muted-foreground">{s.label}</span>
                </div>
              ))}
            </div>

            {/* details — จอแคบ: ป้าย w-32 ตายตัวกินที่จนค่า (เช่นอีเมล) ล้นขอบการ์ดแล้วโดนตัดหาย
                ป้ายจึงแคบลงบนมือถือ และค่าที่ยาวให้ตัดขึ้นบรรทัดใหม่แทนการล้น */}
            <div className="divide-y divide-border">
              {rows.map((r) => (
                <div key={r.label} className="flex items-center gap-3 px-4 py-3.5 sm:px-6">
                  <r.icon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <span className="w-20 shrink-0 text-xs text-muted-foreground sm:w-32">{r.label}</span>
                  <span className="min-w-0 flex-1 break-words text-sm text-foreground">{r.value}</span>
                </div>
              ))}
            </div>

            {/* role description + logout */}
            <div className="flex flex-col gap-3 border-t border-border bg-foreground/[0.02] p-6 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-muted-foreground">{isActive ? roleDescription : ""}</p>
              <SignOutForm>
                <button
                  type="submit"
                  className="inline-flex items-center gap-2 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-2 text-sm font-medium text-destructive transition-colors hover:bg-destructive/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive/40"
                >
                  <LogOut className="h-4 w-4" /> ออกจากระบบ
                </button>
              </SignOutForm>
            </div>
          </Card>

          <NotificationPreferencesCard />

          <SignatureCard signatureUrl={signatureUrl} showSignatureImage={meta?.showSignatureImage ?? false} />

          <ChangePasswordCard />

          <p className="text-center text-xs text-muted-foreground">
            ต้องการเปลี่ยนชื่อที่แสดงหรือสิทธิ์การใช้งาน? ติดต่อผู้ดูแลระบบ (Admin) ที่หน้า “ตั้งค่า”
          </p>
        </div>
    </PageShell>
  );
}
