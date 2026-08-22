"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/use-confirm";
import { RotateCcw, Trash2, Users, Building2, AppWindow, Inbox, ShoppingCart, Package, KeyRound } from "lucide-react";
import { restoreItem, purgeItem, type TrashKind } from "@/lib/actions/trash";
import { TH_TIME_ZONE } from "@/lib/utils";

export type TrashItem = { id: number; label: string; sub: string; deletedAt: string };
export type TrashData = { employees: TrashItem[]; departments: TrashItem[]; software: TrashItem[]; requests: TrashItem[]; procurements: TrashItem[]; assets: TrashItem[]; accessRequests: TrashItem[] };

const SECTIONS: { kind: TrashKind; title: string; icon: typeof Users; key: keyof TrashData }[] = [
  { kind: "employee", title: "พนักงาน", icon: Users, key: "employees" },
  { kind: "department", title: "แผนก", icon: Building2, key: "departments" },
  { kind: "software", title: "ซอฟต์แวร์", icon: AppWindow, key: "software" },
  { kind: "request", title: "คำร้องแจ้งปัญหา", icon: Inbox, key: "requests" },
  { kind: "procurement", title: "คำขอเบิกอุปกรณ์", icon: ShoppingCart, key: "procurements" },
  { kind: "asset", title: "อุปกรณ์ (คีย์ผิด/ซ้ำ)", icon: Package, key: "assets" },
  { kind: "access_request", title: "คำขอสิทธิ์ใช้งานระบบ", icon: KeyRound, key: "accessRequests" },
];

function fmt(iso: string) {
  return new Date(iso).toLocaleString("th-TH", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: TH_TIME_ZONE });
}

export function TrashView({ data, isAdmin }: { data: TrashData; isAdmin: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState<string | null>(null);
  const { confirm, dialog } = useConfirm();

  function run(fn: () => Promise<{ ok: boolean; error?: string }>, key: string, okMsg: string) {
    setBusy(key);
    start(async () => {
      const r = await fn();
      if (r.ok) { toast.success(okMsg); router.refresh(); } else toast.error(r.error ?? "ผิดพลาด");
      setBusy(null);
    });
  }

  const total = data.employees.length + data.departments.length + data.software.length + data.requests.length + data.procurements.length + data.assets.length + data.accessRequests.length;

  return (
    <div className="space-y-5">
      {total === 0 && (
        <Card className="p-8 text-center text-sm text-muted-foreground">ถังขยะว่าง — ไม่มีรายการที่ถูกลบ</Card>
      )}
      {SECTIONS.map(({ kind, title, icon: Icon, key }) => {
        const items = data[key];
        if (items.length === 0) return null;
        return (
          <Card key={kind} className="space-y-3 p-5">
            <h2 className="flex items-center gap-2 font-manrope text-sm font-semibold">
              <Icon className="h-4 w-4 text-muted-foreground" aria-hidden="true" /> {title}
              <span className="ml-auto rounded-full border border-primary/25 bg-primary/10 px-2 py-0.5 text-xs font-normal text-primary">{items.length}</span>
            </h2>
            <div className="divide-y divide-border">
              {items.map((it) => (
                <div key={it.id} className="-mx-2 flex flex-wrap items-center justify-between gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-primary/[0.05]">
                  <div className="min-w-0">
                    <p className="truncate text-sm text-foreground">{it.label}</p>
                    <p className="truncate text-xs text-muted-foreground">{[it.sub, `ลบเมื่อ ${fmt(it.deletedAt)}`].filter(Boolean).join(" · ")}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <Button variant="outline" size="sm" className="gap-1 text-xs" disabled={pending}
                      onClick={() => run(() => restoreItem(kind, it.id), `r${kind}${it.id}`, "กู้คืนแล้ว")}>
                      <RotateCcw className="h-3 w-3" /> กู้คืน
                    </Button>
                    {isAdmin && (
                      <Button variant="destructive" size="sm" className="gap-1 text-xs" disabled={pending || busy === `p${kind}${it.id}`}
                        onClick={async () => {
                          const ok = await confirm({ title: "ลบถาวร?", description: `ลบ "${it.label}" ถาวร — กู้คืนไม่ได้อีก`, confirmLabel: "ลบถาวร", tone: "destructive" });
                          if (ok) run(() => purgeItem(kind, it.id), `p${kind}${it.id}`, "ลบถาวรแล้ว");
                        }}>
                        <Trash2 className="h-3 w-3" /> ลบถาวร
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </Card>
        );
      })}
      {dialog}
    </div>
  );
}
