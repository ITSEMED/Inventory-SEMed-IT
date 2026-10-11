"use client";

import { useMemo, useState, useTransition } from "react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { revokeUserSession } from "@/lib/actions/sessions";
import { useConfirm } from "@/components/ui/use-confirm";
import {
  Users,
  Activity,
  Radio,
  Search,
  Mail,
  Cloud,
  LogOut,
  Loader2,
} from "lucide-react";

export interface SessionUser {
  id: string;
  email: string;
  lastSignInAt: string | null;
  createdAt: string | null;
  provider: string;
  isOnline: boolean;
}

const DAY_MS = 24 * 60 * 60 * 1000;

function timeAgo(date: string | null): string {
  if (!date) return "ไม่เคยเข้าสู่ระบบ";
  const then = new Date(date).getTime();
  if (Number.isNaN(then)) return "-";
  const diff = Date.now() - then;
  if (diff < 0) return "เมื่อสักครู่";

  const sec = Math.floor(diff / 1000);
  if (sec < 60) return "เมื่อสักครู่";
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min} นาทีที่แล้ว`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr} ชั่วโมงที่แล้ว`;
  const day = Math.floor(hr / 24);
  if (day < 30) return `${day} วันที่แล้ว`;
  const month = Math.floor(day / 30);
  if (month < 12) return `${month} เดือนที่แล้ว`;
  const year = Math.floor(day / 365);
  return `${year} ปีที่แล้ว`;
}

function OnlineDot({ online }: { online: boolean }) {
  if (online) {
    return (
      <span className="relative flex h-2 w-2">
        <span className="animate-ping absolute h-full w-full rounded-full bg-primary opacity-75" />
        <span className="relative rounded-full h-2 w-2 bg-primary" />
      </span>
    );
  }
  return <span className="relative flex h-2 w-2 rounded-full bg-muted-foreground/40" />;
}

function ProviderCell({ provider }: { provider: string }) {
  const isAzure = provider === "azure" || provider === "azuread";
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
      {isAzure ? (
        <Cloud className="h-3.5 w-3.5 text-violet" />
      ) : (
        <Mail className="h-3.5 w-3.5 text-primary" />
      )}
      <span className="capitalize">{provider}</span>
    </span>
  );
}

function StatCard({
  icon,
  label,
  value,
  accent,
}: {
  icon: React.ReactNode;
  label: string;
  value: number;
  accent: string;
}) {
  return (
    <div className="flex items-center gap-3 border border-border bg-card rounded-xl px-4 py-3">
      <div
        className={cn(
          "flex h-10 w-10 items-center justify-center rounded-lg",
          accent
        )}
      >
        {icon}
      </div>
      <div className="min-w-0">
        <p className="text-xs tracking-tight text-muted-foreground">{label}</p>
        <p className="text-xl font-semibold tabular-nums text-foreground">{value}</p>
      </div>
    </div>
  );
}

