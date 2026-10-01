import { PageShell } from "@/components/layout/page-shell";
import { EmptyState } from "@/components/ui/empty-state";
import { listSessions } from "@/lib/actions/stocktake";
import { formatDate } from "@/lib/utils";
import { ListChecks, ScanLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getNameMap } from "@/lib/user-names.server";
import Link from "next/link";
import { OpenSessionDialog } from "@/components/stocktake/open-session-dialog";

export const dynamic = "force-dynamic";

export default async function StocktakePage() {
  const sessions = await listSessions();
  const nameMap = await getNameMap(sessions.map((s) => s.openedByEmail));

  return (
    <PageShell title="ตรวจนับทรัพย์สินประจำปี" subtitle="รอบตรวจนับ + หลักฐาน ISO ประจำปี">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          ทั้งองค์กรต่อรอบ — เดินสแกน/เลือกจากรายการเพื่อยืนยันว่าอุปกรณ์ยังอยู่จริงและกรอกตำแหน่งให้ครบ
        </p>
        <OpenSessionDialog />
      </div>

      {sessions.length === 0 ? (
        <EmptyState
          icon={<ListChecks className="h-8 w-8" />}
          title="ยังไม่เคยเปิดรอบตรวจนับ"
          description="เปิดรอบแรกเพื่อเริ่มเดินสแกน/ยืนยันตำแหน่งอุปกรณ์ทั้งองค์กร"
          action={<OpenSessionDialog />}
        />
      ) : (
        <div className="space-y-3">
          {sessions.map((s) => {
            const sum = s.summary;
            const pct = sum && sum.totalExpected > 0 ? Math.round((sum.totalCounted / sum.totalExpected) * 100) : 0;
            const open = s.status === "open";
            return (
              <div key={s.id} className="surface rounded-xl p-4 transition-colors hover:border-primary/30">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <Link href={`/stocktake/${s.id}`} className="tap-links min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-foreground">
                      {s.title || `รอบตรวจนับปี ${s.fiscalYear}`}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      ปีงบประมาณ {s.fiscalYear} · เปิดเมื่อ {formatDate(s.openedAt)}
                      {s.openedByEmail ? ` โดย ${nameMap[s.openedByEmail] ?? s.openedByEmail}` : ""}
                      {!open && s.closedAt ? ` · ปิดเมื่อ ${formatDate(s.closedAt)}` : ""}
                    </p>
                  </Link>
                  <span
                    className={
                      open
                        ? "shrink-0 rounded-full border border-primary/25 bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary"
                        : "shrink-0 rounded-full border border-border bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground"
                    }
                  >
                    {open ? "กำลังนับ" : "ปิดรอบแล้ว"}
                  </span>
                </div>

                {sum && (
                  <div className="mt-3 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs">
                      <span className="font-medium tabular-nums text-foreground">
                        นับแล้ว {sum.totalCounted.toLocaleString()} / {sum.totalExpected.toLocaleString()} เครื่อง ({pct}%)
                      </span>
                      <span className="text-muted-foreground">
                        ตำแหน่งไม่ตรง <b className="tabular-nums text-foreground">{sum.totalMismatch.toLocaleString()}</b>
                        {" · "}ไม่มีในระบบ <b className="tabular-nums text-foreground">{sum.totalUnregistered.toLocaleString()}</b>
                      </span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`นับแล้ว ${pct}%`}>
                      <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${pct}%` }} />
                    </div>
                    {!open && <p className="text-2xs text-muted-foreground">ตัวเลข ณ วันปิดรอบ</p>}
                  </div>
                )}

                {open && (
                  <div className="mt-3">
                    <Button asChild variant="primary" size="sm" className="gap-1.5">
                      <Link href={`/stocktake/${s.id}/count`}><ScanLine className="h-4 w-4" /> {sum && sum.totalCounted > 0 ? "นับต่อ" : "เริ่มนับ"}</Link>
                    </Button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </PageShell>
  );
}
