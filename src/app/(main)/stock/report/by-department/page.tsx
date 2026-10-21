export const dynamic = "force-dynamic";

import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { StockSubnav } from "@/components/layout/module-subnavs";
import { nxFontVars } from "@/styles/nx-fonts";
import { NxFx } from "@/components/nx/nx-fx";
import { resolveRange, PERIOD_LABEL } from "@/lib/report-range";
import { NxReportToolbar } from "@/components/reports/nx-report-toolbar";
import { StockDeptReportNxView, type DeptIssueRow, type DeptRankRow } from "@/components/stock/stock-dept-report-nx-view";
import { formatDateTime, formatCurrency, formatDate, TH_TIME_ZONE } from "@/lib/utils";
import { filterIssueTxns, personKey, departmentKey } from "@/lib/stock-issue-filter";
import { txnValue } from "@/lib/stock/stock-report.pure";
import { ORG } from "@/lib/export/pdf-theme";
import { getOperator } from "@/lib/actions/_session";
import { previousRange, compareDelta } from "@/lib/report-compare";
import { viewGate } from "@/components/layout/require-view";

type Agg = { name: string; times: number; qty: number; value: number };
const SHORT_DATE = new Intl.DateTimeFormat("th-TH", { day: "numeric", month: "short", year: "2-digit", timeZone: TH_TIME_ZONE });