export function SessionsTable({
  users,
  currentUserId,
}: {
  users: SessionUser[];
  currentUserId: string;
}) {
  const [query, setQuery] = useState("");
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(
    null
  );
  const { confirm, dialog } = useConfirm();

  const stats = useMemo(() => {
    const now = Date.now();
    const total = users.length;
    const active24h = users.filter(
      (u) =>
        u.lastSignInAt != null &&
        now - new Date(u.lastSignInAt).getTime() <= DAY_MS
    ).length;
    const online = users.filter((u) => u.isOnline).length;
    return { total, active24h, online };
  }, [users]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return users;
    return users.filter((u) => u.email.toLowerCase().includes(q));
  }, [users, query]);

  async function handleRevoke(user: SessionUser) {
    if (user.id === currentUserId) return;
    // ถามให้เสร็จก่อนค่อยเปิด transition (ถามข้างใน startTransition แล้วกล่องไม่ขึ้น — ดู use-confirm.tsx)
    const ok = await confirm({
      title: `ตัดเซสชันของ ${user.email}?`,
      description: "ผู้ใช้คนนี้จะหลุดออกจากระบบทุกอุปกรณ์ และต้องเข้าสู่ระบบใหม่ งานที่กรอกค้างไว้และยังไม่ได้บันทึกจะหาย",
      confirmLabel: "ตัดเซสชัน",
      tone: "destructive",
    });
    if (!ok) return;
    setPendingId(user.id);
    setMessage(null);
    startTransition(async () => {
      const res = await revokeUserSession(user.id);
      setPendingId(null);
      if (res.success) {
        setMessage({
          text: res.revoked ? `ตัดเซสชันของ ${user.email} แล้ว ${res.revoked} เซสชัน` : `${user.email} ไม่มีเซสชันค้างอยู่`,
          ok: true,
        });
      } else {
        setMessage({
          text: res.error ?? "ไม่สามารถยกเลิกเซสชันได้",
          ok: false,
        });
      }
    });
  }

  return (
    <div className="flex flex-col gap-4 p-4 md:p-6">
      {/* Stat cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatCard
          icon={<Users className="h-5 w-5 text-primary" />}
          label="ผู้ใช้ทั้งหมด"
          value={stats.total}
          accent="bg-primary/10"
        />
        <StatCard
          icon={<Activity className="h-5 w-5 text-violet" />}
          label="ใช้งานใน 24 ชม."
          value={stats.active24h}
          accent="bg-violet/10"
        />
        <StatCard
          icon={<Radio className="h-5 w-5 text-primary" />}
          label="เข้าสู่ระบบใน 15 นาที"
          value={stats.online}
          accent="bg-primary/10"
        />
      </div>

      {/* Search + message */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-xs">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ค้นหาด้วยอีเมล..."
            className="h-9 w-full rounded-xl border border-border bg-card pl-9 pr-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
        </div>
        {message && (
          <p
            className={cn(
              "text-xs font-medium",
              message.ok ? "text-primary" : "text-destructive"
            )}
          >
            {message.text}
          </p>
        )}
      </div>

      {/* Table (≥md) — จอแคบสลับไปการ์ดข้างล่างแทน (Group B) */}
      <div className="hidden overflow-hidden border border-border bg-card rounded-xl md:block">
        <div className="overflow-x-auto">
          {/* min-w กันคอลัมน์ถูกบีบจนคอลัมน์สถานะ/ปุ่มเพิกถอน (revoke) หายไปจากสายตาบนมือถือ */}
          <table className="w-full min-w-[760px] text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs uppercase tracking-wider text-muted-foreground">
                <th className="px-4 py-3 font-medium">ผู้ใช้</th>
                <th className="px-4 py-3 font-medium">Provider</th>
                <th className="px-4 py-3 font-medium">เข้าสู่ระบบล่าสุด</th>
                <th className="px-4 py-3 font-medium">สถานะ</th>
                <th className="px-4 py-3 font-medium text-right">การกระทำ</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((u) => {
                const isCurrent = u.id === currentUserId;
                const isPending = pendingId === u.id;
                return (
                  <tr
                    key={u.id}
                    className="border-b border-border/60 last:border-0 hover:bg-muted/40"
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-foreground">
                          {u.email}
                        </span>
                        {isCurrent && (
                          <Badge className="border-primary/30 bg-primary/10 text-primary">
                            คุณ
                          </Badge>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <ProviderCell provider={u.provider} />
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {timeAgo(u.lastSignInAt)}
                    </td>
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center gap-2">
                        <OnlineDot online={u.isOnline} />
                        <span
                          className={cn(
                            "text-xs",
                            u.isOnline
                              ? "text-primary"
                              : "text-muted-foreground"
                          )}
                        >
                          {u.isOnline ? "เพิ่งเข้าสู่ระบบ" : "—"}
                        </span>
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        disabled={isCurrent || isPending}
                        onClick={() => handleRevoke(u)}
                        title={
                          isCurrent
                            ? "ไม่สามารถ revoke ตัวเองได้"
                            : "ยกเลิกทุกเซสชันของผู้ใช้นี้"
                        }
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors",
                          isCurrent
                            ? "cursor-not-allowed border-border text-muted-foreground"
                            : "border-destructive/25 bg-destructive/10 text-destructive hover:bg-destructive/20"
                        )}
                      >
                        {isPending ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <LogOut className="h-3.5 w-3.5" />
                        )}
                        Revoke
                      </button>
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td
                    colSpan={5}
                    className="px-4 py-10 text-center text-muted-foreground"
                  >
                    ไม่พบผู้ใช้
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* การ์ด (<md) — ข้อมูลชุดเดียวกับตาราง */}
      <div className="space-y-2 md:hidden">
        {filtered.length === 0 ? (
          <div className="rounded-xl border border-border bg-card px-4 py-10 text-center text-muted-foreground">ไม่พบผู้ใช้</div>
        ) : (
          filtered.map((u) => {
            const isCurrent = u.id === currentUserId;
            const isPending = pendingId === u.id;
            return (
              <div key={u.id} className="space-y-2 rounded-xl border border-border bg-card p-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate font-medium text-foreground">{u.email}</span>
                      {isCurrent && <Badge className="border-primary/30 bg-primary/10 text-primary">คุณ</Badge>}
                    </div>
                    <div className="mt-1"><ProviderCell provider={u.provider} /></div>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1.5">
                    <OnlineDot online={u.isOnline} />
                    <span className={cn("text-xs", u.isOnline ? "text-primary" : "text-muted-foreground")}>
                      {u.isOnline ? "เพิ่งเข้าสู่ระบบ" : "—"}
                    </span>
                  </span>
                </div>
                <p className="text-xs text-muted-foreground">เข้าสู่ระบบล่าสุด: {timeAgo(u.lastSignInAt)}</p>
                <button
                  type="button"
                  disabled={isCurrent || isPending}
                  onClick={() => handleRevoke(u)}
                  title={isCurrent ? "ไม่สามารถ revoke ตัวเองได้" : "ยกเลิกทุกเซสชันของผู้ใช้นี้"}
                  className={cn(
                    "inline-flex w-full items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors",
                    isCurrent
                      ? "cursor-not-allowed border-border text-muted-foreground"
                      : "border-destructive/25 bg-destructive/10 text-destructive hover:bg-destructive/20"
                  )}
                >
                  {isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <LogOut className="h-3.5 w-3.5" />}
                  Revoke
                </button>
              </div>
            );
          })
        )}
      </div>
      {dialog}
    </div>
  );
}
