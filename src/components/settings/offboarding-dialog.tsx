"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import Link from "@/components/ui/link";
import { toast } from "sonner";
import { Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { DatePicker } from "@/components/ui/date-picker";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { NX_DLG } from "@/styles/nx-fonts";
import { cn, todayISOInThailand } from "@/lib/utils";
import { getOffboardingInfo, offboardEmployee } from "@/lib/actions/masterdata";
import type { OffboardingInfo } from "@/lib/employees/offboard";

const TH_DATE = new Intl.DateTimeFormat("th-TH", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const fmtDate = (iso: string) => TH_DATE.format(new Date(`${iso}T00:00:00Z`));

/**
 * หน้าต่างตั้งพนักงานเป็นลาออก — แทน ResignDateDialog เดิมที่ถามแค่วันที่ แล้วไม่ทำอะไรต่อ
 * (อุปกรณ์ยังผูกกับคนลาออก · บัญชีเข้าระบบยังล็อกอินได้ · ไลเซนส์ M365 ยังนับที่นั่ง)
 * แบบที่ผู้ใช้เลือก: docs/mockups/employee-offboarding.html · งานฝั่ง server: lib/employees/offboard.ts
 *
 * ติ๊ก = ได้รับของคืนแล้วจริง → คืนเข้าคลัง · ไม่ติ๊ก = ค้างผูกกับคนนี้ (ขึ้นแจ้งเตือนจนกว่าจะได้คืน)
 */
export function OffboardingDialog({ employeeId, name, onClose, onDone }: {
  employeeId: number;
  name: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const [info, setInfo] = useState<OffboardingInfo | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [date, setDate] = useState(todayISOInThailand);
  const [back, setBack] = useState<Set<string>>(new Set());
  const [revoke, setRevoke] = useState(true);
  const [m365, setM365] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    let cancelled = false;
    void getOffboardingInfo(employeeId).then((r) => {
      if (cancelled) return;
      if (!r.ok || !r.info) { setLoadError(r.error ?? "โหลดข้อมูลไม่สำเร็จ"); return; }
      setInfo(r.info);
      // ค่าเริ่มต้น = ได้คืนครบทุกชิ้น (กรณีส่วนใหญ่) ชิ้นที่ยังไม่ได้คืนให้คนกดเอาติ๊กออก
      setBack(new Set([...r.info.assets.map((a) => `a${a.id}`), ...r.info.sims.map((s) => `s${s.id}`)]));
    });
    return () => { cancelled = true; };
  }, [employeeId]);

  const items = useMemo(() => info ? [
    ...info.assets.map((a) => ({ key: `a${a.id}`, title: a.title, sub: a.sub, tag: a.assetId, toStock: a.toStock })),
    ...info.sims.map((s) => ({ key: `s${s.id}`, title: `ซิม ${s.carrier ?? ""}`.trim(), sub: "", tag: s.phoneNumber, toStock: true })),
  ] : [], [info]);

  const keep = items.length - items.filter((i) => back.has(i.key)).length;
  // ชิ้นที่ส่งซ่อม/ปลดระวาง/สูญหายอยู่ ติ๊กแล้วปลดผู้ถือครองอย่างเดียว ไม่กลับคลัง (offboard.ts → planUnassign)
  const releaseOnly = items.filter((i) => back.has(i.key) && !i.toStock).length;
  const canRevoke = !!info?.grant && !info.grant.existingRevokeNo;
  const canM365 = !!info?.m365?.canRemove;
  const today = todayISOInThailand();
  const loginNow = date <= today;

  const toggle = (key: string) => setBack((prev) => {
    const next = new Set(prev);
    if (next.has(key)) next.delete(key); else next.add(key);
    return next;
  });

  const summary = [
    items.length - keep - releaseOnly > 0 ? `คืนเข้าคลัง ${items.length - keep - releaseOnly} ชิ้น` : null,
    releaseOnly ? `ปลดผู้ถือครอง ${releaseOnly} ชิ้น` : null,
    keep ? `ค้างคืน ${keep} ชิ้น` : null,
    canM365 && m365 ? "ถอด M365" : null,
    canRevoke && revoke ? "สร้างใบ FM-IT-10" : null,
    info?.appUser?.isActive ? `ปิดบัญชี ${loginNow ? "ทันที" : fmtDate(date)}` : null,
  ].filter(Boolean).join(" · ");

  function submit() {
    if (!date) { setError("เลือกวันที่พ้นสภาพก่อน"); return; }
    setError(null);
    start(async () => {
      const r = await offboardEmployee({
        employeeId,
        resignDate: date,
        returnAssetIds: info?.assets.filter((a) => back.has(`a${a.id}`)).map((a) => a.id) ?? [],
        returnSimIds: info?.sims.filter((s) => back.has(`s${s.id}`)).map((s) => s.id) ?? [],
        createRevoke: canRevoke && revoke,
        removeM365: canM365 && m365,
      });
      if (!r.ok) { setError(r.error ?? "บันทึกไม่สำเร็จ"); return; }
      toast.success(`ตั้ง ${name} เป็นพนักงานลาออกแล้ว${keep ? ` · ค้างคืน ${keep} ชิ้น` : ""}`);
      for (const w of r.warnings ?? []) toast.warning(w);
      onDone();
    });
  }

  return (
    <Dialog open onOpenChange={(v) => { if (!v && !pending) onClose(); }}>
      <DialogContent className={cn(NX_DLG, "grid max-h-[calc(100dvh-32px)] max-w-[620px] gap-5 overflow-y-auto")}
        onInteractOutside={(e) => e.preventDefault()}>
        <div className="grid gap-1.5">
          {info?.subtitle && <small className="text-[13px] text-muted-foreground">{info.subtitle}</small>}
          <DialogTitle className="text-balance text-xl font-normal">ตั้ง{name}เป็นพนักงานลาออก</DialogTitle>
          <DialogDescription className="sr-only">เลือกวันที่พ้นสภาพ และติ๊กของที่ได้รับคืนแล้ว</DialogDescription>
        </div>

        <Field label="วันที่พ้นสภาพ" hint="บัญชีเข้าระบบปิดเองในวันนี้ ถ้าเลือกวันข้างหน้า ระบบปิดให้ตอนเช้าของวันนั้น">
          <DatePicker value={date} onChange={setDate} clearable={false} className="max-w-[260px]" />
        </Field>

        {loadError ? (
          <p role="alert" className="text-sm text-destructive">{loadError}</p>
        ) : !info ? (
          <p className="text-sm text-muted-foreground">กำลังโหลดของที่ถือครองอยู่…</p>
        ) : (
          <>
            <section className="grid gap-2.5" aria-labelledby="of-assets">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <h3 id="of-assets" className="text-[15px] font-medium">
                  อุปกรณ์ที่ถือครอง<span className="ml-1.5 font-normal text-muted-foreground">{items.length} ชิ้น</span>
                </h3>
                {items.length > 0 && keep > 0 && (
                  <button type="button" className="min-h-11 text-[13.5px] underline underline-offset-4"
                    onClick={() => setBack(new Set(items.map((i) => i.key)))}>ติ๊กว่าได้คืนครบทุกชิ้น</button>
                )}
              </div>
              {items.length === 0 ? (
                <p className="text-sm text-muted-foreground">ไม่มีอุปกรณ์หรือซิมที่ถือครอง</p>
              ) : (
                <>
                  <p className="text-[13px] leading-relaxed text-muted-foreground">
                    ติ๊กเฉพาะชิ้นที่ได้รับคืนแล้วจริง ชิ้นที่ติ๊กจะกลับเข้าคลังเป็นสำรอง (ชิ้นที่ส่งซ่อม/ชำรุด/สูญหายอยู่ ปลดผู้ถือครองอย่างเดียว คงสถานะเดิม) ชิ้นที่ไม่ติ๊กยังผูกกับ{name}และขึ้นแจ้งเตือน &quot;ลาออกแล้วยังค้างคืน&quot; จนกว่าจะได้คืน
                  </p>
                  <ul className="overflow-hidden rounded-[18px] border border-border">
                    {items.map((it) => {
                      const on = back.has(it.key);
                      return (
                        <li key={it.key} className="border-t border-border first:border-t-0">
                          <label className="grid min-h-[60px] cursor-pointer grid-cols-[44px_minmax(0,1fr)_auto] items-center gap-x-2.5 py-1.5 pl-1.5 pr-3.5 hover:bg-muted/40">
                            <input type="checkbox" checked={on} onChange={() => toggle(it.key)} className="mx-auto h-5 w-5 accent-primary" />
                            <span className="grid min-w-0 gap-0.5">
                              <b className="break-words text-[14.5px] font-medium">{it.title}</b>
                              <span className="truncate text-[13px] text-muted-foreground">{it.sub ? `${it.sub} · ` : ""}<code className="font-mono">{it.tag}</code></span>
                            </span>
                            <span className={cn("whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[13px]", on ? "border-primary/50 text-primary" : "border-warm/50 text-warm")}>
                              {on ? (it.toStock ? "คืนเข้าคลัง" : "ปลดผู้ถือครอง") : "ค้างคืน"}
                            </span>
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                </>
              )}
              {info.openLoans.length > 0 && (
                <p className="text-[13px] text-muted-foreground">
                  ยังมีใบยืมที่ไม่ได้คืน: {info.openLoans.map((l, i) => (
                    <span key={l.loanNo}>{i > 0 && ", "}<Link href={`/loans/${l.loanNo}`} className="underline underline-offset-4">{l.loanNo}</Link> ({l.assetId})</span>
                  ))} — รับคืนที่หน้าใบยืม
                </p>
              )}
            </section>

            {(info.m365 || info.grant || info.appUser) && (
              <section className="grid gap-2.5" aria-labelledby="of-acc">
                <h3 id="of-acc" className="text-[15px] font-medium">บัญชีและสิทธิ์</h3>
                <ul className="overflow-hidden rounded-[18px] border border-border">
                  {info.m365 && (canM365 ? (
                    <CheckRow checked={m365} onChange={setM365} title={`ถอดไลเซนส์ Microsoft 365 ${planLabel(info.m365.plan)}`}
                      sub="คืนที่นั่งให้คนอื่นใช้ · ทำผ่านระบบเชื่อม M365" onLabel="ถอด" />
                  ) : (
                    <InfoRow title={`ไลเซนส์ Microsoft 365 ${planLabel(info.m365.plan)}`} sub="ระบบถอดให้ไม่ได้ (ยังไม่เชื่อม M365 หรือไม่มีอีเมล M365) — ถอดที่ Microsoft 365 admin center" pill="ทำเอง" />
                  ))}
                  {info.grant && (canRevoke ? (
                    <CheckRow checked={revoke} onChange={setRevoke} title="สร้างใบ FM-IT-10 ยกเลิกสิทธิ์"
                      sub={`จากใบขอสิทธิ์ ${info.grant.requestNo}: ${info.grant.systems.join(", ")}`} onLabel="สร้างใบ" />
                  ) : (
                    <InfoRow title="ใบยกเลิกสิทธิ์" sub={`มีใบ ${info.grant.existingRevokeNo} แล้ว`} pill="มีแล้ว" />
                  ))}
                  {info.appUser?.isActive && (
                    <InfoRow icon title="บัญชีเข้าระบบนี้" sub={`ปิดและออกจากระบบทุกเครื่อง ${loginNow ? "ทันทีที่ยืนยัน" : fmtDate(date)}`} pill="อัตโนมัติ" />
                  )}
                </ul>
              </section>
            )}
          </>
        )}

        {/* แถบเกาะขอบล่าง — แบบเดียวกับ .nxpw-foot (nx-pm-dialogs.css): พื้นทึบ + margin ติดลบเท่า padding ของหน้าต่าง */}
        <div className="sticky bottom-[-26px] z-[2] -mx-[26px] -mb-[26px] flex flex-wrap items-center justify-between gap-3 border-t border-border bg-card px-[26px] py-3.5 max-[560px]:bottom-[-20px] max-[560px]:-mx-[18px] max-[560px]:-mb-[20px] max-[560px]:px-[18px] max-[560px]:py-3">
          <div className="min-w-0 flex-[1_1_240px] text-[13.5px] leading-relaxed text-muted-foreground" aria-live="polite">
            {summary || "ตั้งเป็นลาออก"}
            {error && <p role="alert" className="mt-1 text-destructive">{error}</p>}
          </div>
          <div className="flex flex-wrap gap-2.5">
            <Button variant="outline" className="min-h-11 px-[18px]" onClick={onClose} disabled={pending}>ยกเลิก</Button>
            <Button className="min-h-11 px-[18px]" onClick={submit} disabled={pending || !info} loading={pending}>ยืนยันลาออก</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function planLabel(plan: string) {
  return plan === "basic" ? "Basic" : plan === "standard" ? "Standard" : plan;
}

function CheckRow({ checked, onChange, title, sub, onLabel }: { checked: boolean; onChange: (v: boolean) => void; title: string; sub: string; onLabel: string }) {
  return (
    <li className="border-t border-border first:border-t-0">
      <label className="grid min-h-[60px] cursor-pointer grid-cols-[44px_minmax(0,1fr)_auto] items-center gap-x-2.5 py-1.5 pl-1.5 pr-3.5 hover:bg-muted/40">
        <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mx-auto h-5 w-5 accent-primary" />
        <span className="grid min-w-0 gap-0.5">
          <b className="text-[14.5px] font-medium">{title}</b>
          <span className="text-[13px] text-muted-foreground">{sub}</span>
        </span>
        <span className={cn("whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[13px]", checked ? "border-primary/50 text-primary" : "border-border text-muted-foreground")}>
          {checked ? onLabel : "ไม่ทำ"}
        </span>
      </label>
    </li>
  );
}

function InfoRow({ title, sub, pill, icon }: { title: string; sub: string; pill: string; icon?: boolean }) {
  return (
    <li className="grid min-h-[60px] grid-cols-[44px_minmax(0,1fr)_auto] items-center gap-x-2.5 border-t border-border py-1.5 pl-1.5 pr-3.5 first:border-t-0">
      <span className="mx-auto grid h-8 w-8 place-items-center rounded-full bg-muted/60">{icon && <Lock className="h-4 w-4" aria-hidden="true" />}</span>
      <span className="grid min-w-0 gap-0.5">
        <b className="text-[14.5px] font-medium">{title}</b>
        <span className="text-[13px] text-muted-foreground">{sub}</span>
      </span>
      <span className="whitespace-nowrap rounded-full border border-border px-2.5 py-0.5 text-[13px] text-muted-foreground">{pill}</span>
    </li>
  );
}
