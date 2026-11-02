"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ChevronRight, RotateCcw, Search, Trash2 } from "lucide-react";
import { useConfirm } from "@/components/ui/use-confirm";
import { restoreItem, restoreItems, purgeItems, type TrashKind } from "@/lib/actions/trash";
import { daysUntil, formatDateTime } from "@/lib/utils";
import { DataPage } from "./nx-data-parts";

export type TrashItem = { id: number; label: string; sub: string; deletedAt: string };
export type TrashData = { employees: TrashItem[]; departments: TrashItem[]; software: TrashItem[]; requests: TrashItem[]; procurements: TrashItem[]; assets: TrashItem[]; accessRequests: TrashItem[]; designRequests: TrashItem[]; ideas: TrashItem[]; budgetProjects: TrashItem[]; expenses: TrashItem[]; budgetLines: TrashItem[]; pmBatches: TrashItem[]; pmSchedules: TrashItem[]; contracts: TrashItem[]; rcaCases: TrashItem[]; priceComparisons: TrashItem[]; signageScreens: TrashItem[]; signageMedia: TrashItem[]; purchaseRequisitions: TrashItem[] };

const SECTIONS: { kind: TrashKind; title: string; key: keyof TrashData }[] = [
  { kind: "employee", title: "พนักงาน", key: "employees" },
  { kind: "department", title: "แผนก", key: "departments" },
  { kind: "software", title: "ซอฟต์แวร์", key: "software" },
  { kind: "request", title: "คำร้องแจ้งปัญหา", key: "requests" },
  { kind: "procurement", title: "คำขอเบิกอุปกรณ์", key: "procurements" },
  { kind: "asset", title: "อุปกรณ์ (คีย์ผิด/ซ้ำ)", key: "assets" },
  { kind: "access_request", title: "คำขอสิทธิ์ใช้งานระบบ", key: "accessRequests" },
  { kind: "design_request", title: "งานสั่งทำกราฟิก", key: "designRequests" },
  { kind: "rca_case", title: "เรื่อง RCA/CAPA", key: "rcaCases" },
  { kind: "price_comparison", title: "ใบเปรียบเทียบราคา", key: "priceComparisons" },
  { kind: "idea", title: "ไอเดียปรับปรุงพัฒนาระบบ", key: "ideas" },
  { kind: "budget_project", title: "โครงการงบประมาณ", key: "budgetProjects" },
  { kind: "expense", title: "ค่าใช้จ่าย (งบประมาณ)", key: "expenses" },
  { kind: "purchase_requisition", title: "ใบ PR ถึงฝ่ายจัดซื้อ", key: "purchaseRequisitions" },
  { kind: "budget_line", title: "รายการแผนงบ", key: "budgetLines" },
  { kind: "pm_batch", title: "รอบ PM", key: "pmBatches" },
  { kind: "pm_schedule", title: "แผน PM รายเครื่อง", key: "pmSchedules" },
  { kind: "contract", title: "สัญญาบริการ", key: "contracts" },
  { kind: "signage_screen", title: "จอประชาสัมพันธ์", key: "signageScreens" },
  { kind: "signage_media", title: "สื่อจอประชาสัมพันธ์", key: "signageMedia" },
];

const STEP = 8;
type Row = TrashItem & { kind: TrashKind; key: string; days: number };

/** "ลบเมื่อ N วันก่อน" — นับตามปฏิทินไทยจากเวลาที่ server ส่งมา (ไม่ใช้นาฬิกาเบราว์เซอร์ตอน render แรก กัน hydration ไม่ตรง) */
const agoText = (days: number) => (days <= 0 ? "ลบวันนี้" : days === 1 ? "ลบเมื่อวาน" : `ลบเมื่อ ${days} วันก่อน`);

/**
 * ถังขยะ (แบบ B "กองตามประเภท"): กองพับ/กางได้ เรียงกองที่มีของมากสุดก่อน แถวในกองเรียงลบล่าสุดก่อน
 * ติ๊กเลือกหลายรายการแล้วกู้คืนหรือลบถาวรทีเดียวจากแถบเกาะขอบล่าง · ค้นหาข้ามทุกกอง (ตอนค้นหา กองที่มีผลกางเอง)
 */
