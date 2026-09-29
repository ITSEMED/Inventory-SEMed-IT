"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { UserX, AlertTriangle, Clock, Timer } from "lucide-react";
import { Card, CardTitle } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { StatTile, STAT_TILE_ACCENTS } from "@/components/ui/stat-tile";
import { cn } from "@/lib/utils";
import { assignRequest } from "@/lib/actions/repair-requests";
import { AssigneePill } from "@/app/(main)/repairs/requests/row-selects";
import { ACCENT, PRIORITY_META, PRIORITY_RANK, fmtDue, isOpenish, type Row, type Staff } from "@/app/(main)/repairs/requests/shared";
import { StreamBadge, streamNumberTone } from "@/app/(main)/repairs/requests/stream-badge";
import { TicketLabelsProvider, type TicketLabels } from "@/app/(main)/repairs/requests/ticket-labels";

export function DispatchBoardView({ rows, staff, departments, labels }: {
  rows: Row[]; staff: Staff[]; departments: { id: number; name: string }[]; labels: TicketLabels;
}) {
  const router = useRouter();
  const [, start] = useTransition();
  const [priority, setPriority] = useState("");
  const [problemType, setProblemType] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [streamCode, setStreamCode] = useState("");

  const nameByEmail = useMemo(() => {
    const m: Record<string, string> = {};
    for (const s of staff) if (s.email) m[s.email] = s.fullName?.trim() || s.email;
    return m;
  }, [staff]);
  const nameOf = (email: string | null) => (email ? nameByEmail[email] ?? email : null);

  const problemTypes = useMemo(() => Array.from(new Set(rows.flatMap((r) => r.problemTypes))).sort(), [rows]);
  /* ตัวเลือกประเภทคำร้องคำนวณจากข้อมูลบนกระดานเอง — โผล่เฉพาะตอนมีมากกว่า 1 ประเภทปนกันจริง
     (บอร์ดที่มีแต่คำร้อง IT เหมือนเดิมจะไม่เห็นช่องนี้เลย ไม่เพิ่มของรกให้เปล่า ๆ) */
  const streams = useMemo(() => {
    const m = new Map<string, string>();
    for (const r of rows) m.set(r.streamCode, r.streamName);
    return [...m].map(([code, name]) => ({ code, name }));
  }, [rows]);

  const filtered = useMemo(() => rows.filter((r) =>
    (!priority || r.priority === priority) &&
    (!problemType || r.problemTypes.includes(problemType)) &&
    (!departmentId || String(r.departmentId ?? "") === departmentId) &&
    (!streamCode || r.streamCode === streamCode)
  ), [rows, priority, problemType, departmentId, streamCode]);

  const unassigned = useMemo(
    () => filtered.filter((r) => !r.assignedToEmail).sort((a, b) => {
      const pr = (PRIORITY_RANK[b.priority] ?? 0) - (PRIORITY_RANK[a.priority] ?? 0);
      if (pr !== 0) return pr;
      return new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime();
    }),
    [filtered]
  );

  const stats = useMemo(() => ({
    unassignedCount: filtered.filter((r) => !r.assignedToEmail).length,
    unassignedUrgentCount: filtered.filter((r) => !r.assignedToEmail && (r.priority === "high" || r.priority === "medium")).length,
    resolveOverdueCount: filtered.filter((r) => r.overdue).length,
    responseOverdueCount: filtered.filter((r) => r.responseOverdue).length,
  }), [filtered]);

  const byAssignee = useMemo(() => {
    const map = new Map<string, Row[]>();
    for (const r of filtered) {
      if (!r.assignedToEmail || !isOpenish(r.status)) continue;
      const list = map.get(r.assignedToEmail) ?? [];
      list.push(r);
      map.set(r.assignedToEmail, list);
    }
    return Array.from(map.entries()).sort((a, b) => b[1].length - a[1].length);
  }, [filtered]);
  const maxLoad = Math.max(1, ...byAssignee.map(([, list]) => list.length));

  function onAssign(r: Row, email: string | null) {
    start(async () => {
      const res = await assignRequest(r.id, email);
      if (res.success) { toast.success(email ? "มอบหมายแล้ว" : "ยกเลิกการมอบหมายแล้ว"); router.refresh(); }
      else toast.error(res.error ?? "ผิดพลาด");
    });
  }

  return (
    <TicketLabelsProvider value={labels}>
    <div className="space-y-5">
      <div className="stat-compact grid grid-cols-2 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile label="ยังไม่มอบหมาย" value={String(stats.unassignedCount)} sub="งานที่ยังไม่มีเจ้าของ" icon={UserX} accent={STAT_TILE_ACCENTS.primary} />
        <StatTile label="ด่วนสูง/กลาง ค้างมอบหมาย" value={String(stats.unassignedUrgentCount)} sub="ควรจ่ายงานก่อน" icon={AlertTriangle} accent={STAT_TILE_ACCENTS.amber} />
        <StatTile label="เกินกำหนดแก้ไข" value={String(stats.resolveOverdueCount)} sub="เลย SLA แก้ไขเสร็จ" icon={Clock} accent={STAT_TILE_ACCENTS.red} />
        <StatTile label="เกินกำหนดตอบรับ" value={String(stats.responseOverdueCount)} sub="ยังไม่มีการตอบรับ" icon={Timer} accent={STAT_TILE_ACCENTS.violet} />
      </div>

      <Card className="flex flex-wrap items-center gap-3 p-4">
        <div className="w-40">
          <Select aria-label="ความเร่งด่วน" value={priority} onChange={(e) => setPriority(e.target.value)}>
            <option value="">ทุกความเร่งด่วน</option>
            {Object.keys(PRIORITY_META).map((k) => <option key={k} value={k}>{labels.priority[k] ?? PRIORITY_META[k].short}</option>)}
          </Select>
        </div>
        <div className="w-48">
          <Select aria-label="ประเภทปัญหา" value={problemType} onChange={(e) => setProblemType(e.target.value)}>
            <option value="">ทุกประเภท</option>
            {problemTypes.map((t) => <option key={t} value={t}>{t}</option>)}
          </Select>
        </div>
        <div className="w-48">
          <Select aria-label="แผนก" value={departmentId} onChange={(e) => setDepartmentId(e.target.value)}>
            <option value="">ทุกแผนก</option>
            {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </Select>
        </div>
        {streams.length > 1 && (
          <div className="w-52">
            <Select aria-label="ประเภทคำร้อง" value={streamCode} onChange={(e) => setStreamCode(e.target.value)}>
              <option value="">ทุกประเภทคำร้อง</option>
              {streams.map((s) => <option key={s.code} value={s.code}>{s.name}</option>)}
            </Select>
          </div>
        )}
      </Card>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card className="space-y-3 p-5">
          <CardTitle className="text-sm">คิวรอมอบหมาย ({unassigned.length})</CardTitle>
          {unassigned.length === 0 ? (
            <p className="py-6 text-center text-xs text-muted-foreground">ไม่มีคำร้องที่รอมอบหมาย</p>
          ) : (
            <ul className="space-y-2">
              {unassigned.map((r) => {
                const pm = PRIORITY_META[r.priority] ?? PRIORITY_META.medium;
                return (
                  /* แถบสีซ้าย + ป้ายชื่อระบบ = ตัวบอกว่าใบนี้เป็นงานของทีมไหน (HIS/CRM/IT)
                     เดิมหน้านี้ไม่มีอะไรบอกเลยนอกจาก prefix ในเลขที่ใบซึ่งเป็นสีเขียวเหมือนกันหมด
                     ต้องอ่านตัวหนังสือถึงจะรู้ (ผู้ใช้ทัก 2569-09-05) */
                  <li key={r.id} className="relative overflow-hidden rounded-lg border border-border px-3 py-2.5 pl-3.5">
                    {r.streamCode !== "it_support" && (
                      <span className={cn("absolute inset-y-0 left-0 w-1", (ACCENT[r.streamAccent] ?? ACCENT.neutral).bar)} aria-hidden="true" />
                    )}
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Link href={`/repairs/requests/${r.id}`} className={cn("font-mono text-2xs hover:underline", streamNumberTone(r.streamCode))}>{r.requestNo}</Link>
                          <StreamBadge code={r.streamCode} name={r.streamName} accent={r.streamAccent} />
                        </div>
                        <p className="truncate text-xs font-medium text-foreground">{r.description || "—"}</p>
                        <div className="mt-0.5 flex items-center gap-1.5">
                          <span className={cn("rounded-md border px-1.5 py-0.5 text-2xs font-medium", pm.className)}>{labels.priority[r.priority] ?? pm.short}</span>
                          <span className={cn("text-2xs", r.overdue ? "font-semibold text-destructive" : "text-muted-foreground")}>{fmtDue(r.dueDate)}</span>
                        </div>
                      </div>
                      <div className="w-40 shrink-0">
                        <AssigneePill row={r} staff={staff} nameOf={nameOf} disabled={false} onAssign={(email) => onAssign(r, email)} />
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <Card className="space-y-3 p-5">
          <CardTitle className="text-sm">ภาระงานรายคน</CardTitle>
          {byAssignee.length === 0 ? (
            <p className="py-6 text-center text-xs text-muted-foreground">ยังไม่มีใครถืองานอยู่</p>
          ) : (
            <ul className="space-y-3">
              {byAssignee.map(([email, list]) => {
                const s = staff.find((x) => x.email === email);
                const overdueCount = list.filter((r) => r.overdue).length;
                const urgentCount = list.filter((r) => r.priority === "high").length;
                return (
                  <li key={email} className="rounded-lg border border-border p-3">
                    <details>
                      <summary className="cursor-pointer list-none">
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate text-xs font-medium text-foreground">
                              {nameOf(email)}
                              {(s?.team || s?.level) && <span className="ml-1.5 text-2xs font-normal text-muted-foreground">· {[s?.team, s?.level].filter(Boolean).join(" ")}</span>}
                            </p>
                            <p className="mt-0.5 text-2xs text-muted-foreground">
                              {list.length} งาน{overdueCount > 0 ? ` · เกิน SLA ${overdueCount}` : ""}{urgentCount > 0 ? ` · ด่วนสูง ${urgentCount}` : ""}
                            </p>
                          </div>
                          <span className="shrink-0 text-2xs text-muted-foreground">ดูงานที่ถืออยู่ ▾</span>
                        </div>
                        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                          <div
                            className={cn("h-full rounded-full", overdueCount > 0 ? "bg-destructive" : urgentCount > 0 ? "bg-warm" : "bg-primary")}
                            style={{ width: `${(list.length / maxLoad) * 100}%` }}
                          />
                        </div>
                      </summary>
                      <ul className="mt-2.5 space-y-1.5 border-t border-border pt-2.5">
                        {list.map((r) => (
                          <li key={r.id} className="flex items-center justify-between gap-2 text-2xs">
                            <Link href={`/repairs/requests/${r.id}`} className="min-w-0 flex-1 truncate text-primary hover:underline">{r.requestNo} · {r.description || "—"}</Link>
                            <span className={r.overdue ? "shrink-0 font-semibold text-destructive" : "shrink-0 text-muted-foreground"}>{fmtDue(r.dueDate)}</span>
                          </li>
                        ))}
                      </ul>
                    </details>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>
    </div>
    </TicketLabelsProvider>
  );
}
