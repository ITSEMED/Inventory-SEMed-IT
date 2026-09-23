import { cn } from "@/lib/utils";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { Card } from "@/components/ui/card";
import { BackLink } from "@/components/ui/back-link";
import { StatTile, STAT_TILE_ACCENTS } from "@/components/ui/stat-tile";
import { ReportToolbar } from "@/components/reports/report-toolbar";
import { resolveRange, PERIOD_LABEL } from "@/lib/report-range";
import { buildIncidentSpec } from "@/lib/export/report-specs";
import { getOperator, requireAuth } from "@/lib/actions/_session";
import { formatDateTime, TH_TIME_ZONE } from "@/lib/utils";
import {
  CATEGORY_TH, RESPONSIBILITY_TH, byVendor, fmtMinutes, minutesBetween, monthlyCounts,
  summarizeIncidents, userImpactMinutes, vendorWaitMinutes,
  type IncidentReportRow, type IncidentCategoryKey, type IncidentResponsibilityKey,
} from "@/lib/incident-report";
import { Radio, Clock, Timer, AlertTriangle } from "lucide-react";

export const dynamic = "force-dynamic";

const CATEGORIES: IncidentCategoryKey[] = ["network", "server", "cloud"];
const RESPONSIBILITIES: IncidentResponsibilityKey[] = ["internal", "external", "undetermined"];

/**
 * รายงานเหตุขัดข้องระบบส่วนกลาง — **ใบเดียวมีตัวกรอง** ใช้ได้ทั้งเสนอผู้บริหาร (ไม่กรอง = ภาพรวม)
 * และส่งผู้ให้บริการ (กรองเจ้านั้นแล้วพิมพ์) ตามที่ตกลงกับผู้ใช้ 2569-09-21
 *
 * ทำสองใบแยกกันจะต้องดูแลสองที่ตลอดไป แล้ววันหนึ่งตัวเลขจะไม่ตรงกันเพราะมีคนแก้ใบเดียว —
 * เป็นรูปแบบความผิดพลาดที่ repo นี้เจอซ้ำจนต้องเขียนกฎ "แหล่งเดียว" ไว้เกือบทุกไฟล์
 */
