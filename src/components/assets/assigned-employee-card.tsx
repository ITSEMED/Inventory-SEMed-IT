import Link from "@/components/ui/link";
import { Phone, Mail, Monitor, IdCard, ExternalLink } from "lucide-react";
import { Card } from "@/components/ui/card";
import { employeeDisplayName } from "@/lib/utils";

export type AssignedEmployee = {
  fullName: string;
  nickname?: string | null;
  jobTitle?: string | null;
  department?: string | null;
  employeeCode?: string | null;
  phone?: string | null;
  email?: string | null;
  deviceCount?: number | null;
  isActive?: boolean;
  photoUrl?: string | null;
};

function initials(name: string): string {
  const p = name.trim().split(/\s+/);
  return ((p[0]?.[0] ?? "") + (p[1]?.[0] ?? "")).toUpperCase() || "?";
}

/** การ์ดโปรไฟล์ผู้เบิก (compact) — แสดงในคอลัมน์ขวาของหน้ารายละเอียดอุปกรณ์ */
export function AssignedEmployeeCard({ emp }: { emp: AssignedEmployee }) {
  const sub = [emp.jobTitle, emp.department].filter(Boolean).join(" · ");
  const active = emp.isActive ?? true;
  return (
    <Card className="space-y-4 p-5">
      <h2 className="flex items-center gap-2 font-manrope text-sm font-semibold">
        <IdCard className="h-4 w-4 text-muted-foreground" aria-hidden="true" /> ผู้เบิก / ผู้ถือครอง
      </h2>

      <div className="flex items-center gap-3.5">
        <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-2xl border border-border bg-muted">
          {emp.photoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={emp.photoUrl} alt={emp.fullName} className="absolute inset-0 h-full w-full object-cover object-[center_top]" />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-primary/10 text-lg font-bold text-primary">
              {initials(emp.fullName)}
            </div>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <p className="truncate text-base font-semibold text-foreground">{employeeDisplayName(emp.fullName, emp.nickname)}</p>
            <span
              className={`inline-flex shrink-0 items-center gap-1 rounded-full px-1.5 py-0.5 text-2xs font-medium ${
                active ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground"
              }`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${active ? "bg-primary" : "bg-muted-foreground"}`} />
              {active ? "ใช้งาน" : "ปิดใช้งาน"}
            </span>
          </div>
          {sub && <p className="mt-0.5 truncate text-xs text-muted-foreground">{sub}</p>}
          {emp.employeeCode && (
            <p className="mt-1 font-mono text-xs text-muted-foreground">{emp.employeeCode}</p>
          )}
        </div>
      </div>

      <div className="space-y-2 border-t border-border pt-3">
        <div className="flex items-center gap-2.5 text-sm text-foreground">
          <Phone className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span className="truncate">{emp.phone || "-"}</span>
        </div>
        <div className="flex items-center gap-2.5 text-sm text-foreground">
          <Mail className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span className="truncate">{emp.email || "-"}</span>
        </div>
        <div className="flex items-center gap-2.5 text-sm text-foreground">
          <Monitor className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span className="truncate">
            {emp.deviceCount && emp.deviceCount > 0 ? `ถือครอง ${emp.deviceCount} อุปกรณ์` : "ไม่มีอุปกรณ์อื่น"}
          </span>
        </div>
      </div>

      <Link
        href="/settings"
        className="flex items-center justify-center gap-1.5 rounded-xl border border-border bg-foreground/[0.02] py-2 text-xs font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:text-primary"
      >
        ดูโปรไฟล์เต็ม <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
      </Link>
    </Card>
  );
}
