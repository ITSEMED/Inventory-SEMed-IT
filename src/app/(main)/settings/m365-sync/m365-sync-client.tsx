"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { RefreshCw, AlertTriangle, UserX, UserMinus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { SectionCard } from "@/components/ui/section-card";
import { EmptyState } from "@/components/ui/empty-state";
import { useConfirm } from "@/components/ui/use-confirm";
import { runM365SyncNow, saveM365SkuMapping } from "@/lib/actions/m365";
import { createEmployeeFromM365Unmatched } from "@/lib/actions/masterdata";
import type { M365DashboardData } from "@/lib/m365-sync";
import type { M365PlanValue, SkuMapping } from "@/lib/m365-plan";
import { TH_TIME_ZONE } from "@/lib/utils";

function fmt(iso: string | null): string {
  if (!iso) return "ยังไม่เคย sync";
  return new Date(iso).toLocaleString("th-TH", { dateStyle: "medium", timeStyle: "short", timeZone: TH_TIME_ZONE });
}

export function M365SyncClient({ data }: { data: M365DashboardData }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [mapping, setMapping] = useState<SkuMapping>(data.mapping);
  const [saving, setSaving] = useState(false);
  const [creatingMail, setCreatingMail] = useState<string | null>(null);
  const [createdMails, setCreatedMails] = useState<Set<string>>(new Set());
  const { confirm, dialog } = useConfirm();

  if (!data.configured) {
    return (
      <EmptyState
        icon={<AlertTriangle className="h-8 w-8" />}
        title="ยังไม่ได้ตั้งค่าการเชื่อมต่อ"
        description="ต้องตั้งค่า AZURE_TENANT_ID, AZURE_CLIENT_ID และ AZURE_CLIENT_SECRET ก่อนจึงจะใช้ฟีเจอร์นี้ได้"
      />
    );
  }

  function doSync() {
    start(async () => {
      const r = await runM365SyncNow();
      if (r.ok) { toast.success(`sync แล้ว — อัปเดต ${r.updated ?? 0} คน`); router.refresh(); }
      else toast.error(r.error ?? "sync ไม่สำเร็จ");
    });
  }

  // ถามก่อน — กดครั้งเดียวสร้างแถวพนักงานจริงในทะเบียน (อีเมลกลาง/อีเมลระบบไม่ควรกลายเป็นพนักงาน)
  async function createEmployee(mail: string) {
    const ok = await confirm({
      title: "สร้างโปรไฟล์พนักงานจากบัญชีนี้?",
      description: `จะเพิ่ม ${mail} เข้าทะเบียนพนักงาน พร้อมรหัสพนักงานใหม่ — ถ้าเป็นอีเมลกลางหรืออีเมลของระบบ ไม่ต้องสร้าง`,
      confirmLabel: "สร้างโปรไฟล์",
    });
    if (!ok) return;
    setCreatingMail(mail);
    start(async () => {
      const r = await createEmployeeFromM365Unmatched(mail);
      setCreatingMail(null);
      if (r.ok) {
        toast.success("สร้างโปรไฟล์พนักงานแล้ว — แก้แผนก/ตำแหน่งเพิ่มได้ที่ทะเบียนพนักงาน");
        setCreatedMails((prev) => new Set(prev).add(mail));
        router.refresh();
      } else {
        toast.error(r.error ?? "สร้างโปรไฟล์ไม่สำเร็จ");
      }
    });
  }

  function saveMapping() {
    setSaving(true);
    start(async () => {
      const r = await saveM365SkuMapping(mapping);
      setSaving(false);
      if (r.ok) { toast.success("บันทึกการจับคู่ license แล้ว"); router.refresh(); }
      else toast.error(r.error ?? "บันทึกไม่สำเร็จ");
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={doSync} loading={pending}>
          <RefreshCw className="h-4 w-4" aria-hidden="true" /> Sync ตอนนี้
        </Button>
        <span className="text-xs text-muted-foreground">sync ล่าสุด: {fmt(data.lastSyncAt)}</span>
      </div>

      {!data.mappingConfigured && (
        <div className="flex items-start gap-2.5 rounded-xl border border-warm/30 bg-warm/10 px-3.5 py-2.5 text-xs text-warm">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p className="m-0 leading-relaxed">
            ยังไม่ได้จับคู่ license เลย — ระบบจะยังไม่เขียนทับข้อมูล m365Plan ของพนักงานจนกว่าจะจับคู่อย่างน้อย 1 รายการเป็น Basic หรือ Standard ด้านล่าง
          </p>
        </div>
      )}

      {data.syncError && (
        <div className="flex items-start gap-2.5 rounded-xl border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-xs text-destructive">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p className="m-0 leading-relaxed">
            ดึงข้อมูลจาก Microsoft 365 ไม่สำเร็จ: {data.syncError} — ตัวเลขด้านล่างเป็นข้อมูลจากการ sync ครั้งล่าสุด
          </p>
        </div>
      )}

      <SectionCard title="จับคู่ license ของ Microsoft 365 กับแพ็กเกจในระบบ">
        {data.skuError ? (
          <p className="text-xs text-destructive">ดึงรายการ license ไม่สำเร็จ: {data.skuError}</p>
        ) : data.skus.length === 0 ? (
          <p className="text-xs text-muted-foreground">ไม่พบ license ใน tenant นี้</p>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-border text-2xs uppercase tracking-wider text-muted-foreground">
                    <th className="py-1.5 text-left font-medium">License ใน Microsoft 365</th>
                    <th className="py-1.5 text-right font-medium">ใช้ไป / ทั้งหมด</th>
                    <th className="py-1.5 text-right font-medium">นับเป็นแพ็กเกจ</th>
                  </tr>
                </thead>
                <tbody>
                  {data.skus.map((s) => (
                    <tr key={s.skuId} className="border-b border-border/50 last:border-0">
                      <td className="py-1.5 font-mono text-foreground">{s.skuPartNumber}</td>
                      <td className="py-1.5 text-right tabular-nums text-muted-foreground">{s.consumed} / {s.enabled}</td>
                      <td className="py-1.5 text-right">
                        <Select
                          aria-label={`แพ็กเกจของ ${s.skuPartNumber}`}
                          value={mapping[s.skuId] ?? "ignore"}
                          onChange={(e) => setMapping({ ...mapping, [s.skuId]: e.target.value as M365PlanValue })}
                          className="ml-auto w-36"
                        >
                          <option value="ignore">ไม่นับ</option>
                          <option value="basic">Basic</option>
                          <option value="standard">Standard</option>
                        </Select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Button className="mt-3" onClick={saveMapping} loading={saving}>บันทึกการจับคู่</Button>
          </>
        )}
      </SectionCard>

      <SectionCard title={`บัญชี M365 ที่หาคนตรงกันในระบบไม่เจอ (${data.unmatched.length})`}>
        {data.unmatched.length === 0 ? (
          <p className="text-xs text-muted-foreground">ทุกบัญชีที่มี license จับคู่กับพนักงานในระบบได้ครบ</p>
        ) : (
          <>
            <p className="mb-2 text-2xs text-muted-foreground">
              อาจเป็นพนักงานที่ยังไม่ได้เพิ่มในระบบ หรืออีเมลในทะเบียนพนักงานไม่ตรงกับที่ใช้จริงใน M365 —
              กด &quot;สร้างโปรไฟล์พนักงาน&quot; ถ้าเป็นคนจริงที่ยังไม่มีในระบบ (ข้ามได้ถ้าเป็นอีเมลกลาง/ระบบ)
            </p>
            <ul className="space-y-1">
              {data.unmatched.map((u) => {
                const created = createdMails.has(u.mail);
                return (
                  <li key={u.mail} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card/60 px-3 py-1.5 text-xs">
                    <div className="min-w-0">
                      {u.displayName && <div className="font-medium text-foreground">{u.displayName}</div>}
                      <span className="font-mono text-muted-foreground">{u.mail}</span>
                      <span className="ml-2 text-muted-foreground">{u.plan}</span>
                    </div>
                    {created ? (
                      <span className="text-2xs font-medium text-primary">สร้างโปรไฟล์แล้ว</span>
                    ) : (
                      <Button
                        variant="outline"
                        size="sm"
                        loading={pending && creatingMail === u.mail}
                        disabled={pending && creatingMail !== u.mail}
                        onClick={() => createEmployee(u.mail)}
                      >
                        สร้างโปรไฟล์พนักงาน
                      </Button>
                    )}
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </SectionCard>

      <SectionCard
        title={`พ้นสภาพแล้วแต่ยังมี license (${data.orphans.length})`}
        icon={<UserX className="h-4 w-4 text-warm" aria-hidden="true" />}
      >
        {data.orphans.length === 0 ? (
          <p className="text-xs text-muted-foreground">ไม่มี license ค้างพนักงานพ้นสภาพ</p>
        ) : (
          <>
            <p className="mb-2 text-2xs text-muted-foreground">
              ถอด license ที่ Microsoft 365 admin center เพื่อประหยัดค่าใช้จ่ายรายเดือน
            </p>
            <ul className="space-y-1">
              {data.orphans.map((o) => (
                <li key={o.employeeId} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-warm/30 bg-warm/10 px-3 py-1.5 text-xs">
                  <span className="text-foreground">{o.fullName}</span>
                  <span className="text-warm">{o.plan}</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </SectionCard>

      <SectionCard
        title={`บัญชี M365 ถูกลบแล้วแต่ยัง active ในระบบ (${data.vanished.length})`}
        icon={<UserMinus className="h-4 w-4 text-destructive" aria-hidden="true" />}
      >
        {data.vanished.length === 0 ? (
          <p className="text-xs text-muted-foreground">ไม่มีบัญชี M365 ที่หายผิดปกติ</p>
        ) : (
          <>
            <p className="mb-2 text-2xs text-muted-foreground">
              บัญชีนี้หายไปจากรายชื่อผู้ใช้ Microsoft 365 แล้ว (ถูกลบที่ admin center) แต่พนักงานยังตั้งว่า
              &quot;ใช้งานอยู่&quot; ในระบบ — ไปปิดใช้งานพนักงานคนนี้ที่ทะเบียนพนักงาน
            </p>
            <ul className="space-y-1">
              {data.vanished.map((v) => (
                <li key={v.employeeId} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-1.5 text-xs">
                  <span className="text-foreground">{v.fullName}</span>
                  <span className="font-mono text-destructive">{v.m365Mail}</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </SectionCard>

      <Link href="/settings?tab=emp" className="inline-block text-xs font-medium text-muted-foreground underline underline-offset-2 hover:text-foreground">
        ไปที่ทะเบียนพนักงาน
      </Link>
      {dialog}
    </div>
  );
}
