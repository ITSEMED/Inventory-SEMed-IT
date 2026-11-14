import Link from "@/components/ui/link";
import { prisma } from "@/lib/prisma";
import { ReportPage } from "@/components/reports/nx-report-page";
import { NxReportToolbar } from "@/components/reports/nx-report-toolbar";
import { IncidentDetailTable, type IncidentDetailRow } from "@/components/reports/incident-detail-table";
import "@/components/reports/nx-report-incidents.css";
import { resolveRange, PERIOD_LABEL } from "@/lib/report-range";
import { previousRange, compareDelta } from "@/lib/report-compare";
import { buildIncidentSpec } from "@/lib/export/report-specs";
import { getOperator, requireAuth } from "@/lib/actions/_session";
import { formatDateTime, TH_TIME_ZONE } from "@/lib/utils";
import { CHART_TONE } from "@/lib/chart-colors";
import {
  CATEGORY_TH, RESPONSIBILITY_TH, byVendor, fmtMinutes, minutesBetween, monthlyCounts,
  summarizeIncidents, userImpactMinutes, vendorWaitMinutes,
  type IncidentReportRow, type IncidentCategoryKey, type IncidentResponsibilityKey,
} from "@/lib/incident-report";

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
  const prev = previousRange(range); // การ์ดตัวเลขใน PDF เทียบงวดก่อนที่ยาวเท่ากัน (ตัวกรองระบบ/สาเหตุ/ผู้ให้บริการเดียวกัน)
  const category = CATEGORIES.includes(sp.category as IncidentCategoryKey) ? (sp.category as IncidentCategoryKey) : null;
  const responsibility = RESPONSIBILITIES.includes(sp.resp as IncidentResponsibilityKey) ? (sp.resp as IncidentResponsibilityKey) : null;
  const vendorId = sp.vendor && Number.isFinite(Number(sp.vendor)) ? Number(sp.vendor) : null;

  const [operator, raw, vendorRows, prevRaw] = await Promise.all([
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
    prisma.systemIncident.findMany({
      where: {
        deletedAt: null,
        detectedAt: { gte: prev.from, lte: prev.to },
        ...(category ? { category } : {}),
        ...(responsibility ? { responsibility } : {}),
        ...(vendorId ? { vendorId } : {}),
      },
      select: { id: true, title: true, category: true, responsibility: true, cause: true, detectedAt: true, actionStartedAt: true, mitigatedAt: true, restoredAt: true },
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
  const sp0 = summarizeIncidents(prevRaw.map((r) => ({ ...r, vendorName: null })));
  const word = prev.word;
  const monthly = monthlyCounts(rows, TH_TIME_ZONE);
  const vendorStats = byVendor(rows);
  const monthlyMax = Math.max(1, ...monthly.map((m) => m.count));

  const filterBits = [
    `ช่วงเวลา: ${PERIOD_LABEL[range.period] ?? "กำหนดเอง"} · ${range.label} · เทียบกับ${prev.word} (${prev.label})`,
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
      { label: "เหตุขัดข้องทั้งหมด", value: `${s.total} ครั้ง`, ...compareDelta(s.total, sp0.total || null, { word, higherIsGood: false, format: (n) => `${n} ครั้ง` }) },
      { label: "ผู้ใช้เดือดร้อนรวม", value: fmtMinutes(s.userImpactCounted ? s.userImpactTotal : null), ...(s.userImpactCounted ? compareDelta(s.userImpactTotal, sp0.userImpactCounted ? sp0.userImpactTotal : null, { word, higherIsGood: false, format: (n) => fmtMinutes(n) }) : {}) },
      { label: "รอผู้ให้บริการรวม", value: fmtMinutes(s.vendorWaitCounted ? s.vendorWaitTotal : null), ...(s.vendorWaitCounted ? compareDelta(s.vendorWaitTotal, sp0.vendorWaitCounted ? sp0.vendorWaitTotal : null, { word, higherIsGood: false, format: (n) => fmtMinutes(n) }) : {}) },
      { label: "เริ่มลงมือเฉลี่ย", value: fmtMinutes(s.avgResponse), tone: s.avgResponse != null && s.avgResponse > 30 ? "warn" : "ok", ...(s.avgResponse != null ? compareDelta(Math.round(s.avgResponse), sp0.avgResponse != null ? Math.round(sp0.avgResponse) : null, { word, higherIsGood: false, format: (n) => fmtMinutes(n) }) : {}) },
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

  // ชื่อผู้ให้บริการ → id สำหรับลิงก์กรองในตาราง "แยกตามผู้ให้บริการ" (แถว "ไม่ระบุผู้ให้บริการ" ไม่มี id จึงไม่เป็นลิงก์)
  const vendorIdByName = new Map<string, number>();
  for (const r of raw) if (r.vendor) vendorIdByName.set(r.vendor.name.trim(), r.vendor.id);

  const detailRows: IncidentDetailRow[] = rows.map((r) => ({
    id: r.id,
    detectedAt: formatDateTime(r.detectedAt),
    category: CATEGORY_TH[r.category],
    title: r.title,
    responsibility: RESPONSIBILITY_TH[r.responsibility],
    undetermined: r.responsibility === "undetermined",
    vendor: r.vendorName ?? "—",
    response: fmtMinutes(minutesBetween(r.detectedAt, r.actionStartedAt)),
    impact: fmtMinutes(userImpactMinutes(r)),
    wait: fmtMinutes(vendorWaitMinutes(r)),
  }));

  return (
    <ReportPage
      className="nxic"
      title="รายงานเหตุขัดข้องระบบส่วนกลาง"
      subtitle="ความถี่ · ระยะเวลา · สาเหตุอยู่ที่ใคร — ใบเดียวใช้ได้ทั้งเสนอผู้บริหารและส่งผู้ให้บริการ"
      sub={`${filterBits.join(" · ")} · ${s.total.toLocaleString("th-TH")} ครั้ง`}
    >
      <NxReportToolbar basePath="/reports/incidents" period={range.period} from={sp.from} to={sp.to} pdfSpec={pdfSpec} pdfName="incident-report" />

      {/* ตัวกรองเพิ่มเติม — กรองผู้ให้บริการเจ้าเดียวแล้วโหลด PDF ได้ใบสำหรับส่งเจ้านั้นทันที */}
      <section className="nx-card nx-still nxic-filters" aria-label="ตัวกรองเพิ่มเติม">
        <FilterGroup label="ระบบ" current={sp.category ?? ""} options={[{ v: "", t: "ทั้งหมด" }, ...CATEGORIES.map((c) => ({ v: c, t: CATEGORY_TH[c] }))]} href={qs} field="category" />
        <FilterGroup label="สาเหตุอยู่ที่" current={sp.resp ?? ""} options={[{ v: "", t: "ทั้งหมด" }, ...RESPONSIBILITIES.map((r) => ({ v: r, t: RESPONSIBILITY_TH[r] }))]} href={qs} field="resp" />
        {(vendors.length > 0 || vendorId) && (
          <FilterGroup label="ผู้ให้บริการ" current={sp.vendor ?? ""} options={[{ v: "", t: "ทั้งหมด" }, ...vendors.map((v) => ({ v: String(v.id), t: v.name }))]} href={qs} field="vendor" />
        )}
      </section>

      <div className="nxdm-tiles" style={{ ["--n" as string]: 4 }}>
        <section className="nx-card nx-still nxdm-tile">
          <h3>เหตุขัดข้องทั้งหมด</h3>
          <strong>{String(s.total)}</strong>
          <small>ครั้ง ในช่วงที่เลือก</small>
        </section>
        <section className="nx-card nx-still nxdm-tile">
          <h3>ผู้ใช้เดือดร้อนรวม</h3>
          <strong>{fmtMinutes(s.userImpactCounted ? s.userImpactTotal : null)}</strong>
          <small>{`จาก ${s.userImpactCounted} ครั้งที่บันทึกเวลาครบ`}</small>
        </section>
        <section className="nx-card nx-still nxdm-tile">
          <h3>รอผู้ให้บริการรวม</h3>
          <strong>{fmtMinutes(s.vendorWaitCounted ? s.vendorWaitTotal : null)}</strong>
          <small>หลังวางทางเลี่ยงได้แล้ว — อยู่นอกมือ IT</small>
        </section>
        <section className="nx-card nx-still nxdm-tile">
          <h3>ยังไม่บันทึกเวลาเริ่มลงมือ</h3>
          <strong className={s.noActionTime ? "nxrt-crit" : undefined}>{String(s.noActionTime)}</strong>
          <small>{s.unresolved ? `ครั้ง · และ ${s.unresolved} ครั้งยังไม่กลับมาปกติ` : "ครั้ง · ไม่เข้าค่าเฉลี่ย KPI"}</small>
        </section>
      </div>

      <div className="nxdm-sec">
        <h2>จำนวนครั้งต่อเดือน</h2>
        <section className="nx-card nx-still">
          {monthly.length === 0 ? (
            <div className="nxdm-empty nxic-empty">ยังไม่มีเหตุขัดข้องในช่วงที่เลือก</div>
          ) : (
            <ul className="nxic-months" data-c={CHART_TONE.incident}>
              {monthly.map((m) => (
                <li key={m.key}>
                  <span>{m.label}</span>
                  <div aria-hidden="true"><i style={{ ["--p" as string]: `${Math.max(4, (m.count / monthlyMax) * 100)}%` }} /></div>
                  <b>{m.count}</b>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <div className="nxdm-two">
        <div className="nxdm-sec">
          <h2>แยกตามระบบที่ล่ม</h2>
          <section className="nx-card nx-still nxrt-tblc">
            <table className="nxrt-tbl">
              <thead>
                <tr>
                  <th>ระบบ</th><th className="r">ครั้ง</th><th className="r">ภายใน</th><th className="r">ภายนอก</th><th className="r">ยังไม่สรุป</th>
                </tr>
              </thead>
              <tbody>
                {categoryRows.map((c) => (
                  <tr key={c.key}>
                    <td>
                      <Link href={qs({ category: c.key })} className="nxic-lnk" title={`กรองรายงานเฉพาะระบบ ${c.label}`}>{c.label}</Link>
                    </td>
                    <td className="r" data-l="ครั้ง">{c.total}</td>
                    <td className="r" data-l="ภายใน">{c.internal}</td>
                    <td className="r" data-l="ภายนอก">{c.external}</td>
                    <td className="r nxrt-muted" data-l="ยังไม่สรุป">{c.undetermined}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </div>

        <div className="nxdm-sec">
          <h2>แยกตามผู้ให้บริการ</h2>
          <section className="nx-card nx-still nxrt-tblc">
            {vendorStats.length === 0 ? (
              <div className="nxdm-empty nxic-empty">ยังไม่มีข้อมูล</div>
            ) : (
              <table className="nxrt-tbl">
                <thead>
                  <tr>
                    <th>ผู้ให้บริการ</th><th className="r">ครั้ง</th><th className="r">ผู้ใช้เดือดร้อน</th><th className="r">รอผู้ให้บริการ</th>
                  </tr>
                </thead>
                <tbody>
                  {vendorStats.map((v) => {
                    const id = vendorIdByName.get(v.name);
                    return (
                      <tr key={v.name}>
                        <td>
                          {id != null
                            ? <Link href={qs({ vendor: String(id) })} className="nxic-lnk" title={`กรองรายงานเฉพาะ ${v.name}`}>{v.name}</Link>
                            : v.name}
                        </td>
                        <td className="r" data-l="ครั้ง">{v.count}</td>
                        <td className="r" data-l="ผู้ใช้เดือดร้อน">{fmtMinutes(v.impactMinutes || null)}</td>
                        <td className="r nxrt-muted" data-l="รอผู้ให้บริการ">{fmtMinutes(v.waitMinutes || null)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </section>
        </div>
      </div>

      <div className="nxdm-sec">
        <h2>รายครั้ง</h2>
        <section className="nx-card nx-still nxrt-tblc">
          <p className="nxdm-note nxic-note">
            ตารางนี้คือส่วนที่ผู้ให้บริการเถียงไม่ได้ — วันเวลา ระยะเวลา และสาเหตุของทุกครั้ง
          </p>
          <IncidentDetailTable rows={detailRows} />
        </section>
      </div>
    </ReportPage>
  );
}

/** กลุ่มชิปตัวกรอง — ชิปเป็นลิงก์ (.nxic-chip ใน nx-report-incidents.css ให้ขอบ มุมโค้ง และพื้นที่กด 44px ครบในตัว) ตัวที่เลือกอยู่บอกด้วย aria-current */
function FilterGroup({ label, current, options, href, field }: {
  label: string;
  current: string;
  options: { v: string; t: string }[];
  href: (patch: Record<string, string | null>) => string;
  field: string;
}) {
  return (
    <div className="nxic-fg">
      <span>{label}:</span>
      <div>
        {options.map((o) => (
          <Link
            key={o.v}
            href={href({ [field]: o.v || null })}
            aria-current={current === o.v ? "true" : undefined}
            className="nxic-chip"
          >
            {o.t}
          </Link>
        ))}
      </div>
    </div>
  );
}