export function TrashView({ data, isAdmin, nowMs }: { data: TrashData; isAdmin: boolean; nowMs: number }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [query, setQuery] = useState("");
  const [openKinds, setOpenKinds] = useState<Set<TrashKind>>(new Set());
  const [limit, setLimit] = useState<Partial<Record<TrashKind, number>>>({});
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const { confirm, dialog } = useConfirm();

  const groups = useMemo(() => {
    const now = new Date(nowMs);
    return SECTIONS.map((s) => ({
      ...s,
      rows: data[s.key]
        .map((it): Row => ({ ...it, kind: s.kind, key: `${s.kind}:${it.id}`, days: -(daysUntil(it.deletedAt, now) ?? 0) }))
        .sort((a, b) => b.deletedAt.localeCompare(a.deletedAt)),
    })).filter((g) => g.rows.length > 0).sort((a, b) => b.rows.length - a.rows.length);
  }, [data, nowMs]);
  const total = groups.reduce((n, g) => n + g.rows.length, 0);

  const q = query.trim().toLowerCase();
  const shown = groups
    .map((g) => ({ ...g, rows: q ? g.rows.filter((r) => `${r.label} ${r.sub} ${g.title}`.toLowerCase().includes(q)) : g.rows }))
    .filter((g) => g.rows.length > 0);
  const shownTotal = shown.reduce((n, g) => n + g.rows.length, 0);

  // รายการที่ติ๊กไว้ซึ่งยังอยู่ในถังขยะ (หลังกู้คืน/ลบแล้ว refresh ของที่หายไปต้องไม่ถูกนับ)
  const pickedRows = useMemo(() => groups.flatMap((g) => g.rows).filter((r) => picked.has(r.key)), [groups, picked]);

  const toggleGroup = (k: TrashKind) => setOpenKinds((prev) => { const n = new Set(prev); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const togglePick = (key: string) => setPicked((prev) => { const n = new Set(prev); if (n.has(key)) n.delete(key); else n.add(key); return n; });

  function restoreOne(r: Row) {
    start(async () => {
      const res = await restoreItem(r.kind, r.id);
      if (res.ok) { toast.success(`กู้คืน “${r.label}” แล้ว`); setPicked((p) => { const n = new Set(p); n.delete(r.key); return n; }); router.refresh(); }
      else toast.error(res.error ?? "กู้คืนไม่สำเร็จ");
    });
  }

  function restorePicked() {
    const items = pickedRows.map((r) => ({ kind: r.kind, id: r.id }));
    start(async () => {
      const res = await restoreItems(items);
      if (res.done > 0) toast.success(`กู้คืน ${res.done} รายการแล้ว`);
      if (res.failed > 0) toast.error(`กู้คืนไม่ได้ ${res.failed} รายการ — ${res.error ?? "ไม่ทราบสาเหตุ"}`);
      else if (res.done === 0) toast.error(res.error ?? "กู้คืนไม่สำเร็จ");
      setPicked(new Set());
      router.refresh();
    });
  }

  async function purgePicked() {
    const items = pickedRows.map((r) => ({ kind: r.kind, id: r.id }));
    // ถามให้เสร็จก่อนค่อยเปิด transition (ดู use-confirm.tsx)
    const ok = await confirm({
      title: `ลบ ${items.length} รายการถาวร?`,
      description: `${pickedRows.slice(0, 3).map((r) => r.label).join(", ")}${pickedRows.length > 3 ? ` และอีก ${pickedRows.length - 3} รายการ` : ""} จะถูกลบออกจากฐานข้อมูล กู้คืนไม่ได้อีก`,
      confirmLabel: `ลบถาวร ${items.length} รายการ`,
      tone: "destructive",
    });
    if (!ok) return;
    start(async () => {
      const res = await purgeItems(items);
      if (res.done > 0) toast.success(`ลบถาวร ${res.done} รายการแล้ว`);
      if (res.failed > 0) toast.error(`ลบไม่ได้ ${res.failed} รายการ — ${res.error ?? "ไม่ทราบสาเหตุ"}`);
      else if (res.done === 0) toast.error(res.error ?? "ลบไม่สำเร็จ");
      setPicked(new Set());
      router.refresh();
    });
  }

  return (
    <DataPage title="ถังขยะ" sub="รายการที่ถูกลบ กู้คืนได้จนกว่าจะลบถาวร">
      <div className="nxdm-tools">
        <label className="nxr-search">
          <Search aria-hidden="true" />
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="ค้นหาเลขที่ ชื่อ หรือรายละเอียด" aria-label="ค้นหารายการที่ถูกลบ" />
        </label>
        <span className="nxdm-note" role="status">
          {q ? `พบ ${shownTotal} รายการ ใน ${shown.length} ประเภท` : `${total} รายการ ใน ${groups.length} ประเภท`}
        </span>
      </div>

      <section className="nx-card nx-still nxdm-card">
        {shown.length === 0 ? (
          <div className="nxdm-empty">
            <b>{total ? "ไม่พบรายการที่ตรงกับคำค้น" : "ถังขยะว่าง"}</b>
            {total ? "ลองคำอื่น" : "ไม่มีรายการที่ถูกลบ"}
          </div>
        ) : shown.map((g) => {
          const open = q ? true : openKinds.has(g.kind);
          const lim = limit[g.kind] ?? STEP;
          const rest = g.rows.length - lim;
          return (
            <div key={g.kind} className="nxdm-grp">
              <button type="button" className="nxdm-grph" aria-expanded={open} onClick={() => toggleGroup(g.kind)}>
                <ChevronRight aria-hidden="true" />
                <b>{g.title}<small>{agoText(g.rows[0].days).replace("ลบ", "ลบล่าสุด")}</small></b>
                <strong>{g.rows.length}</strong>
              </button>
              {open && (
                <div className="nxdm-grpb">
                  {g.rows.slice(0, lim).map((r) => (
                    <div key={r.key} className="nxdm-pickrow">
                      <label className="nxdm-ck">
                        <input type="checkbox" checked={picked.has(r.key)} onChange={() => togglePick(r.key)} aria-label={`เลือก ${r.label}`} />
                      </label>
                      <div className="nxdm-main">
                        <b>{r.label}</b>
                        <small title={formatDateTime(r.deletedAt)}>{r.sub ? `${r.sub} · ` : ""}{agoText(r.days)}</small>
                      </div>
                      <div className="nxdm-acts">
                        <button type="button" className="nxr-btn" disabled={pending} onClick={() => restoreOne(r)}>
                          <RotateCcw aria-hidden="true" />กู้คืน
                        </button>
                      </div>
                    </div>
                  ))}
                  {rest > 0 && (
                    <div className="nxdm-more">
                      <button type="button" className="nxr-btn" onClick={() => setLimit((p) => ({ ...p, [g.kind]: lim + STEP }))}>
                        แสดงอีก {Math.min(STEP, rest)} จากที่เหลือ {rest}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </section>

      {pickedRows.length > 0 ? (
        <div className="nxdm-foot">
          <p role="status">เลือกไว้ {pickedRows.length} รายการ</p>
          <div>
            <button type="button" className="nxr-btn" disabled={pending} onClick={() => setPicked(new Set())}>ไม่เลือกแล้ว</button>
            {isAdmin && (
              <button type="button" className="nxr-btn dng" disabled={pending} onClick={purgePicked}><Trash2 aria-hidden="true" />ลบถาวร</button>
            )}
            <button type="button" className="nxr-btn pri" disabled={pending} onClick={restorePicked}><RotateCcw aria-hidden="true" />กู้คืนที่เลือก</button>
          </div>
        </div>
      ) : (
        <p className="nxdm-note">
          ติ๊กเลือกหลายรายการเพื่อกู้คืน{isAdmin ? "หรือลบถาวร" : ""}พร้อมกัน (ครั้งละไม่เกิน 100) · แต่ละประเภทแสดง 200 รายการที่ลบล่าสุด
        </p>
      )}
      {dialog}
    </DataPage>
  );
}
