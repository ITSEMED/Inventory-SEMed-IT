import Link from "next/link";
import { ListChecks } from "lucide-react";
import { PageShell } from "@/components/layout/page-shell";
import { StockSubnav } from "@/components/layout/module-subnavs";
import { EmptyState } from "@/components/ui/empty-state";
import { listCountSessions } from "@/lib/actions/stock-count";
import { listCategories } from "@/lib/actions/lookups";
import { formatDate } from "@/lib/utils";
import { OpenCountSessionDialog } from "@/components/stock-count/open-count-session-dialog";

export const dynamic = "force-dynamic";

export default async function StockCountPage() {
  const [sessions, categories] = await Promise.all([listCountSessions(), listCategories()]);
  const categoryOptions = categories.map((c) => ({ id: c.id, nameTh: c.nameTh }));

  return (
    <PageShell title="นับสต็อกเป็นรอบ" subtitle="เปิดรอบนับตามหมวดสินค้า เทียบยอดจริงกับระบบ">
      <StockSubnav />
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">เลือกหมวดแล้วเดินนับ ยืนยันปรับยอดทีละรายการที่มีส่วนต่าง</p>
        <OpenCountSessionDialog categories={categoryOptions} />
      </div>

      {sessions.length === 0 ? (
        <EmptyState
          icon={<ListChecks className="h-8 w-8" />}
          title="ยังไม่เคยเปิดรอบนับสต็อก"
          description="เปิดรอบแรกเพื่อเริ่มนับของหมวดใดหมวดหนึ่ง"
          action={<OpenCountSessionDialog categories={categoryOptions} />}
        />
      ) : (
        <div className="space-y-2">
          {sessions.map((s) => (
            <Link
              key={s.id}
              href={`/stock/count/${s.id}`}
              className="surface flex items-center justify-between gap-3 rounded-xl p-4 transition-colors hover:border-primary/30"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-foreground">{s.category.nameTh}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  เปิดเมื่อ {formatDate(s.openedAt)}{s.openedByEmail ? ` โดย ${s.openedByEmail}` : ""}
                </p>
              </div>
              <span
                className={
                  s.status === "open"
                    ? "shrink-0 rounded-full border border-primary/25 bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary"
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