/** รายงานการเบิกใช้ในองค์กร รายแผนก / รายคน — หน้าจอ: components/stock/stock-dept-report-nx-view.tsx */
export default async function StockByDepartmentReportPage({ searchParams }: { searchParams: Promise<{ period?: string; from?: string; to?: string; person?: string; dept?: string }> }) {
  const denied = await viewGate("stock:view");
  if (denied) return denied;
  const sp = await searchParams;
  const range = resolveRange(sp);
  const prev = previousRange(range); // การ์ดตัวเลขใน PDF เทียบงวดก่อนที่ยาวเท่ากัน

  // Next.js คืน string[] ได้ถ้า URL ใส่ query ซ้ำ (เช่น ?person=a&person=b) ทั้งที่ type ประกาศว่าเป็น string
  // เผื่อไว้ก่อน .trim() ไม่งั้นลิงก์ที่แก้มือหรือแชร์มาแบบซ้ำ param จะทำหน้าแตกทั้งหน้า (500)
  const spPerson = Array.isArray(sp.person) ? sp.person[0] : sp.person;
  const spDept = Array.isArray(sp.dept) ? sp.dept[0] : sp.dept;

  // เฉพาะการเบิกออก "ในองค์กร" ที่ยังมีผล — ของที่จ่ายให้ลูกค้าไม่ได้ตกเป็นภาระของแผนกไหน
  // (รายการเบิกที่ยกเลิกแล้วเป็นชนิด issue_cancelled จึงไม่ติดเงื่อนไข txnType: "issue")
  //
  // ⚠️ ต้องเขียนเป็น OR แบบนี้ ห้ามใช้ `issueType: { not: "customer" }` เฉย ๆ
  // Prisma แปล `not` เป็น SQL ที่ตัดแถว NULL ทิ้ง — วัดบน prod 2026-08-07: ธุรกรรมเบิก 5 แถว
  // เป็น null 2 แถว รายงานเห็นแค่ 3 (คอมเมนต์ที่ actions/stock.ts:125 เตือนไว้ล่วงหน้าแล้ว)
  // operator ไม่ได้ใช้กรอง query txns เลย (แค่ preparedBy ตอน export PDF) — ยิงคู่ขนานแทนรอ sequential
  const [operator, txns, prevTxns] = await Promise.all([
    getOperator(),
    prisma.stockTransaction.findMany({
      where: {
        txnType: "issue",
        OR: [{ issueType: null }, { issueType: { not: "customer" } }],
        txnDate: { gte: range.from, lte: range.to },
      },
      include: {
        stockItem: { select: { name: true, unit: true, unitPrice: true } },
        employee: { select: { fullName: true, department: { select: { name: true } } } },
        department: { select: { name: true } },
        createdAsset: { select: { assetId: true } },
        repairTicket: { select: { ticketNo: true } },
      },
      orderBy: [{ txnDate: "desc" }, { id: "desc" }],
    }),
    // งวดก่อน: เงื่อนไขเดียวกัน ต่างแค่ช่วงวัน (กรองแผนก/ผู้เบิกด้วย filterIssueTxns ตัวเดียวกันด้านล่าง)
    prisma.stockTransaction.findMany({
      where: { txnType: "issue", OR: [{ issueType: null }, { issueType: { not: "customer" } }], txnDate: { gte: prev.from, lte: prev.to } },
      include: {
        stockItem: { select: { name: true, unit: true, unitPrice: true } },
        employee: { select: { fullName: true, department: { select: { name: true } } } },
        department: { select: { name: true } },
      },
    }),
  ]);

  const procItemIds = [...new Set(txns.map((t) => t.procurementRequestItemId).filter((id): id is number => id != null))];
  const procItems = procItemIds.length
    ? await prisma.procurementRequestItem.findMany({ where: { id: { in: procItemIds } }, select: { id: true, request: { select: { requestNo: true } } } })
    : [];
  const requestNoOf = new Map(procItems.map((i) => [i.id, i.request.requestNo]));

  // กรองตาม URL ก่อนรวมยอดทุกอย่าง — ตัวเลขสรุป อันดับทั้ง 3 ตารางรายการ และ pdfSpec
  // จึงมาจากชุดข้อมูลเดียวกันเสมอ ไม่มีทางแสดงตัวเลขไม่ตรงกัน
  const activeFilter = { person: spPerson?.trim() || undefined, dept: spDept?.trim() || undefined };
  const shown = filterIssueTxns(txns, activeFilter);

  const lineValue = (t: (typeof shown)[number]) => txnValue(t.quantity, t.unitPrice != null ? Number(t.unitPrice) : null, t.stockItem?.unitPrice != null ? Number(t.stockItem.unitPrice) : null);

  function aggregate(keyOf: (t: (typeof shown)[number]) => string): Agg[] {
    const m = new Map<string, Agg>();
    for (const t of shown) {
      const name = keyOf(t);
      const cur = m.get(name) ?? { name, times: 0, qty: 0, value: 0 };
      cur.times += 1;
      cur.qty += t.quantity;
      cur.value += lineValue(t);
      m.set(name, cur);
    }
    return Array.from(m.values()).sort((a, b) => b.value - a.value || b.qty - a.qty);
  }

  const byDepartment = aggregate(departmentKey);
  const byPerson = aggregate(personKey);
  const byItem = aggregate((t) => t.stockItem?.name ?? "-");

  const totalQty = shown.reduce((s, t) => s + t.quantity, 0);
  const totalValue = shown.reduce((s, t) => s + lineValue(t), 0);
  const prevShown = filterIssueTxns(prevTxns, activeFilter);
  const pc = (cur: number, prevN: number, money = false) =>
    compareDelta(cur, prevShown.length ? prevN : null, { word: prev.word, format: money ? (n) => formatCurrency(n) : undefined });
  const prevQty = prevShown.reduce((x, t) => x + t.quantity, 0);
  const prevValue = prevShown.reduce((x, t) => x + txnValue(t.quantity, t.unitPrice != null ? Number(t.unitPrice) : null, t.stockItem?.unitPrice != null ? Number(t.stockItem.unitPrice) : null), 0);

  const rows: DeptIssueRow[] = shown.map((t, idx) => {
    const requestNo = t.procurementRequestItemId != null ? requestNoOf.get(t.procurementRequestItemId) : undefined;
    return {
      id: t.id,
      order: shown.length - idx,
      // จัดรูปที่ server แล้วส่งเป็นข้อความ — Vercel รัน UTC ถ้าให้ client จัดรูปเองจะได้ผลต่างกัน
      date: SHORT_DATE.format(t.txnDate),
      person: personKey(t),
      department: departmentKey(t),
      itemId: t.stockItemId,
      itemName: t.stockItem?.name ?? "-",
      quantity: t.quantity,
      unit: t.stockItem?.unit ?? "",
      value: lineValue(t),
      refs: [
        requestNo ? { label: requestNo, href: `/procurement/${requestNo}` } : null,
        t.repairTicket ? { label: t.repairTicket.ticketNo, href: `/repairs/${t.repairTicket.ticketNo}` } : null,
        t.createdAsset ? { label: t.createdAsset.assetId, href: `/assets/item/${t.createdAsset.assetId}` } : null,
      ].filter((r): r is { label: string; href: string } => r !== null),
    };
  });

  // คงช่วงเวลาเดิมไว้เสมอเวลาเปลี่ยนตัวกรอง ไม่งั้นกดชื่อคนแล้วเด้งกลับไปเดือนปัจจุบัน
  const baseQs = [
    `period=${encodeURIComponent(range.period)}`,
    sp.from ? `from=${encodeURIComponent(sp.from)}` : "",
    sp.to ? `to=${encodeURIComponent(sp.to)}` : "",
  ].filter(Boolean).join("&");
  const linkWith = (patch: { person?: string; dept?: string }) => {
    const next = { ...activeFilter, ...patch };
    const qs = [
      baseQs,
      next.person ? `person=${encodeURIComponent(next.person)}` : "",
      next.dept ? `dept=${encodeURIComponent(next.dept)}` : "",
    ].filter(Boolean).join("&");
    return `/stock/report/by-department?${qs}`;
  };
  const clearHref = `/stock/report/by-department?${baseQs}`;
  const chips = [
    activeFilter.dept ? { label: "แผนก", value: activeFilter.dept, href: linkWith({ dept: undefined }) } : null,
    activeFilter.person ? { label: "ผู้เบิก", value: activeFilter.person, href: linkWith({ person: undefined }) } : null,
  ].filter((c): c is { label: string; value: string; href: string } => c !== null);
  // กดแถวที่กรองอยู่ซ้ำ = เลิกกรอง
  const rank = (list: Agg[], key: "dept" | "person"): DeptRankRow[] => list.map((r) => {
    const active = activeFilter[key] === r.name;
    return { ...r, active, href: linkWith({ [key]: active ? undefined : r.name } as { person?: string; dept?: string }) };
  });

  const periodLabel = PERIOD_LABEL[range.period] ?? "กำหนดเอง";
  const generatedAt = formatDateTime(new Date());
  const summary = [
    { label: "ครั้งที่เบิก", value: `${shown.length}`, ...pc(shown.length, prevShown.length) },
    { label: "จำนวนรวม (หน่วย)", value: `${totalQty}`, ...pc(totalQty, prevQty) },
    { label: "มูลค่ารวม", value: formatCurrency(totalValue), ...pc(totalValue, prevValue, true) },
    { label: "จำนวนแผนก", value: `${byDepartment.length}` },
    { label: "จำนวนผู้เบิก", value: `${byPerson.length}` },
  ];

  const pdfSpec = {
    title: "รายงานการเบิกของสิ้นเปลือง รายแผนก / รายคน",
    org: ORG,
    docSlug: "stock-dept",
    preparedBy: operator.name ? { name: operator.name, jobTitle: operator.jobTitle } : undefined,
    generatedAt,
    filterSummary: [
      `ช่วงเวลา: ${periodLabel} · ${range.label} · เทียบกับ${prev.word} (${prev.label})`,
      activeFilter.dept ? `แผนก: ${activeFilter.dept}` : "",
      activeFilter.person ? `ผู้เบิก: ${activeFilter.person}` : "",
      "เฉพาะการเบิกใช้ในองค์กร",
    ].filter(Boolean).join(" · "),
    logo: true,
    kpis: summary,
    charts: shown.length
      ? [
          { type: "donut" as const, heading: "สัดส่วนมูลค่าเบิกรายแผนก", items: byDepartment.slice(0, 8).map((d) => ({ name: d.name, count: Math.round(d.value) })) },
          { type: "ranked" as const, heading: "เบิกรายคน (หน่วย)", items: byPerson.slice(0, 10).map((d) => ({ name: d.name, count: d.qty })) },
        ]
      : undefined,
    appendix: true,
    // กรองอยู่ = ใบสรุปของคน/แผนกนั้น ใส่รายการให้ครบ · ไม่กรอง = คงเอกสารเดิมทุกประการ
    // (ไม่กรองแล้วธุรกรรมเป็นร้อยบรรทัด ทำให้ PDF ยาวหลายหน้าโดยไม่มีใครอ่าน)
    table: activeFilter.person || activeFilter.dept
      ? {
          heading: `รายการที่เบิก (${rows.length})`,
          columns: ["วันที่", "ผู้เบิก", "รายการ", "จำนวน", "มูลค่า"],
          colFlex: [1, 1.6, 2.4, 0.8, 1.2],
          rows: shown.map((t) => [formatDate(t.txnDate), personKey(t), t.stockItem?.name ?? "-", `${t.quantity} ${t.stockItem?.unit ?? ""}`.trim(), formatCurrency(lineValue(t))]),
        }
      : {
          heading: `สรุปรายแผนก (${byDepartment.length})`,
          columns: ["แผนก", "ครั้ง", "จำนวน", "มูลค่า"],
          colFlex: [2.4, 0.8, 0.8, 1.2],
          rows: byDepartment.map((d) => [d.name, `${d.times}`, `${d.qty}`, formatCurrency(d.value)]),
        },
  };

  return (
    <PageShell subnav={<StockSubnav />} title="การเบิกใช้ในองค์กร รายแผนก / รายคน" subtitle={`${periodLabel} · ${range.label}`}>
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <StockDeptReportNxView
            toolbar={<NxReportToolbar basePath="/stock/report/by-department" period={range.period} from={sp.from} to={sp.to} pdfSpec={pdfSpec} pdfName="stock-by-department" keepParams={{ person: activeFilter.person, dept: activeFilter.dept }} />}
            periodLabel={periodLabel} rangeLabel={range.label} generatedAt={generatedAt}
            totals={{ times: shown.length, qty: totalQty, value: totalValue }}
            chips={chips} clearHref={clearHref}
            byDepartment={rank(byDepartment, "dept")} byPerson={rank(byPerson, "person")} byItem={byItem}
            rows={rows} filtered={Boolean(activeFilter.person || activeFilter.dept)}
          />
        </div>
      </div>
    </PageShell>
  );
}
