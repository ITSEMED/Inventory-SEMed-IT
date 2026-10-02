"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { AlertTriangle, ClipboardCheck, FolderOpen, Repeat2, ShieldCheck, UserRound, Wrench } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { SectionCard } from "@/components/ui/section-card";
import { EmptyState } from "@/components/ui/empty-state";
import { DataTable, type Column, type StatusFilter } from "@/components/ui/data-table";
import { StatTile, STAT_TILE_ACCENTS } from "@/components/ui/stat-tile";
import { cn, formatDate } from "@/lib/utils";
import { CAPA_KIND_META, CAPA_STATUS_META, RCA_STATUS_META } from "@/lib/rca/status";
import type { CapaListItem, RcaListItem, loadRcaOverview } from "@/lib/rca-query";
import { NewRcaCaseDialog } from "@/components/rca/new-case-dialog";
import { FmeaTab } from "@/components/rca/fmea-tab";
import type { FmeaData } from "@/lib/fmea-query";
import { CapaStepButton } from "@/components/rca/capa-step";
import type { CapaStatus, RcaStatus } from "@prisma/client";

type Overview = Awaited<ReturnType<typeof loadRcaOverview>>;
type ActionFilter = "all" | "mine" | "overdue" | "awaiting";
const dateOfKey = (k: string) => formatDate(new Date(`${k}T00:00:00.000Z`));

const FILTER_LABEL: Record<ActionFilter, string> = {
  all: "ทั้งหมด", mine: "ของฉัน", overdue: "เกินกำหนด", awaiting: "รอตรวจผล",
};

