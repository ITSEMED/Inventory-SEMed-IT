import { PageShell } from "@/components/layout/page-shell";
import { EmptyState } from "@/components/ui/empty-state";
import { listSessions } from "@/lib/actions/stocktake";
import { formatDate } from "@/lib/utils";
import { ListChecks } from "lucide-react";
import Link from "next/link";
import { OpenSessionDialog } from "@/components/stocktake/open-session-dialog";

export const dynamic = "force-dynamic";

export default async function StocktakePage() {
  const sessions = await listSessions();

  return (
    <PageShell title="ตรวจนับทรัพย์สินประจำปี" subtitle="รอบตรวจนับ + หลักฐาน ISO ประจำปี">
      <div className="flex items-center justify-between gap-2">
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
        <div className="space-y-2">
          {sessions.map((s) => (
            <Link
              key={s.id}
              href={`/stocktake/${s.id}`}
              className="surface flex items-center justify-between gap-3 rounded-xl p-4 transition-colors hover:border-primary/30"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-foreground">
                  {s.title || `รอบตรวจนับปี ${s.fiscalYear}`}
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  ปีงบประมาณ {s.fiscalYear} · เปิดเมื่อ {formatDate(s.openedAt)}
                  {s.openedByEmail ? ` โดย ${s.openedByEmail}` : ""}
                </p>
              </div>
              <span
                className={
                  s.status === "open"
                    ? "shrink-0 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-600 dark:text-emerald-400"
                    : "shrink-0 rounded-full border border-border bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground"
                }
              >
                {s.status === "open" ? "กำลังนับ" : "ปิดรอบแล้ว"}
              </span>
            </Link>
          ))}
        </div>
      )}
    </PageShell>
  );
}
