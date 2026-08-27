export const dynamic = "force-dynamic";

import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { resolveRange, PERIOD_LABEL } from "@/lib/report-range";
import { ReportToolbar } from "@/components/reports/report-toolbar";
import { StockSubnav } from "@/components/layout/module-subnavs";
import { formatDateTime, formatCurrency, formatDate } from "@/lib/utils";
import { filterIssueTxns, personKey, departmentKey } from "@/lib/stock-issue-filter";
import { StockIssueTxnTable, type IssueTxnRow } from "@/components/stock/stock-issue-txn-table";
import { ORG } from "@/lib/export/pdf-theme";
import { getOperator } from "@/lib/actions/_session";

type Agg = { name: string; times: number; qty: number; value: number };

export default async function StockByDepartmentReportPage({ searchParams }: { searchParams: Promise<{ period?: string; from?: string; to?: string; person?: string; dept?: string }> }) {
  const sp = await searchParams;
  const range = resolveRange(sp);

  // Next.js คืน string[] ได้ถ้า URL ใส่ query ซ้ำ (เช่น ?person=a&person=b) ทั้งที่ type ประกาศว่าเป็น string
  // เผื่อไว้ก่อน .trim() ไม่งั้นลิงก์ที่แก้มือหรือแชร์มาแบบซ้ำ param จะทำหน้าแตกทั้งหน้า (500)
  const spPerson = Array.isArray(sp.person) ? sp.person[0] : sp.person;
  const spDept = Array.isArray(sp.dept) ? sp.dept[0] : sp.dept;

  // เฉพาะการเบิกออก "ในองค์กร" — ของที่จ่ายให้ลูกค้าไม่ได้ตกเป็นภาระของแผนกไหน
  //
  // ⚠️ ต้องเขียนเป็น OR แบบนี้ ห้ามใช้ `issueType: { not: "customer" }` เฉย ๆ
  // Prisma แปล `not` เป็น SQL ที่ตัดแถว NULL ทิ้ง — วัดบน prod 2026-08-07: ธุรกรรมเบิก 5 แถว
  // เป็น null 2 แถว รายงานเห็นแค่ 3 (คอมเมนต์ที่ actions/stock.ts:125 เตือนไว้ล่วงหน้าแล้ว)
  // operator ไม่ได้ใช้กรอง query txns เลย (แค่ preparedBy ตอน export PDF) — ยิงคู่ขนานแทนรอ sequential
  const [operator, txns] = await Promise.all([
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
      },
      orderBy: { txnDate: "desc" },
    }),
  ]);

  // กรองตาม URL ก่อนรวมยอดทุกอย่าง — KPI, ตารางสรุปทั้ง 3, ตารางธุรกรรม และ pdfSpec
  // จึงมาจากชุดข้อมูลเดียวกันเสมอ ไม่มีทางแสดงตัวเลขไม่ตรงกัน
  const activeFilter = { person: spPerson?.trim() || undefined, dept: spDept?.trim() || undefined };
  const shown = filterIssueTxns(txns, activeFilter);

  const lineValue = (t: (typeof shown)[number]) => t.quantity * Number(t.stockItem?.unitPrice ?? 0);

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

  const ISSUE_TYPE_LABEL: Record<string, string> = { internal: "ใช้ในองค์กร", customer: "ส่งมอบลูกค้า" };
  const txnRows: IssueTxnRow[] = shown.map((t) => ({
    id: t.id,
    // format ที่ server แล้วส่งเป็น string — ถ้าปล่อยให้ client format จะได้ผลต่างกันเวลา timezone
    // ของเครื่องผู้ใช้ไม่ใช่ไทย (Vercel รัน UTC) แล้วเกิด hydration mismatch
    dateLabel: formatDate(t.txnDate),
    dateSort: new Date(t.txnDate).getTime(),
    person: personKey(t),
    department: departmentKey(t),
    itemName: t.stockItem?.name ?? "-",
    quantity: t.quantity,
    unit: t.stockItem?.unit ?? "",
    value: lineValue(t),
    assetId: t.createdAsset?.assetId ?? null,
    issueTypeLabel: ISSUE_TYPE_LABEL[t.issueType ?? "internal"] ?? "ใช้ในองค์กร",
  }));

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
  const filterChips = [
    activeFilter.dept ? { label: "แผนก", value: activeFilter.dept, href: linkWith({ dept: undefined }) } : null,
    activeFilter.person ? { label: "ผู้เบิก", value: activeFilter.person, href: linkWith({ person: undefined }) } : null,
  ].filter((c): c is { label: string; value: string; href: string } => c !== null);

  const summary: { label: string; value: string; accent: string }[] = [
    { label: "ครั้งที่เบิก", value: `${shown.length}`, accent: "#6366f1" },
    { label: "จำนวนรวม (หน่วย)", value: `${totalQty}`, accent: "#f59e0b" },
    { label: "มูลค่ารวม", value: formatCurrency(totalValue), accent: "#10b981" },
    { label: "จำนวนแผนก", value: `${byDepartment.length}`, accent: "#06b6d4" },
    { label: "จำนวนผู้เบิก", value: `${byPerson.length}`, accent: "#ec4899" },
  ];

  const tables: { heading: string; col: string; rows: Agg[]; filterKey?: "person" | "dept" }[] = [
    { heading: "เบิกรายแผนก", col: "แผนก", rows: byDepartment, filterKey: "dept" },
    { heading: "เบิกรายคน", col: "ผู้เบิก", rows: byPerson, filterKey: "person" },
    { heading: "รายการที่ถูกเบิกมากสุด", col: "รายการ", rows: byItem },
  ];

  const pdfSpec = {
    title: "รายงานการเบิกของสิ้นเปลือง รายแผนก / รายคน",
    org: ORG,
    docSlug: "stock-dept",
    preparedBy: operator.name ? { name: operator.name, jobTitle: operator.jobTitle } : undefined,
    generatedAt: formatDateTime(new Date()),
    filterSummary: [
      `ช่วงเวลา: ${PERIOD_LABEL[range.period] ?? "กำหนดเอง"} · ${range.label}`,
      activeFilter.dept ? `แผนก: ${activeFilter.dept}` : "",
      activeFilter.person ? `ผู้เบิก: ${activeFilter.person}` : "",
      "เฉพาะการเบิกใช้ในองค์กร",
    ].filter(Boolean).join(" · "),
    logo: true,
    kpis: summary.map((s) => ({ label: s.label, value: s.value })),
    charts: shown.length
      ? [
          { type: "donut" as const, heading: "สัดส่วนมูลค่าเบิกรายแผนก", items: byDepartment.slice(0, 8).map((d) => ({ name: d.name, count: Math.round(d.value) })) },
          { type: "ranked" as const, heading: "เบิกรายคน (หน่วย)", items: byPerson.slice(0, 10).map((d) => ({ name: d.name, count: d.qty })) },
        ]
      : undefined,
    appendix: true,
    // กรองอยู่ = ใบสรุปของคน/แผนกนั้น ใส่รายการให้ครบ · ไม่กรอง = คงเอกสารเดิมทุกประการ
    // (ไม่กรองแล้วธุรกรรมเป็นร้อยบรรทัด ทำให้ PDF ยาวหลายหน้าโดยไม่มีใครอ่าน — มีปุ่ม Excel อยู่แล้ว)
    table: activeFilter.person || activeFilter.dept
      ? {
          heading: `รายการที่เบิก (${txnRows.length})`,
          columns: ["วันที่", "ผู้เบิก", "รายการ", "จำนวน", "มูลค่า"],
          colFlex: [1, 1.6, 2.4, 0.8, 1.2],
          rows: txnRows.map((r) => [r.dateLabel, r.person, r.itemName, `${r.quantity} ${r.unit}`.trim(), formatCurrency(r.value)]),
        }
      : {
          heading: `สรุปรายแผนก (${byDepartment.length})`,
          columns: ["แผนก", "ครั้ง", "จำนวน", "มูลค่า"],
          colFlex: [2.4, 0.8, 0.8, 1.2],
          rows: byDepartment.map((d) => [d.name, `${d.times}`, `${d.qty}`, formatCurrency(d.value)]),
        },
  };

  return (
    <div className="flex flex-col p-6">
      <div className="no-print mb-3"><StockSubnav /></div>
      <ReportToolbar basePath="/stock/report/by-department" period={range.period} from={sp.from} to={sp.to} pdfSpec={pdfSpec} pdfName="stock-by-department" keepParams={{ person: activeFilter.person, dept: activeFilter.dept }} />

      <div className="print-root mt-4 overflow-hidden rounded-xl border border-border bg-card text-foreground print:border-0">
        <div className="relative overflow-hidden border-b-4 border-primary/60 bg-gradient-to-r from-primary/10 via-card to-card px-6 py-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/15 text-primary print:border print:border-primary/30">
                <span className="text-xl">🏢</span>
              </div>
              <div>
                <h1 className="font-manrope text-xl font-bold tracking-tight">การเบิกของสิ้นเปลือง รายแผนก / รายคน</h1>
                <p className="text-xs text-muted-foreground">โรงพยาบาลซีเมดลีฟวิ่งแคร์ · ระบบทรัพย์สิน IT</p>
              </div>
            </div>
            <div className="text-right text-xs text-muted-foreground">
              <p className="inline-block rounded-md bg-foreground/[0.06] px-2 py-0.5 text-xs font-medium text-foreground">{PERIOD_LABEL[range.period] ?? "กำหนดเอง"}</p>
              <p className="mt-1">{range.label}</p>
              <p className="mt-0.5">พิมพ์เมื่อ {formatDateTime(new Date())}</p>
            </div>
          </div>
        </div>

        <div className="p-6">
          {filterChips.length > 0 && (
            <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-primary/30 bg-primary/[0.06] px-3 py-2">
              <span className="text-xs font-medium text-foreground">กำลังกรอง</span>
              {filterChips.map((c) => (
                <span key={c.label} className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-2 py-0.5 text-xs">
                  <span className="text-muted-foreground">{c.label}</span>
                  <span className="font-medium text-foreground">{c.value}</span>
                  {/* กล่องคลิกขั้นต่ำ 24×24px ตามเกณฑ์ hit target — ตัวอักษร ✕ เองไม่ขยายตาม */}
                  <Link href={c.href} aria-label={`เลิกกรอง${c.label} ${c.value}`} className="no-print ml-0.5 inline-flex min-h-[24px] min-w-[24px] items-center justify-center rounded px-1 text-muted-foreground hover:text-destructive">✕</Link>
                </span>
              ))}
              <Link href={clearHref} className="no-print ml-auto text-xs text-primary hover:underline">ล้างตัวกรองทั้งหมด</Link>
            </div>
          )}
          <div className="mb-1.5 flex items-baseline gap-2">
            <h2 className="text-sm font-semibold">สรุป</h2>
            <span className="text-2xs text-muted-foreground">
              * เฉพาะการเบิก &quot;ใช้ในองค์กร&quot; · มูลค่าประมาณจากราคาต่อหน่วยปัจจุบัน (รายการที่ไม่ระบุราคาคิดเป็น 0)
            </span>
          </div>
          <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-5">
            {summary.map((s) => (
              <div key={s.label} className="relative overflow-hidden rounded-xl border border-border bg-foreground/[0.02] p-3.5 pl-4">
                <span className="absolute left-0 top-0 h-full w-1.5" style={{ background: s.accent }} />
                <p className="text-xs text-muted-foreground">{s.label}</p>
                <p className="mt-0.5 font-manrope text-xl font-bold tabular-nums" style={{ color: s.accent }}>{s.value}</p>
              </div>
            ))}
          </div>

          {tables.map((t) => (
            <div key={t.heading} className="mb-5">
              <h2 className="mb-2 text-sm font-semibold">{t.heading} ({t.rows.length})</h2>
              <div className="overflow-x-auto rounded-xl border border-border">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-border bg-foreground/[0.03] text-left text-2xs uppercase tracking-wider text-muted-foreground">
                      <th className="px-3 py-2">{t.col}</th>
                      <th className="px-3 py-2 text-right">ครั้ง</th>
                      <th className="px-3 py-2 text-right">จำนวน</th>
                      <th className="px-3 py-2 text-right">มูลค่า</th>
                    </tr>
                  </thead>
                  <tbody>
                    {t.rows.map((r, idx) => (
                      <tr key={r.name} className={idx % 2 ? "bg-foreground/[0.015]" : ""}>
                        <td className="px-3 py-2 font-medium">
                          {t.filterKey
                            ? <Link href={linkWith({ [t.filterKey]: r.name } as { person?: string; dept?: string })} className="text-primary hover:underline">{r.name}</Link>
                            : r.name}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums text-muted-foreground">{r.times}</td>
                        <td className="px-3 py-2 text-right font-semibold tabular-nums">{r.qty}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{formatCurrency(r.value)}</td>
                      </tr>
                    ))}
                    {t.rows.length === 0 && <tr><td colSpan={4} className="py-6 text-center text-muted-foreground">ไม่มีการเบิกในช่วงนี้</td></tr>}
                  </tbody>
                </table>
              </div>
            </div>
          ))}

          <div className="mb-2">
            {/* กรองอยู่แล้วเขียนว่า "ทั้งหมด" ทำให้เข้าใจผิดว่าเห็นครบ ทั้งที่เป็นแค่ subset ของคน/แผนกนั้น */}
            <h2 className="mb-2 text-sm font-semibold">{activeFilter.person || activeFilter.dept ? "ธุรกรรมที่กรองอยู่" : "ธุรกรรมทั้งหมด"} ({txnRows.length})</h2>
            <StockIssueTxnTable rows={txnRows} />
          </div>
          {/* บอกขอบเขตบนหน้าจอ ไม่ใช่แค่ในเอกสาร — ไม่งั้นคนอ่านเข้าใจว่านี่คือของทุกอย่างที่คนนั้นได้รับ */}
          <p className="text-2xs text-muted-foreground">
            * รายงานนี้นับเฉพาะการเบิก “ของสิ้นเปลืองจากคลัง” · อุปกรณ์ที่ขึ้นทะเบียนเป็นทรัพย์สินโดยตรง
            (เช่น คอมพิวเตอร์ที่จ่ายให้พนักงาน) ไม่ผ่านคลังจึงไม่อยู่ในรายงานนี้ — ดูได้ที่ประวัติเบิก-จ่ายอุปกรณ์
          </p>
        </div>
      </div>
    </div>
  );
}
