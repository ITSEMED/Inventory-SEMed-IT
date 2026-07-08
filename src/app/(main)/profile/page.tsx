export const dynamic = "force-dynamic";

import { LogOut, Mail, ShieldCheck, User, Briefcase } from "lucide-react";
import { TopBar } from "@/components/layout/topbar";
import { Card } from "@/components/ui/card";
import { getOperator } from "@/lib/actions/_session";
import { getSignedUrl } from "@/lib/media";
import { initials, roleLabel, roleDescription, roleBadgeClass } from "@/lib/user-display";
import { cn } from "@/lib/utils";

export default async function ProfilePage() {
  const { email, name, role, jobTitle, photoPath } = await getOperator();
  const photoUrl = await getSignedUrl(photoPath);
  const display = name?.trim() || email?.split("@")[0] || "ผู้ใช้งาน";

  const rows: { icon: typeof Mail; label: string; value: React.ReactNode }[] = [
    { icon: User, label: "ชื่อ-สกุล", value: name?.trim() || <span className="text-muted-foreground">— ยังไม่ได้ตั้งชื่อ —</span> },
    { icon: Briefcase, label: "ตำแหน่งงาน", value: jobTitle?.trim() || <span className="text-muted-foreground">-</span> },
    { icon: Mail, label: "อีเมล", value: email ?? "-" },
    {
      icon: ShieldCheck, label: "สิทธิ์การใช้งาน",
      value: (
        <span className={cn("inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium", roleBadgeClass(role))}>
          {roleLabel(role)}
        </span>
      ),
    },
  ];

  return (
    <div className="flex flex-col">
      <TopBar title="โปรไฟล์" subtitle="ข้อมูลบัญชีผู้ใช้งานของคุณ" />
      <div className="flex-1 p-6">
        <div className="mx-auto max-w-2xl space-y-5">
          <Card className="overflow-hidden">
            {/* header */}
            <div className="flex items-center gap-4 border-b border-border bg-gradient-to-r from-primary/[0.07] via-card to-card p-6">
              {photoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={photoUrl} alt={display} className="h-16 w-16 shrink-0 rounded-2xl border border-primary/25 object-cover" />
              ) : (
                <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10 text-xl font-bold text-primary">
                  {initials(name, email)}
                </div>
              )}
              <div className="min-w-0">
                <h2 className="truncate font-manrope text-xl font-bold tracking-tight text-foreground">{display}</h2>
                {jobTitle?.trim() && <p className="truncate text-sm text-primary/80">{jobTitle}</p>}
                {email && <p className="truncate text-sm text-muted-foreground">{email}</p>}
              </div>
            </div>

            {/* details */}
            <div className="divide-y divide-border">
              {rows.map((r) => (
                <div key={r.label} className="flex items-center gap-3 px-6 py-3.5">
                  <r.icon className="h-4 w-4 shrink-0 text-muted-foreground" />
                  <span className="w-32 shrink-0 text-xs text-muted-foreground">{r.label}</span>
                  <span className="min-w-0 flex-1 text-sm text-foreground">{r.value}</span>
                </div>
              ))}
            </div>

            {/* role description + logout */}
            <div className="flex flex-col gap-3 border-t border-border bg-foreground/[0.02] p-6 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-muted-foreground">{roleDescription(role)}</p>
              <form action="/auth/signout" method="POST">
                <button
                  type="submit"
                  className="inline-flex items-center gap-2 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-2 text-sm font-medium text-destructive transition-colors hover:bg-destructive/20"
                >
                  <LogOut className="h-4 w-4" /> ออกจากระบบ
                </button>
              </form>
            </div>
          </Card>

          <p className="text-center text-[11px] text-muted-foreground">
            ต้องการเปลี่ยนชื่อที่แสดงหรือสิทธิ์การใช้งาน? ติดต่อผู้ดูแลระบบ (Admin) ที่หน้า “ตั้งค่า”
          </p>
        </div>
      </div>
    </div>
  );
}
