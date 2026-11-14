"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "@/components/ui/link";
import { toast } from "sonner";
import { useConfirm } from "@/components/ui/use-confirm";
import { listOnboardingBoard, handOverOnboarding, cancelOnboarding } from "@/lib/actions/onboarding";
import type { OnboardingBoardRow } from "@/lib/onboarding/load";
import { startDateText } from "@/lib/onboarding/progress.pure";
import { formatDate } from "@/lib/utils";
import "./nx-onboarding.css";

/**
 * แถบ "พนักงานใหม่ที่ยังเตรียมไม่ครบ" บนสุดของหน้าพนักงาน — การ์ดละคน ขั้นตอนติ๊กเองจากข้อมูลจริง (progress.pure.ts)
 * ครบทุกขั้นแล้วหายเอง · ไม่มีแผนค้างเลย = ไม่วาดอะไร
 * แบบที่ผู้ใช้เลือก: docs/mockups/it-gaps-5-7.html ส่วนที่ 5
 */
export function OnboardingStrip({ reloadKey }: { reloadKey: number }) {
  const [rows, setRows] = useState<OnboardingBoardRow[] | null>(null);
  const [tick, setTick] = useState(0);
  const [pending, start] = useTransition();
  const { confirm, dialog } = useConfirm();

  useEffect(() => {
    let cancelled = false;
    void listOnboardingBoard().then((r) => { if (!cancelled) setRows(r.ok ? r.rows ?? [] : []); });
    return () => { cancelled = true; };
  }, [reloadKey, tick]);

  if (!rows || rows.length === 0) return dialog;

  async function handOver(r: OnboardingBoardRow) {
    const ok = await confirm({
      title: `ส่งมอบอุปกรณ์ให้${r.name}?`,
      description: `${r.reserved.map((x) => `${x.label} (${x.code})`).join(", ")} จะผูกกับ${r.name}และลงประวัติเครื่องว่าเบิกวันนี้`,
      confirmLabel: "ส่งมอบแล้ว",
    });
    if (!ok) return;
    start(async () => {
      const res = await handOverOnboarding(r.planId);
      if (!res.ok) toast.error(res.error ?? "ส่งมอบไม่สำเร็จ"); else toast.success(`ส่งมอบ ${res.handed} ชิ้นแล้ว`);
      setTick((t) => t + 1);
    });
  }

  async function cancel(r: OnboardingBoardRow) {
    const ok = await confirm({
      title: `ยกเลิกแผนรับ${r.name}?`,
      description: `${r.reserved.length ? `เครื่องที่จองไว้ ${r.reserved.length} ชิ้นกลับเป็นสำรองที่ใครก็เบิกได้ · ` : ""}ทะเบียนพนักงานยังอยู่ ถ้าไม่มาทำงานให้ตั้งลาออกแยก`,
      confirmLabel: "ยกเลิกแผน", tone: "destructive",
    });
    if (!ok) return;
    start(async () => {
      const res = await cancelOnboarding(r.planId);
      if (!res.ok) toast.error(res.error ?? "ยกเลิกไม่สำเร็จ"); else toast.success("ยกเลิกแผนแล้ว");
      setTick((t) => t + 1);
    });
  }

  return (
    <section className="nxon" aria-labelledby="nxon-h">
      <h2 id="nxon-h">พนักงานใหม่ที่ยังเตรียมไม่ครบ<span>{rows.length} คน</span></h2>
      <div className="nxon-cards">
        {rows.map((r) => {
          const p = r.progress;
          const handover = p.steps.find((s) => s.key === "handover");
          return (
            <article key={r.planId} className={p.warn ? "nxon-card warn" : "nxon-card"}>
              <header>
                <i aria-hidden="true">{r.name.slice(0, 1)}</i>
                <div><b>{r.name}</b><span>{r.sub ? `${r.sub} · ` : ""}เริ่มงาน {formatDate(r.startDate)} · {startDateText(p.daysToStart)}</span></div>
                <em aria-label={`เตรียมแล้ว ${p.done} จาก ${p.total} ขั้น`}>{p.done}/{p.total}</em>
              </header>
              <div className="nxon-bar" aria-hidden="true"><i style={{ width: `${(p.done / p.total) * 100}%` }} /></div>
              <ol>
                {p.steps.map((s) => (
                  <li key={s.key} className={s.done ? "done" : undefined}>
                    <span aria-hidden="true">{s.done ? "✓" : ""}</span>
                    <span className="t"><b>{s.title}<span className="nx-sr">{s.done ? " (เสร็จแล้ว)" : " (ยังไม่เสร็จ)"}</span></b>{s.sub && <small>{s.sub}</small>}</span>
                    {s.key === "access" && !s.done && r.accessRequestId && <Link className="nxr-btn" href={`/access-requests/${r.accessRequestId}`}>เปิดใบ</Link>}
                    {s.key === "access" && !r.accessRequestId && <Link className="nxr-btn" href="/access-requests/new">สร้างใบ</Link>}
                    {s.key === "handover" && !handover?.done && <button type="button" className="nxr-btn" disabled={pending} onClick={() => handOver(r)}>ส่งมอบแล้ว</button>}
                  </li>
                ))}
              </ol>
              <footer><button type="button" className="nxon-cancel" disabled={pending} onClick={() => cancel(r)}>ยกเลิกแผนรับ{r.name.split(" ")[0]}</button></footer>
            </article>
          );
        })}
      </div>
      {dialog}
    </section>
  );
}
