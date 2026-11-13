import { PageShell } from "@/components/layout/page-shell";
import { StockSubnav } from "@/components/layout/module-subnavs";
import { nxFontVars } from "@/styles/nx-fonts";
import { NxFx } from "@/components/nx/nx-fx";
import { listCountSessions, countStockItemsByGroup } from "@/lib/actions/stock-count";
import { prisma } from "@/lib/prisma";
import { StockCountListNx, type CountCategoryCard, type CountSessionView } from "@/components/stock-count/stock-count-list-nx";
import { TH_TIME_ZONE } from "@/lib/utils";
import { viewGate } from "@/components/layout/require-view";

export const dynamic = "force-dynamic";

const SHORT_DATE = new Intl.DateTimeFormat("th-TH", { day: "numeric", month: "short", year: "2-digit", timeZone: TH_TIME_ZONE });

/** รอบนับสต็อก — หน้าจอ: components/stock-count/stock-count-list-nx.tsx */
export default async function StockCountPage() {
  const denied = await viewGate("stock:view");
  if (denied) return denied;
  const [sessions, categories, itemCounts] = await Promise.all([listCountSessions(), prisma.stockGroup.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }), countStockItemsByGroup()]);
  const nameOf = new Map(categories.map((c) => [c.id, c.name]));

  // listCountSessions เรียงเปิดล่าสุดก่อน — รอบแรกที่เจอของแต่ละกลุ่มจึงเป็นรอบล่าสุด (การ์ด/รอบนับใช้กลุ่มคลัง ไม่ใช่หมวดทรัพย์สิน)
  const cards: CountCategoryCard[] = itemCounts
    .map((c) => {
      const mine = sessions.filter((s) => s.groupId === c.groupId);
      const open = mine.find((s) => s.status === "open");
      const lastClosed = mine.find((s) => s.status === "closed" && s.closedAt);
      return {
        id: c.groupId, name: nameOf.get(c.groupId) ?? `กลุ่ม ${c.groupId}`, items: c.count,
        openSessionId: open?.id ?? null, openedLabel: open ? SHORT_DATE.format(open.openedAt) : null,
        lastClosedLabel: lastClosed?.closedAt ? SHORT_DATE.format(lastClosed.closedAt) : null,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, "th"));

  const views: CountSessionView[] = sessions.map((s, idx) => ({
    id: s.id, categoryName: s.group.name, open: s.status === "open",
    openedLabel: SHORT_DATE.format(s.openedAt), closedLabel: s.closedAt ? SHORT_DATE.format(s.closedAt) : null, openedBy: s.openedByEmail,
    order: sessions.length - idx, total: s.total, counted: s.counted, variance: s.variance,
  }));
  const openCount = views.filter((v) => v.open).length;

  return (
    <PageShell subnav={<StockSubnav />} title="นับสต็อกเป็นรอบ" subtitle={`${views.length} รอบ${openCount ? ` · กำลังนับ ${openCount} รอบ` : ""}`}>
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <StockCountListNx categories={cards} allCategories={categories.map((c) => ({ id: c.id, nameTh: c.name }))} sessions={views} />
        </div>
      </div>
    </PageShell>
  );
}
