"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { usePageExitGuard } from "@/hooks/use-page-exit-guard";
import { saveRepairApprovalThreshold } from "@/lib/actions/repair-settings";
import { ConfigPage, NumStepper, OwnTag, ResetButton, SaveBar, clampInt } from "@/components/settings/nx-config-parts";

const MIN = 0;
const MAX = 10_000_000;

/** ประโยคเติมตัวเลขแบบเดียวกับหน้า RCA — ปุ่ม −/+ ขยับทีละ 500 บาท พิมพ์ค่าอื่นได้ */
export function RepairApprovalForm({ amount, defaultAmount }: { amount: number; defaultAmount: number }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [base, setBase] = useState(String(amount));
  const [v, setV] = useState(String(amount));

  const cur = clampInt(v, MIN, MAX);
  const dirty = cur !== clampInt(base, MIN, MAX);
  const dialog = usePageExitGuard(dirty);

  function save() {
    start(async () => {
      const r = await saveRepairApprovalThreshold(cur);
      if (!r.ok) { toast.error(r.error ?? "บันทึกไม่สำเร็จ"); return; }
      setV(String(cur)); setBase(String(cur));
      toast.success("บันทึกวงเงินอนุมัติแล้ว");
      router.refresh();
    });
  }

  return (
    <ConfigPage title="วงเงินอนุมัติค่าซ่อม" sub="ใช้กับใบซ่อม ใบเคลม และงานช่างเข้าซ่อม">
      <div className="nxcfg-sec">
        <h2>เกณฑ์</h2>
        <section className="nx-card nx-still nxcfg-card">
          <div className="nxcfg-say">
            ใบที่ค่าใช้จ่ายเกิน
            <NumStepper value={v} min={MIN} max={MAX} step={500} inputWidth={120} label="วงเงินอนุมัติค่าซ่อม (บาท)" disabled={pending} onChange={setV} />
            บาท ปิดงานไม่ได้จนกว่าผู้มีสิทธิ์จะกดอนุมัติ
            <OwnTag show={cur !== defaultAmount} />
            <ResetButton show={cur !== defaultAmount} label="วงเงินอนุมัติค่าซ่อม" onClick={() => setV(String(defaultAmount))} />
            <small>
              ค่าเริ่มต้น {defaultAmount.toLocaleString("th-TH")} บาท · 0 = ต้องอนุมัติทุกใบ · ระหว่างซ่อมทำงานได้ตามปกติ ระบบกันเฉพาะตอนปิดงาน
            </small>
          </div>
        </section>
      </div>

      <SaveBar dirtyCount={dirty ? 1 : 0} saving={pending} onSave={save} onUndo={() => setV(base)} />
      {dialog}
    </ConfigPage>
  );
}