export default async function IncidentReportPage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string; from?: string; to?: string; category?: string; resp?: string; vendor?: string }>;
}) {
  // อ่านอย่างเดียว — ใช้สิทธิ์เท่ากับหน้าทะเบียน /incidents (ล็อกอินก็ดูได้) ไม่ใช่ kpi:write
  // ที่เป็นสิทธิ์ "แก้ไขทะเบียน" เพราะรายงานนี้ต้องส่งต่อให้ผู้บริหาร/จัดซื้อดูด้วย
  await requireAuth();
  const sp = await searchParams;
  const range = resolveRange({ ...sp, period: sp.period ?? "year" });
  const category = CATEGORIES.includes(sp.category as IncidentCategoryKey) ? (sp.category as IncidentCategoryKey) : null;
  const responsibility = RESPONSIBILITIES.includes(sp.resp as IncidentResponsibilityKey) ? (sp.resp as IncidentResponsibilityKey) : null;
  const vendorId = sp.vendor && Number.isFinite(Number(sp.vendor)) ? Number(sp.vendor) : null;

  const [operator, raw, vendorRows] = await Promise.all([
    getOperator(),
    prisma.systemIncident.findMany({
      where: {
        deletedAt: null,
        detectedAt: { gte: range.from, lte: range.to },
        ...(category ? { category } : {}),
        ...(responsibility ? { responsibility } : {}),
        ...(vendorId ? { vendorId } : {}),
      },
      select: {
        id: true, title: true, category: true, responsibility: true, cause: true,
        detectedAt: true, actionStartedAt: true, mitigatedAt: true, restoredAt: true,
        vendor: { select: { id: true, name: true } },
      },
      orderBy: { detectedAt: "desc" },
    }),
    // ⚠️ รายชื่อผู้ให้บริการสำหรับชิปกรอง ต้องเป็น "เจ้าที่มีเหตุขัดข้องจริงในช่วงนี้" เท่านั้น
    // ไม่ใช่ทุกเจ้าในทะเบียน (16 เจ้า ล้น 2 แถวและกดแล้วได้ตารางว่างเปล่า — เจอตอนทดสอบจริง 2569-09-22)
    // ไม่กรองด้วย vendorId ที่ผู้ใช้เลือกอยู่ ไม่งั้นพอกดเจ้าหนึ่งแล้วชิปเจ้าอื่นจะหายหมดจนกดกลับไม่ได้
    prisma.systemIncident.findMany({
      where: {
        deletedAt: null,
        detectedAt: { gte: range.from, lte: range.to },
        vendorId: { not: null },
        ...(category ? { category } : {}),
        ...(responsibility ? { responsibility } : {}),
      },
      select: { vendor: { select: { id: true, name: true } } },
      distinct: ["vendorId"],
    }),
  ]);

  const rows: IncidentReportRow[] = raw.map((r) => ({
    id: r.id, title: r.title, category: r.category, responsibility: r.responsibility, cause: r.cause,
    detectedAt: r.detectedAt, actionStartedAt: r.actionStartedAt, mitigatedAt: r.mitigatedAt, restoredAt: r.restoredAt,
    vendorName: r.vendor?.name ?? null,
  }));

  const vendors = vendorRows
    .map((v) => v.vendor)
    .filter((v): v is { id: number; name: string } => v != null)
    .sort((a, b) => a.name.localeCompare(b.name, "th"));

  const s = summarizeIncidents(rows);
  const monthly = monthlyCounts(rows, TH_TIME_ZONE);
  const vendorStats = byVendor(rows);
  const monthlyMax = Math.max(1, ...monthly.map((m) => m.count));

  const filterBits = [
    `ช่วงเวลา: ${PERIOD_LABEL[range.period] ?? "กำหนดเอง"} · ${range.label}`,
    category ? `ระบบ: ${CATEGORY_TH[category]}` : null,
    responsibility ? `สาเหตุอยู่ที่: ${RESPONSIBILITY_TH[responsibility]}` : null,
    vendorId ? `ผู้ให้บริการ: ${vendors.find((v) => v.id === vendorId)?.name ?? vendorId}` : null,
  ].filter(Boolean) as string[];

  const categoryRows = CATEGORIES.map((c) => {
    const inCat = rows.filter((r) => r.category === c);
    return {
      key: c,
      label: CATEGORY_TH[c],
      total: inCat.length,
      internal: inCat.filter((r) => r.responsibility === "internal").length,
      external: inCat.filter((r) => r.responsibility === "external").length,
      undetermined: inCat.filter((r) => r.responsibility === "undetermined").length,
    };
  });

  const pdfSpec = buildIncidentSpec({
    generatedAt: new Intl.DateTimeFormat("th-TH", { dateStyle: "medium", timeStyle: "short", timeZone: TH_TIME_ZONE }).format(new Date()),
    filterLabel: filterBits.join(" · "),
    preparedBy: operator.name ? { name: operator.name, jobTitle: operator.jobTitle } : undefined,
    kpis: [
      { label: "เหตุขัดข้องทั้งหมด", value: `${s.total} ครั้ง` },
      { label: "ผู้ใช้เดือดร้อนรวม", value: fmtMinutes(s.userImpactCounted ? s.userImpactTotal : null) },
      { label: "รอผู้ให้บริการรวม", value: fmtMinutes(s.vendorWaitCounted ? s.vendorWaitTotal : null) },
      { label: "เริ่มลงมือเฉลี่ย", value: fmtMinutes(s.avgResponse), tone: s.avgResponse != null && s.avgResponse > 30 ? "warn" : "ok" },
    ],
    callouts: [
      ...(s.byResponsibility.external > 0
        ? [{
            text: `${s.byResponsibility.external} จาก ${s.total} ครั้งมีสาเหตุจากผู้ให้บริการภายนอก`
              + (s.vendorWaitCounted ? ` รวมเวลารอผู้ให้บริการ ${fmtMinutes(s.vendorWaitTotal)}` : ""),
            tone: "warn" as const,
          }]
        : []),
      ...(s.noActionTime > 0
        ? [{ text: `${s.noActionTime} ครั้งยังไม่ได้บันทึกเวลาที่เริ่มดำเนินการ — ไม่ถูกนับเข้าค่าเฉลี่ย`, tone: "critical" as const }]
        : []),
    ],
    monthly: monthly.map((m) => ({ label: m.label, count: m.count })),
    categoryRows: categoryRows.map((c) => [c.label, String(c.total), String(c.internal), String(c.external), String(c.undetermined)]),
    vendorRows: vendorStats.map((v) => [v.name, String(v.count), fmtMinutes(v.impactMinutes || null), fmtMinutes(v.waitMinutes || null)]),
    detailRows: rows.map((r) => [
      formatDateTime(r.detectedAt), CATEGORY_TH[r.category], r.title, RESPONSIBILITY_TH[r.responsibility],
      r.vendorName ?? "—", fmtMinutes(minutesBetween(r.detectedAt, r.actionStartedAt)),
      fmtMinutes(userImpactMinutes(r)), fmtMinutes(vendorWaitMinutes(r)),
    ]),
  });

  const qs = (patch: Record<string, string | null>) => {
    const u = new URLSearchParams();
    const merged = { period: sp.period, from: sp.from, to: sp.to, category: sp.category, resp: sp.resp, vendor: sp.vendor, ...patch };
    for (const [k, v] of Object.entries(merged)) if (v) u.set(k, v);
    return `/reports/incidents?${u.toString()}`;
  };

  return (
    <PageShell
      title="รายงานเหตุขัดข้องระบบส่วนกลาง"
      subtitle="ความถี่ · ระยะเวลา · สาเหตุอยู่ที่ใคร — ใบเดียวใช้ได้ทั้งเสนอผู้บริหารและส่งผู้ให้บริการ"
    >
      <BackLink href="/reports" label="กลับหน้าศูนย์รายงาน" className="w-fit" />
      <ReportToolbar basePath="/reports/incidents" period={range.period} from={sp.from} to={sp.to} pdfSpec={pdfSpec} pdfName="incident-report" />

      {/* ตัวกรองเพิ่มเติม — กรองผู้ให้บริการเจ้าเดียวแล้วโหลด PDF ได้ใบสำหรับส่งเจ้านั้นทันที */}
      <Card className="flex flex-wrap items-center gap-x-5 gap-y-2 p-4">
        <FilterGroup label="ระบบ" current={sp.category ?? ""} options={[{ v: "", t: "ทั้งหมด" }, ...CATEGORIES.map((c) => ({ v: c, t: CATEGORY_TH[c] }))]} href={qs} field="category" />
        <FilterGroup label="สาเหตุอยู่ที่" current={sp.resp ?? ""} options={[{ v: "", t: "ทั้งหมด" }, ...RESPONSIBILITIES.map((r) => ({ v: r, t: RESPONSIBILITY_TH[r] }))]} href={qs} field="resp" />
        {(vendors.length > 0 || vendorId) && (
          <FilterGroup label="ผู้ให้บริการ" current={sp.vendor ?? ""} options={[{ v: "", t: "ทั้งหมด" }, ...vendors.map((v) => ({ v: String(v.id), t: v.name }))]} href={qs} field="vendor" />
        )}
      </Card>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile label="เหตุขัดข้องทั้งหมด" value={String(s.total)} sub="ครั้ง ในช่วงที่เลือก" icon={Radio} accent={STAT_TILE_ACCENTS.primary} />
        <StatTile label="ผู้ใช้เดือดร้อนรวม" value={fmtMinutes(s.userImpactCounted ? s.userImpactTotal : null)} sub={`จาก ${s.userImpactCounted} ครั้งที่บันทึกเวลาครบ`} icon={Timer} accent={STAT_TILE_ACCENTS.amber} />
        <StatTile label="รอผู้ให้บริการรวม" value={fmtMinutes(s.vendorWaitCounted ? s.vendorWaitTotal : null)} sub="หลังวางทางเลี่ยงได้แล้ว — อยู่นอกมือ IT" icon={Clock} accent={STAT_TILE_ACCENTS.violet} />
        <StatTile
          label="ยังไม่บันทึกเวลาเริ่มลงมือ"
          value={String(s.noActionTime)}
          sub={s.unresolved ? `ครั้ง · และ ${s.unresolved} ครั้งยังไม่กลับมาปกติ` : "ครั้ง · ไม่เข้าค่าเฉลี่ย KPI"}
          icon={AlertTriangle}
          accent={s.noActionTime ? STAT_TILE_ACCENTS.red : STAT_TILE_ACCENTS.primary}
        />
      </div>

      <Card className="space-y-3 p-5">
        <h2 className="font-manrope text-sm font-semibold text-foreground">จำนวนครั้งต่อเดือน</h2>
        {monthly.length === 0 ? (
          <p className="text-sm text-muted-foreground">ยังไม่มีเหตุขัดข้องในช่วงที่เลือก</p>
        ) : (
          <div className="space-y-1.5">
            {monthly.map((m) => (
              <div key={m.key} className="flex items-center gap-2 text-xs">
                <span className="w-16 shrink-0 text-muted-foreground">{m.label}</span>
                <div className="h-3 min-w-0 flex-1 rounded-full bg-muted/40">
                  <div className="h-3 rounded-full bg-primary" style={{ width: `${Math.max(4, (m.count / monthlyMax) * 100)}%` }} />
                </div>
                <span className="w-10 shrink-0 text-right tabular-nums">{m.count}</span>
              </div>
            ))}
          </div>
        )}
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card className="space-y-3 p-5">
          <h2 className="font-manrope text-sm font-semibold text-foreground">แยกตามระบบที่ล่ม</h2>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-muted-foreground">
                <th className="py-1">ระบบ</th><th>ครั้ง</th><th>ภายใน</th><th>ภายนอก</th><th>ยังไม่สรุป</th>
              </tr>
            </thead>
            <tbody>
              {categoryRows.map((c) => (
                <tr key={c.key} className="border-t border-border-strong">
                  <td className="py-1.5">{c.label}</td>
                  <td className="tabular-nums">{c.total}</td>
                  <td className="tabular-nums">{c.internal}</td>
                  <td className="tabular-nums">{c.external}</td>
                  <td className="tabular-nums text-muted-foreground">{c.undetermined}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>

        <Card className="space-y-3 p-5">
          <h2 className="font-manrope text-sm font-semibold text-foreground">แยกตามผู้ให้บริการ</h2>
          {vendorStats.length === 0 ? (
            <p className="text-sm text-muted-foreground">ยังไม่มีข้อมูล</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-muted-foreground">
                  <th className="py-1">ผู้ให้บริการ</th><th>ครั้ง</th><th>ผู้ใช้เดือดร้อน</th><th>รอผู้ให้บริการ</th>
                </tr>
              </thead>
              <tbody>
                {vendorStats.map((v) => (
                  <tr key={v.name} className="border-t border-border-strong">
                    <td className="py-1.5">{v.name}</td>
                    <td className="tabular-nums">{v.count}</td>
                    <td className="tabular-nums">{fmtMinutes(v.impactMinutes || null)}</td>
                    <td className="tabular-nums text-muted-foreground">{fmtMinutes(v.waitMinutes || null)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      </div>

      <Card className="space-y-3 p-5">
        <h2 className="font-manrope text-sm font-semibold text-foreground">รายครั้ง</h2>
        <p className="text-xs text-muted-foreground">
          ตารางนี้คือส่วนที่ผู้ให้บริการเถียงไม่ได้ — วันเวลา ระยะเวลา และสาเหตุของทุกครั้ง
        </p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[56rem] text-sm">
            <thead>
              <tr className="text-left text-xs text-muted-foreground">
                <th className="py-1">รู้เหตุเมื่อ</th><th>ระบบ</th><th>เรื่อง</th><th>สาเหตุอยู่ที่</th>
                <th>ผู้ให้บริการ</th><th>เริ่มลงมือใน</th><th>ผู้ใช้เดือดร้อน</th><th>รอผู้ให้บริการ</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-t border-border-strong">
                  <td className="whitespace-nowrap py-1.5 tabular-nums">{formatDateTime(r.detectedAt)}</td>
                  <td>{CATEGORY_TH[r.category]}</td>
                  <td className="max-w-[20rem] truncate">
                    <Link href={`/incidents/${r.id}`} className="text-primary underline-offset-4 hover:underline">{r.title}</Link>
                  </td>
                  <td className={r.responsibility === "undetermined" ? "text-muted-foreground" : ""}>{RESPONSIBILITY_TH[r.responsibility]}</td>
                  <td>{r.vendorName ?? "—"}</td>
                  <td className="tabular-nums">{fmtMinutes(minutesBetween(r.detectedAt, r.actionStartedAt))}</td>
                  <td className="tabular-nums">{fmtMinutes(userImpactMinutes(r))}</td>
                  <td className="tabular-nums text-muted-foreground">{fmtMinutes(vendorWaitMinutes(r))}</td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr><td colSpan={8} className="py-6 text-center text-sm text-muted-foreground">ยังไม่มีเหตุขัดข้องในช่วงที่เลือก</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </PageShell>
  );
}

/**
 * คลาสฐานของชิปตัวกรอง — **จำเป็นต้องมี** เพราะ .neb-pill/.neb-pill-active ใน globals.css ให้แค่ "สี"
 * (border-color/background/color) ไม่ได้ให้ border-width, มุมโค้ง หรือ padding เลย ใส่ neb-pill เปล่า ๆ
 * จะได้กล่องสี่เหลี่ยมบีบ ๆ ส่วนชิปที่ถูกเลือกจะไม่มีขอบให้เห็นเลย (บั๊กจริง 2569-09-23)
 * ความสูงขั้นต่ำ 44px บนมือถือตามกติกาพื้นที่กดของ DESIGN.md — ลดเหลือ 36px บนจอใหญ่
 * ต้นแบบ: board-filters.tsx (CHIP) และ procurement-inbox.tsx
 */
const CHIP = "inline-flex min-h-11 items-center rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 sm:min-h-9";

function FilterGroup({ label, current, options, href, field }: {
  label: string;
  current: string;
  options: { v: string; t: string }[];
  href: (patch: Record<string, string | null>) => string;
  field: string;
}) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="text-xs text-muted-foreground">{label}:</span>
      {options.map((o) => (
        <Link
          key={o.v}
          href={href({ [field]: o.v || null })}
          aria-current={current === o.v ? "true" : undefined}
          className={cn(CHIP, current === o.v ? "neb-pill-active" : "neb-pill")}
        >
          {o.t}
        </Link>
      ))}
    </div>
  );
}
