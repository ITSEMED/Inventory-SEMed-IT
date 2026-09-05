"use client";

import { useEffect, useMemo, useOptimistic, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Search } from "lucide-react";
import { assignRequest, updateRequestStatus } from "@/lib/actions/repair-requests";
import { KanbanColumnTabs } from "@/components/kanban/kanban-board";
import { PROGRAMMER_COLUMNS, programmerColumnOf, isProgrammerOpenish, type ProgrammerStatus } from "@/lib/programmer-workflow";
import type { Row, Staff } from "@/app/(main)/repairs/requests/shared";
import { ProgrammerBoard } from "./programmer-board";

const TICK_MS = 60_000;
type Patch = { id: number; status?: string; assignedToEmail?: string | null };

/**
 * กระดานเต็มรูปแบบของ /his, /crm — มิเรอร์ RequestsInbox (repairs/requests/requests-inbox.tsx)
 * ที่กรองมาให้เหลือชุดเดียว: หน้านี้กรอง stream ตายตัวจากต้นทาง (page.tsx query เฉพาะ stream นั้น
 * ตั้งแต่ query) จึงไม่มีตัวกรอง "งานของฉัน"/ประเภทคำร้อง/หลายมิติเหมือนบอร์ด IT
 *
 * ตัดสโคปเทียบกับ RequestsInbox โดยเจตนา (ข้อมูลยังใกล้ 0 ใบตอนสร้าง ไม่คุ้มทำโหมดรายการ/bulk actions/
 * ลบคำร้องตั้งแต่ตอนนี้ — เพิ่มทีหลังได้ถ้าปริมาณงานโตจริง): มีแค่โหมดบอร์ด + ค้นหา + เปลี่ยนสถานะ/
 * มอบหมายทีละใบ ไม่มีโหมดรายการ/ตาราง/แบ่งหน้า/สั่งงานหลายใบพร้อมกัน/ลบคำร้อง
 */
export function ProgrammerInbox({ requests, staff, serverNow }: { requests: Row[]; staff: Staff[]; serverNow: number }) {
  const router = useRouter();
  const [, startRow] = useTransition();
  const [busyIds, setBusyIds] = useState<ReadonlySet<number>>(new Set());
  const [nowMs, setNowMs] = useState(serverNow);
  const [search, setSearch] = useState("");
  const [mobileColumn, setMobileColumn] = useState<ProgrammerStatus>("new");
  const openDetail = (r: Row) => router.push(`/repairs/requests/${r.id}`);

  const [rows, applyPatch] = useOptimistic(requests, (state: Row[], patch: Patch) =>
    state.map((r) => (r.id === patch.id ? { ...r, ...patch } : r))
  );

  // SLA เดินตลอดเวลา — เหมือนบอร์ด IT (ดูคอมเมนต์เต็มที่ requests-inbox.tsx)
  useEffect(() => {
    const tick = () => { if (!document.hidden) setNowMs(Date.now()); };
    tick();
    const id = setInterval(tick, TICK_MS);
    document.addEventListener("visibilitychange", tick);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", tick); };
  }, []);

  const nameByEmail = useMemo(() => {
    const m: Record<string, string> = {};
    for (const s of staff) if (s.email) m[s.email] = s.fullName?.trim() || s.email;
    return m;
  }, [staff]);
  const nameOf = (email: string | null) => (email ? nameByEmail[email] ?? email : null);

  const act = (patch: Patch, fn: () => Promise<{ success: boolean; error?: string }>, ok: string) => {
    setBusyIds((s) => new Set(s).add(patch.id));
    startRow(async () => {
      applyPatch(patch);
      try {
        const r = await fn();
        if (r.success) { toast.success(ok); router.refresh(); }
        else toast.error(r.error ?? "ผิดพลาด");
      } finally {
        setBusyIds((s) => { const n = new Set(s); n.delete(patch.id); return n; });
      }
    });
  };
  const onStatus = (r: Row, status: ProgrammerStatus) =>
    act({ id: r.id, status }, () => updateRequestStatus(r.id, status), "อัปเดตสถานะแล้ว");
  const onAssign = (r: Row, email: string | null) =>
    act({ id: r.id, assignedToEmail: email }, () => assignRequest(r.id, email), email ? "มอบหมายแล้ว" : "ยกเลิกการมอบหมายแล้ว");
  const onDropCard = (id: number, colKey: ProgrammerStatus) => {
    const row = live.find((r) => r.id === id);
    if (!row || programmerColumnOf(row.status) === colKey) return;
    onStatus(row, colKey);
  };

  const live = useMemo(
    () => rows.map((r) => {
      const od = isProgrammerOpenish(r.status) && nowMs > new Date(r.dueDate).getTime();
      return od === r.overdue ? r : { ...r, overdue: od };
    }),
    [rows, nowMs]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return live;
    return live.filter((r) =>
      [r.requestNo, r.reporterName, r.departmentName, r.description].filter(Boolean).join(" ").toLowerCase().includes(q)
    );
  }, [live, search]);

  const colCounts = useMemo(() => {
    const c = Object.fromEntries(PROGRAMMER_COLUMNS.map((x) => [x.key, 0])) as Record<ProgrammerStatus, number>;
    for (const r of filtered) c[programmerColumnOf(r.status)]++;
    return c;
  }, [filtered]);

  return (
    <div className="space-y-3">
      <div className="relative w-full sm:max-w-xs">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
        <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="ค้นหา: เลขคำร้อง / ชื่อ / แผนก / รายละเอียด…" aria-label="ค้นหาคำร้อง" className="w-full pl-8" />
      </div>

      <KanbanColumnTabs columns={PROGRAMMER_COLUMNS} value={mobileColumn} onChange={setMobileColumn} counts={colCounts} />

      {filtered.length === 0 ? (
        <Card className="p-8 text-center text-sm text-muted-foreground">
          {search.trim() ? `ไม่พบคำร้องที่ตรงกับ "${search.trim()}"` : "ไม่มีคำร้อง"}
        </Card>
      ) : (
        <ProgrammerBoard rows={filtered} staff={staff} nameOf={nameOf} busyIds={busyIds}
          onOpen={openDetail} onStatus={onStatus} onAssign={onAssign} onDropCard={onDropCard} mobileColumn={mobileColumn} />
      )}
    </div>
  );
}
