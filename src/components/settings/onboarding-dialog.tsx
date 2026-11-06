"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { DatePicker } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { NX_DLG } from "@/styles/nx-fonts";
import { cn, todayISOInThailand } from "@/lib/utils";
import { getOnboardingOptions, startOnboarding } from "@/lib/actions/onboarding";
import type { OnboardingOptions } from "@/lib/onboarding/load";

/**
 * หน้าต่างรับพนักงานใหม่ — คู่ของหน้าต่างลาออก (offboarding-dialog.tsx)
 * แบบที่ผู้ใช้เลือก: docs/mockups/it-gaps-5-7.html ส่วนที่ 5 · งานฝั่ง server: actions/onboarding.ts
 * เปิดจากปุ่ม "รับพนักงานใหม่" ในหน้าพนักงาน หรือจากใบ FM-IT-01 ที่ยังไม่ผูกพนักงาน (grantId)
 * เครื่องที่ติ๊ก = จองไว้ จ่ายจริงตอนกด "ส่งมอบแล้ว" ในวันเริ่มงาน
 */
export function OnboardingDialog({ grantId, onClose, onDone }: {
  grantId?: number | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const [opts, setOpts] = useState<OnboardingOptions | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [grant, setGrant] = useState<string>(grantId ? String(grantId) : "");
  const [fullName, setFullName] = useState("");
  const [nickname, setNickname] = useState("");
  const [jobTitle, setJobTitle] = useState("");
  const [dept, setDept] = useState("");
  const [startDate, setStartDate] = useState(todayISOInThailand);
  /** หมวด → id เครื่องที่เลือก ("" = ไม่จ่าย) */
  const [picks, setPicks] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Partial<Record<"fullName" | "startDate" | "assets", string>>>({});
  const [pending, start] = useTransition();

  const applyGrant = (o: OnboardingOptions, id: string) => {
    const g = o.grants.find((x) => String(x.id) === id);
    if (!g) return;
    setFullName(g.name);
    setJobTitle(g.jobTitle ?? "");
    setDept(g.departmentId ? String(g.departmentId) : "");
  };

  useEffect(() => {
    let cancelled = false;
    void getOnboardingOptions().then((r) => {
      if (cancelled) return;
      if (!r.ok || !r.options) { setLoadError(r.error ?? "โหลดตัวเลือกไม่สำเร็จ"); return; }
      setOpts(r.options);
      // ค่าเริ่มต้น = เลือกเครื่องแรกของคอมกับจอไว้ให้ (กรณีส่วนใหญ่) หมวดอื่นไม่จ่าย
      const init: Record<string, string> = {};
      for (const c of r.options.categories) init[c.code] = (c.code === "01" || c.code === "02") && c.spare[0] ? String(c.spare[0].id) : "";
      setPicks(init);
      if (grantId) applyGrant(r.options, String(grantId));
    });
    return () => { cancelled = true; };
  }, [grantId]);

  const chosen = useMemo(() => Object.values(picks).filter(Boolean).map(Number), [picks]);
  const g = opts?.grants.find((x) => String(x.id) === grant) ?? null;
  const firstName = fullName.trim().split(/\s+/)[0] || "พนักงานใหม่";

  function submit() {
    const e: typeof errors = {};
    if (!fullName.trim()) e.fullName = "ใส่ชื่อ-นามสกุล";
    if (!startDate) e.startDate = "เลือกวันเริ่มงาน";
    setErrors(e);
    if (Object.keys(e).length) return;
    start(async () => {
      const r = await startOnboarding({
        fullName, nickname, jobTitle, departmentId: dept ? Number(dept) : null, startDate,
        accessRequestId: grant ? Number(grant) : null, assetIds: chosen,
      });
      if (!r.ok) { if (r.errors) setErrors(r.errors); toast.error(r.error ?? "เริ่มรับพนักงานใหม่ไม่สำเร็จ"); return; }
      toast.success(`เริ่มเตรียมรับ${firstName}แล้ว${chosen.length ? ` · จอง ${chosen.length} ชิ้น` : ""}`);
      onDone();
    });
  }

  return (
    <Dialog open onOpenChange={(v) => { if (!v && !pending) onClose(); }}>
      <DialogContent className={cn(NX_DLG, "grid max-h-[calc(100dvh-32px)] max-w-[620px] gap-5 overflow-y-auto")} onInteractOutside={(e) => e.preventDefault()}>
        <div className="grid gap-1.5">
          {g && <small className="text-[13px] text-muted-foreground">จากใบขอสิทธิ์ {g.requestNo}{g.jobTitle ? ` · ${g.jobTitle}` : ""}{g.departmentName ? ` · ${g.departmentName}` : ""}</small>}
          <DialogTitle className="text-balance text-xl font-normal">{fullName.trim() ? `รับ${firstName}เข้าทำงาน` : "รับพนักงานใหม่"}</DialogTitle>
          <DialogDescription className="text-[13px] leading-relaxed text-muted-foreground">สร้างทะเบียนพนักงาน ผูกใบขอสิทธิ์ และจองเครื่องไว้ในครั้งเดียว · ความคืบหน้าขึ้นที่แถบ &quot;พนักงานใหม่&quot; ในหน้านี้</DialogDescription>
        </div>

        {loadError ? <p role="alert" className="text-sm text-destructive">{loadError}</p> : !opts ? <p className="text-sm text-muted-foreground">กำลังโหลดตัวเลือก…</p> : (
          <>
            <Field label="ผูกใบขอสิทธิ์ FM-IT-01" hint={opts.grants.length ? "เลือกแล้วระบบเติมชื่อ ตำแหน่ง แผนก ให้ และติดตามการอนุมัติเอง" : "ไม่มีใบ FM-IT-01 ที่ยังไม่ผูกพนักงาน — สร้างใบทีหลังได้"}>
              <Select value={grant} onChange={(e) => { setGrant(e.target.value); applyGrant(opts, e.target.value); }}>
                <option value="">— ไม่ผูก —</option>
                {opts.grants.map((x) => <option key={x.id} value={x.id}>{x.requestNo} · {x.name}{x.systems.length ? ` · ${x.systems.join(", ")}` : ""}</option>)}
              </Select>
            </Field>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="ชื่อ-นามสกุล" required error={errors.fullName}>
                <Input value={fullName} onChange={(e) => setFullName(e.target.value)} maxLength={100} />
              </Field>
              <Field label="ชื่อเล่น">
                <Input value={nickname} onChange={(e) => setNickname(e.target.value)} maxLength={50} />
              </Field>
              <Field label="ตำแหน่ง">
                <Input value={jobTitle} onChange={(e) => setJobTitle(e.target.value)} maxLength={120} />
              </Field>
              <Field label="แผนก">
                <Select value={dept} onChange={(e) => setDept(e.target.value)}>
                  <option value="">— ยังไม่ระบุ —</option>
                  {opts.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </Select>
              </Field>
            </div>

            <Field label="วันเริ่มงาน" required error={errors.startDate} hint="ระบบเตือนถ้าอีก 3 วันจะเริ่มงานแต่ยังเตรียมไม่ครบ">
              <DatePicker value={startDate} onChange={setStartDate} clearable={false} className="max-w-[260px]" />
            </Field>

            <section className="grid gap-2.5" aria-labelledby="on-assets">
              <h3 id="on-assets" className="text-[15px] font-medium">อุปกรณ์ที่จะจ่าย<span className="ml-1.5 font-normal text-muted-foreground">จองจากเครื่องสำรองในคลัง</span></h3>
              <p className="text-[13px] leading-relaxed text-muted-foreground">เครื่องที่เลือกถูกจองไว้ คนอื่นเบิกไม่ได้ แล้วจ่ายจริงตอนกด &quot;ส่งมอบแล้ว&quot; ในวันเริ่มงาน</p>
              {errors.assets && <p role="alert" className="text-[13px] text-destructive">{errors.assets}</p>}
              <ul className="overflow-hidden rounded-[18px] border border-border">
                {opts.categories.map((c) => {
                  const on = !!picks[c.code];
                  return (
                    <li key={c.code} className="grid grid-cols-[44px_minmax(0,1fr)] items-center gap-x-2.5 border-t border-border py-2 pl-1.5 pr-3.5 first:border-t-0">
                      <input type="checkbox" checked={on} disabled={c.spare.length === 0} aria-label={`จ่าย${c.nameTh}`}
                        onChange={() => setPicks((p) => ({ ...p, [c.code]: on ? "" : String(c.spare[0]?.id ?? "") }))} className="mx-auto h-5 w-5 accent-primary" />
                      <span className="grid min-w-0 gap-1.5">
                        <b className="text-[14.5px] font-medium">{c.nameTh}<span className="ml-1.5 font-normal text-muted-foreground">· สำรอง {c.spareTotal} ชิ้น</span></b>
                        {c.spare.length === 0 ? <span className="text-[13px] text-muted-foreground">ไม่มีเครื่องสำรองที่ว่าง</span> : (
                          <Select aria-label={`เลือก${c.nameTh}สำรอง`} disabled={!on} value={picks[c.code] ?? ""} onChange={(e) => setPicks((p) => ({ ...p, [c.code]: e.target.value }))}>
                            {!on && <option value="">ไม่จ่าย</option>}
                            {c.spare.map((a) => <option key={a.id} value={a.id}>{a.label} · {a.assetId}</option>)}
                          </Select>
                        )}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>
          </>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
          <p className="m-0 min-w-0 flex-[1_1_240px] text-[13.5px] text-muted-foreground">
            สร้างทะเบียน <b className="font-medium text-foreground">{fullName.trim() || "—"}</b>{g ? ` · ผูกใบ ${g.requestNo}` : ""} · จอง <b className="font-medium text-foreground">{chosen.length} ชิ้น</b>
          </p>
          <div className="flex flex-wrap gap-2.5">
            <Button variant="outline" className="min-h-11 px-[18px]" onClick={onClose} disabled={pending}>ยกเลิก</Button>
            <Button className="min-h-11 px-[18px]" onClick={submit} disabled={pending || !opts} loading={pending}>เริ่มเตรียมรับ</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