export function RcaOverviewClient({ overview, owners, meEmail, fmea, fmeaCaps }: {
  overview: Overview; owners: { email: string; name: string }[]; meEmail: string | null;
  fmea: FmeaData; fmeaCaps: { canEdit: boolean; canDelete: boolean; canCreateRca: boolean };
}) {
  const router = useRouter();
  const [tab, setTab] = useState<"cases" | "actions" | "fmea">("cases");
  const [filter, setFilter] = useState<ActionFilter>("all");
  const { stats, cases, actions, shouldDo, recurrences, todayKey } = overview;
  const me = meEmail?.toLowerCase() ?? null;

  const openTab = (t: "cases" | "actions" | "fmea", f: ActionFilter = "all") => { setTab(t); setFilter(f); };

  const shownActions = useMemo(() => actions.filter((a) => {
    if (a.caseStatus !== "actioning" && filter !== "all") return false;
    if (filter === "mine") return !!me && a.ownerEmail.toLowerCase() === me && (a.status === "pending" || a.status === "in_progress");
    if (filter === "overdue") return a.overdue;
    if (filter === "awaiting") return a.status === "done_pending_verify";
    return true;
  }), [actions, filter, me]);

  const caseFilters: StatusFilter[] = useMemo(
    () => (Object.keys(RCA_STATUS_META) as RcaStatus[]).map((s) => ({ key: s, label: RCA_STATUS_META[s].label, count: cases.filter((c) => c.status === s).length })),
    [cases],
  );

  const caseColumns: Column<RcaListItem>[] = [
    { key: "caseNo", label: "เลขที่", sortable: true, sortValue: (r) => r.caseNo, filterText: (r) => r.caseNo, render: (r) => <span className="font-mono text-xs">{r.caseNo}</span> },
    {
      key: "title", label: "เรื่อง", sortable: true, sortValue: (r) => r.title, filterText: (r) => `${r.title} ${r.assetLabel ?? ""}`,
      render: (r) => (
        <div className="min-w-0">
          <p className="truncate font-medium text-foreground">{r.title}</p>
          {r.assetLabel && <p className="flex items-center gap-1 truncate text-xs text-muted-foreground"><Wrench className="h-3 w-3 shrink-0" aria-hidden="true" />{r.assetLabel}</p>}
        </div>
      ),
    },
    { key: "owner", label: "ผู้รับผิดชอบ", sortable: true, sortValue: (r) => r.ownerName, filterText: (r) => r.ownerName, render: (r) => <span className="text-xs">{r.ownerName}</span> },
    {
      key: "actions", label: "มาตรการ", sortable: true, sortValue: (r) => r.actionSettled / Math.max(r.actionTotal, 1),
      render: (r) => (
        <div className="space-y-0.5 text-xs">
          <span className="tabular-nums">{r.actionSettled}/{r.actionTotal} ตรวจผลแล้ว</span>
          {r.overdueCount > 0 && <p className="font-medium text-destructive">เกินกำหนด {r.overdueCount}</p>}
          {r.awaitingCount > 0 && <p className="text-violet">รอตรวจผล {r.awaitingCount}</p>}
        </div>
      ),
    },
    { key: "createdAt", label: "เปิดเมื่อ", sortable: true, sortValue: (r) => r.createdAt, filterText: (r) => formatDate(r.createdAt), render: (r) => <span className="text-xs">{formatDate(r.createdAt)}</span> },
    { key: "status", label: "สถานะ", filterText: (r) => RCA_STATUS_META[r.status].label, render: (r) => <Badge variant={RCA_STATUS_META[r.status].badge}>{RCA_STATUS_META[r.status].label}</Badge> },
  ];

  const actionColumns: Column<CapaListItem>[] = [
    {
      key: "title", label: "มาตรการ", sortable: true, sortValue: (r) => r.title, filterText: (r) => `${r.title} ${r.caseNo} ${r.caseTitle}`,
      render: (r) => (
        <div className="min-w-0">
          <p className="font-medium text-foreground">{r.title}</p>
          <p className="text-xs text-muted-foreground">
            {CAPA_KIND_META[r.kind].label}
            {r.overdue && <span className="ml-1.5 inline-flex items-center gap-0.5 font-medium text-destructive"><AlertTriangle className="h-3 w-3" aria-hidden="true" />เกินกำหนด</span>}
            {r.selfVerified && <span className="ml-1.5 text-warm">· ตรวจโดยผู้ดำเนินการเอง</span>}
          </p>
        </div>
      ),
    },
    {
      key: "case", label: "เรื่อง", sortable: true, sortValue: (r) => r.caseNo, filterText: (r) => `${r.caseNo} ${r.caseTitle}`,
      render: (r) => (
        <Link href={`/rca/${r.caseNo}`} onClick={(e) => e.stopPropagation()} className="block text-xs text-primary underline-offset-4 hover:underline">
          <span className="font-mono">{r.caseNo}</span>
          <span className="block max-w-[16rem] truncate text-muted-foreground">{r.caseTitle}</span>
        </Link>
      ),
    },
    { key: "owner", label: "ผู้รับผิดชอบ", sortable: true, sortValue: (r) => r.ownerName, filterText: (r) => r.ownerName, render: (r) => <span className="text-xs">{r.ownerName}</span> },
    { key: "due", label: "กำหนดเสร็จ", sortable: true, sortValue: (r) => r.dueDateKey, filterText: (r) => r.dueDateKey, render: (r) => <span className={cn("text-xs", r.overdue && "font-medium text-destructive")}>{dateOfKey(r.dueDateKey)}</span> },
    { key: "status", label: "สถานะ", filterText: (r) => CAPA_STATUS_META[r.status as CapaStatus].label, render: (r) => <Badge variant={CAPA_STATUS_META[r.status].badge}>{CAPA_STATUS_META[r.status].label}</Badge> },
    {
      key: "next", label: "ขั้นถัดไป", fixed: true,
      render: (r) => r.caseStatus === "actioning" ? (
        <div onClick={(e) => e.stopPropagation()}>
          <CapaStepButton
            action={{ id: r.id, title: r.title, kind: r.kind, status: r.status, ownerEmail: r.ownerEmail, successCriteria: r.successCriteria, verifyAfterDateKey: r.verifyAfterDateKey, evidenceNote: r.evidenceNote, attachmentCount: r.attachmentCount }}
            meEmail={meEmail} todayKey={todayKey}
          />
        </div>
      ) : null,
    },
  ];

  return (
    <>
      {/* การ์ด "ควรทำ RCA" / "เกิดซ้ำหลังปิด" — ซ่อนทั้งการ์ดเมื่อไม่มีรายการ และอยู่เหนือตาราง (มือถือจะเห็นก่อน) */}
      {(shouldDo.length > 0 || recurrences.length > 0) && (
        <SectionCard title="ควรเปิดเรื่อง RCA" icon={<Repeat2 className="h-4 w-4" />}>
          <ul className="space-y-2">
            {shouldDo.map((s) => (
              <li key={`s${s.assetId}`} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-3 py-2">
                <div className="min-w-0 text-xs">
                  <p className="font-medium text-foreground">{s.assetLabel}</p>
                  <p className="text-muted-foreground">ซ่อม {s.count} ครั้งใน {overview.settings.repeatWindowDays} วัน · ล่าสุด {s.lastTicketNo} ({dateOfKey(s.lastDateKey)}) และยังไม่มีเรื่อง RCA</p>
                </div>
                <NewRcaCaseDialog
                  owners={owners} meEmail={meEmail} variant="outline" label="เปิดเรื่อง"
                  prefill={{ title: `${s.assetLabel} เสียซ้ำ`, problem: `ซ่อม ${s.count} ครั้งในช่วง ${overview.settings.repeatWindowDays} วันล่าสุด (ล่าสุดใบซ่อม ${s.lastTicketNo})`, assetId: s.assetId, assetLabel: s.assetLabel }}
                />
              </li>
            ))}
            {recurrences.map((r) => (
              <li key={`r${r.caseId}`} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/30 bg-destructive/[0.04] px-3 py-2">
                <div className="min-w-0 text-xs">
                  <p className="font-medium text-foreground">เกิดซ้ำหลังปิดเรื่อง <Link href={`/rca/${r.caseNo}`} className="font-mono text-primary hover:underline">{r.caseNo}</Link> — {r.assetLabel}</p>
                  <p className="text-muted-foreground">ใบซ่อมใหม่ {r.ticketNo} ({dateOfKey(r.dateKey)}) ภายใน {overview.settings.recurrenceWatchDays} วันหลังปิด — มาตรการอาจยังไม่ได้ผล</p>
                </div>
                <NewRcaCaseDialog
                  owners={owners} meEmail={meEmail} variant="outline" label="เปิดเรื่องใหม่ (เกิดซ้ำ)"
                  prefill={{ title: `เกิดซ้ำ: ${r.assetLabel}`, problem: `เกิดซ้ำหลังปิดเรื่อง ${r.caseNo} — ใบซ่อมใหม่ ${r.ticketNo}`, assetId: r.assetId, assetLabel: r.assetLabel, parentCaseId: r.caseId }}
                />
              </li>
            ))}
          </ul>
        </SectionCard>
      )}

      <div className="stat-compact grid grid-cols-2 gap-3 lg:grid-cols-5">
        <button type="button" onClick={() => openTab("cases")} className="text-left" aria-label="ดูเรื่อง RCA ที่เปิดอยู่">
          <StatTile label="เรื่องที่เปิดอยู่" value={String(stats.openCases)} sub="วิเคราะห์ + ดำเนินมาตรการ" icon={FolderOpen} accent={STAT_TILE_ACCENTS.primary} />
        </button>
        <button type="button" onClick={() => openTab("actions", "mine")} className="text-left" aria-label="ดูมาตรการของฉัน">
          <StatTile label="มาตรการของฉัน" value={String(stats.myActions)} sub="ที่ต้องทำ" icon={UserRound} accent={STAT_TILE_ACCENTS.violet} />
        </button>
        <button type="button" onClick={() => openTab("actions", "overdue")} className="text-left" aria-label="ดูมาตรการที่เกินกำหนด">
          <StatTile label="เกินกำหนด" value={String(stats.overdue)} sub="มาตรการที่ยังไม่เสร็จ" icon={AlertTriangle} accent={stats.overdue > 0 ? STAT_TILE_ACCENTS.red : STAT_TILE_ACCENTS.emerald} />
        </button>
        <button type="button" onClick={() => openTab("actions", "awaiting")} className="text-left" aria-label="ดูมาตรการที่รอตรวจผล">
          <StatTile label="รอตรวจผล" value={String(stats.awaitingVerify)} sub="ทำเสร็จแล้ว รอตรวจประสิทธิผล" icon={ShieldCheck} accent={STAT_TILE_ACCENTS.amber} />
        </button>
        <div className="col-span-2 lg:col-span-1">
          <StatTile label="เกิดซ้ำหลังปิด" value={String(stats.recurrences)} sub={`ภายใน ${overview.settings.recurrenceWatchDays} วันหลังปิด`} icon={Repeat2} accent={stats.recurrences > 0 ? STAT_TILE_ACCENTS.red : STAT_TILE_ACCENTS.emerald} />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-full border border-border p-0.5" role="group" aria-label="มุมมอง">
          {([["cases", "เรื่อง RCA", cases.length], ["actions", "มาตรการ (CAPA)", actions.length], ["fmea", "FMEA", fmea.rows.length]] as const).map(([k, label, n]) => (
            <button
              key={k} type="button" aria-pressed={tab === k} onClick={() => openTab(k)}
              className={cn("min-h-11 rounded-full px-3.5 py-1 text-xs font-medium transition-colors sm:min-h-9", tab === k ? "bg-primary/15 text-primary" : "text-muted-foreground hover:text-foreground")}
            >
              {label} <span className="tabular-nums opacity-70">({n})</span>
            </button>
          ))}
        </div>
        <NewRcaCaseDialog owners={owners} meEmail={meEmail} />
      </div>

      {tab === "fmea" ? (
        <FmeaTab data={fmea} owners={owners} meEmail={meEmail} {...fmeaCaps} />
      ) : tab === "cases" ? (
        cases.length === 0 ? (
          <EmptyState
            icon={<ClipboardCheck className="h-8 w-8" />}
            title="ยังไม่มีเรื่อง RCA"
            description="RCA คือการไล่หาต้นเหตุจริงของปัญหาที่เกิดซ้ำ (เช่น เครื่องเดิมเสียหลายครั้ง) แล้วกำหนดมาตรการแก้และป้องกัน เปิดเรื่องแรกได้จากปุ่มด้านบน หรือจากหน้าอุปกรณ์/ใบซ่อม"
            action={<NewRcaCaseDialog owners={owners} meEmail={meEmail} />}
          />
        ) : (
          <SectionCard title="เรื่อง RCA" icon={<ClipboardCheck className="h-4 w-4" />}>
            <DataTable
              data={cases} columns={caseColumns} getRowKey={(r) => r.id}
              searchText={(r) => `${r.caseNo} ${r.title} ${r.ownerName} ${r.assetLabel ?? ""}`} searchPlaceholder="ค้นหาเลขที่/เรื่อง/เครื่อง/ผู้รับผิดชอบ…"
              statusOf={(r) => r.status} statusFilters={caseFilters}
              onRowClick={(r) => router.push(`/rca/${r.caseNo}`)}
              emptyText="ไม่พบเรื่องที่ตรงกับตัวกรอง" tableId="rca-cases" urlState
            />
          </SectionCard>
        )
      ) : (
        <SectionCard title="มาตรการแก้ไข/ป้องกัน (CAPA)" icon={<ShieldCheck className="h-4 w-4" />}>
          <div className="mb-3 flex flex-wrap gap-1.5" role="group" aria-label="กรองมาตรการ">
            {(Object.keys(FILTER_LABEL) as ActionFilter[]).map((f) => (
              <button
                key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)}
                className={cn("min-h-11 rounded-full border px-3 py-1 text-xs transition-colors sm:min-h-0", filter === f ? "neb-pill-active" : "neb-pill")}
              >
                {FILTER_LABEL[f]}
              </button>
            ))}
          </div>
          {actions.length === 0 ? (
            <EmptyState
              icon={<ShieldCheck className="h-8 w-8" />} title="ยังไม่มีมาตรการ"
              description="มาตรการเพิ่มได้ในหน้าเรื่อง RCA หลังวิเคราะห์สาเหตุ"
              action={<button type="button" onClick={() => openTab("cases")} className="text-xs text-primary underline-offset-4 hover:underline">ไปที่แท็บเรื่อง RCA</button>}
            />
          ) : (
            <DataTable
              data={shownActions} columns={actionColumns} getRowKey={(r) => r.id}
              searchText={(r) => `${r.title} ${r.caseNo} ${r.caseTitle} ${r.ownerName}`} searchPlaceholder="ค้นหามาตรการ/เรื่อง/ผู้รับผิดชอบ…"
              onRowClick={(r) => router.push(`/rca/${r.caseNo}`)}
              emptyText="ไม่มีมาตรการในตัวกรองนี้" tableId="rca-actions"
            />
          )}
        </SectionCard>
      )}
    </>
  );
}
