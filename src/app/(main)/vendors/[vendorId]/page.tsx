import { vendorWaitMinutes } from "@/lib/incident-report";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { getSignedUrl, getSignedUrls } from "@/lib/media";
import { VendorDetailView } from "@/components/vendors/vendor-detail-view";
import type { ContractDetail } from "@/components/contracts/contract-dialog";
import { buildVendorScorecard } from "@/lib/utils/vendor-scorecard";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { viewGate } from "@/components/layout/require-view";

/** แยกออกจาก component เพื่อเลี่ยง lint กัน Date.now()/impure call ตรง ๆ ใน render (react-hooks/purity)
 *  ตามแบบ getDashboardData() ที่แยกฟังก์ชัน query ออกจาก component เช่นกัน — ปลอดภัยเพราะนี่คือ
 *  server component (async function) เรียกครั้งเดียวต่อ request ไม่ใช่ client component ที่ re-render ซ้ำ */
function currentTimeMs(): number {
  return Date.now();
}

export const dynamic = "force-dynamic";

export default async function VendorDetailPage({ params }: { params: Promise<{ vendorId: string }> }) {
  const denied = await viewGate("masterdata:view");
  if (denied) return denied;
  const { vendorId } = await params;
  const id = Number(vendorId);
  if (!Number.isFinite(id)) notFound();

  // ทุก query ด้านล่างเป็นอิสระต่อกันและกรองด้วย vendorId ตัวเดียว — ยิงพร้อมกันกัน request waterfall
  // (ยกเว้น allAssetTickets ที่ต้องรู้ assetId จาก repairTickets ก่อน จึงต้องรอ — ดูด้านล่าง)
  // avgTurnaroundRow ก็อิสระเหมือนกัน (ไม่ผูกกับ vendorId เลย) — เดิมแยกไปรอสุดท้ายเดี่ยว ๆ นอก Promise.all
  const [vendor, allAssets, sites, purchasedAssets, purchaseAgg, stockReceipts, stockAgg, spendByYear, procurements, repairTickets, avgTurnaroundRows, vendorIncidents, auditLog, allVendorNames] = await Promise.all([
    prisma.vendor.findUnique({
      where: { id },
      include: {
        contacts: { orderBy: [{ isPrimary: "desc" }, { name: "asc" }] },
        contracts: {
          where: { deletedAt: null },
          include: {
            // "ทรัพย์สินที่ดูแล" ต้องมาจากเครื่องที่ผูกกับสัญญาบริการของ vendor นี้ (ContractAsset)
            // ไม่ใช่ Asset.vendorId ("ผู้ขาย" ตอนซื้อเครื่อง) ซึ่งเป็นคนละความสัมพันธ์กัน
            assets: { include: { asset: { select: { id: true, assetId: true, deviceName: true, brand: true, status: true, warrantyEnd: true } } } },
            attachments: { orderBy: { createdAt: "desc" } },
          },
          orderBy: { endDate: "asc" },
        },
      },
    }),
    prisma.asset.findMany({ select: { id: true, assetId: true, deviceName: true, brand: true }, orderBy: { assetId: "asc" } }),
    prisma.site.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
    // อุปกรณ์ที่ "ซื้อจากร้านนี้" (Asset.vendorId) — คนละชุดกับทรัพย์สินตามสัญญาข้างบน
    // ร้านที่ขายของแต่ไม่มีสัญญา MA เดิมจะขึ้น "0 รายการ" ทั้งที่ขายไปหลายสิบเครื่อง
    prisma.asset.findMany({
      where: { vendorId: id },
      select: { id: true, assetId: true, deviceName: true, brand: true, status: true, purchasePrice: true, dateAdded: true, warrantyEnd: true, category: { select: { nameTh: true } } },
      orderBy: [{ dateAdded: "desc" }, { assetId: "asc" }],
      take: 200,
    }),
    prisma.asset.aggregate({ where: { vendorId: id }, _sum: { purchasePrice: true }, _count: true }),
    prisma.stockTransaction.findMany({
      where: { vendorId: id, txnType: "receive" },
      select: { id: true, txnDate: true, quantity: true, unitPrice: true, stockItem: { select: { name: true, unit: true } } },
      orderBy: { txnDate: "desc" },
      take: 50,
    }),
    prisma.stockTransaction.aggregate({ where: { vendorId: id, txnType: "receive" }, _count: true }),
    // ยอดเบิกจ่ายต่อปีงบ — groupBy ไม่ใช่ findMany เพราะต้องการแค่ยอดรวมต่อปี ไม่ใช่รายการทั้งหมด
    prisma.expense.groupBy({
      by: ["fiscalYearBE"],
      where: { vendorId: id, deletedAt: null },
      _sum: { baseAmount: true, vatAmount: true, whtAmount: true },
      _count: true,
      orderBy: { fiscalYearBE: "desc" },
    }),
    prisma.procurementRequest.findMany({
      where: { vendorId: id, deletedAt: null },
      select: { id: true, requestNo: true, poNumber: true, orderedAt: true, status: true, createdAt: true },
      orderBy: [{ orderedAt: "desc" }, { createdAt: "desc" }],
      take: 20,
    }),
    prisma.repairTicket.findMany({
      where: { vendorId: id, status: { not: "cancelled" }, deletedAt: null },
      select: {
        id: true, ticketNo: true, assetId: true, status: true, type: true, cost: true, sentDate: true, returnedDate: true,
        claimRef: true, claimOutcome: true, replacementSerial: true, createdAt: true,
        asset: { select: { assetId: true, deviceName: true } },
      },
      orderBy: { createdAt: "desc" },
      // ร้านที่ทำงานมาหลายปีอาจมีใบซ่อมเป็นพันใบ — ไม่มีเพดานมาก่อนเลย ตารางในหน้า UI ก็ยังต้องแบ่งหน้า
      // แสดงอยู่ดี (ดู pagedContracts/pagedVendorAssets) จำกัดไว้เท่าที่หน้าเว็บใช้จริง
      take: 500,
    }),
    // เฉลี่ยเวลาซ่อมของ "ทุกร้าน" — เดิมดึงทุกแถวของใบซ่อมที่ปิดงานแล้ว "ทั้งระบบทุกร้าน" มาเฉลี่ยเองใน JS
    // (ไม่มี where กรองอะไรเลย โตไม่มีเพดานตามอายุระบบ) ย้ายมาเฉลี่ยที่ DB แทนด้วย raw SQL แถวเดียว
    // sent_date/returned_date เป็นคอลัมน์ type DATE (ไม่ใช่ timestamp) — "date - date" ใน Postgres
    // คืนเป็นจำนวนวัน (integer) ตรงๆ อยู่แล้ว ไม่ใช่ interval จึงใช้ EXTRACT(EPOCH ...) ไม่ได้
    // (ลองแล้วพัง: "function pg_catalog.extract(unknown, integer) does not exist")
    // returned_date >= sent_date ต้องตรงกับ computeTurnaroundDays() ที่ตัดใบวันที่ติดลบทิ้ง — เดิมไม่กรอง
    // ใบที่กรอกวันสลับกัน 3 ใบดึงค่าเฉลี่ยทุกร้านเป็น −30 วัน ทุกร้านเลยขึ้น "ช้ากว่าค่าเฉลี่ย" (2569-09-23)
    prisma.$queryRaw<{ avgDays: number | null }[]>`
      SELECT AVG(returned_date - sent_date) AS "avgDays"
      FROM repair_tickets
      WHERE status::text = 'returned' AND deleted_at IS NULL AND sent_date IS NOT NULL AND returned_date IS NOT NULL
        AND returned_date >= sent_date
    `,
    // เหตุขัดข้องระบบที่ผูกกับผู้ให้บริการรายนี้ — ใช้ทำ "เวลารอผู้ให้บริการเฉลี่ย" (ดู KPI M3)
    prisma.systemIncident.findMany({
      where: { vendorId: id, deletedAt: null },
      select: { detectedAt: true, actionStartedAt: true, mitigatedAt: true, restoredAt: true },
    }),
    // ประวัติการแก้ไขของร้านนี้ (แก้ข้อมูล/สถานะ/คะแนน/ผู้ติดต่อ/รวมร้าน) — actions/vendor.ts ลง entity "vendor"
    prisma.auditLog.findMany({
      where: { entity: "vendor", entityId: id },
      select: { id: true, action: true, summary: true, byEmail: true, createdAt: true },
      orderBy: { createdAt: "desc" },
      take: 20,
    }),
    // รายชื่อร้านทั้งหมด (id+ชื่อ) — ให้ไดอะล็อกแก้ไขเตือนเมื่อแก้ชื่อไปคล้าย/ชนร้านอื่น
    prisma.vendor.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  if (!vendor) notFound();

  // ใบซ่อม "ทุกร้าน ทุกช่วงเวลา" ของเครื่องที่ร้านนี้เคยซ่อม — ใช้หา follow-up ว่าซ่อมแล้วกลับมาเสียซ้ำไหม
  // ต้องรอ repairTickets ก่อนเพราะต้องรู้ assetId — เป็น round-trip ที่ 2 (ไม่ใช่ query ต่อใบ)
  // แพตเทิร์นเดียวกับ reports/vendors/page.tsx เป๊ะ ๆ
  const ticketAssetIds = Array.from(new Set(repairTickets.map((t) => t.assetId)));
  const allAssetTickets = ticketAssetIds.length
    ? await prisma.repairTicket.findMany({
        where: { assetId: { in: ticketAssetIds }, deletedAt: null },
        select: { assetId: true, createdAt: true, status: true },
      })
    : [];

  const allPaths = vendor.contracts.flatMap((c) => c.attachments.map((a) => a.filePath));
  const [signed, logoSigned] = await Promise.all([
    allPaths.length ? getSignedUrls(allPaths) : Promise.resolve({} as Record<string, string>),
    getSignedUrl(vendor.logoUrl),
  ]);

  const contracts: ContractDetail[] = vendor.contracts.map((c) => ({
    id: c.id, contractNo: c.contractNo, title: c.title, kind: c.kind,
    vendorId: c.vendorId, vendorName: c.vendorName, siteId: c.siteId,
    slaTerms: c.slaTerms, contactName: c.contactName, contactPhone: c.contactPhone, contactEmail: c.contactEmail, contactNote: c.contactNote,
    value: c.value != null ? Number(c.value) : null, billingCycle: c.billingCycle,
    startDate: c.startDate.toISOString(), endDate: c.endDate.toISOString(), autoRenew: c.autoRenew, notes: c.notes,
    assetIds: c.assets.map((ca) => ca.asset.id),
    attachments: c.attachments.map((a) => ({ id: a.id, fileName: a.fileName, contentType: a.contentType, url: signed[a.filePath] ?? null })),
  }));

  // รวมเครื่องที่ผูกกับทุกสัญญาของ vendor นี้ ตัดซ้ำด้วย asset id (เครื่องเดียวอาจผูกได้หลายสัญญา เช่นต่ออายุ)
  const vendorAssetsMap = new Map<number, { id: number; assetId: string; label: string; status: (typeof vendor.contracts)[number]["assets"][number]["asset"]["status"]; warrantyEnd: Date | null }>();
  for (const c of vendor.contracts) {
    for (const ca of c.assets) {
      vendorAssetsMap.set(ca.asset.id, { id: ca.asset.id, assetId: ca.asset.assetId, label: ca.asset.deviceName ?? ca.asset.brand ?? "", status: ca.asset.status, warrantyEnd: ca.asset.warrantyEnd });
    }
  }
  const vendorAssets = Array.from(vendorAssetsMap.values()).sort((a, b) => a.assetId.localeCompare(b.assetId));

  // คะแนนร้านซ่อมของ "ร้านนี้ร้านเดียว" — ใช้สูตรกลางตัวเดียวกับหน้า /reports/vendors ห้ามคำนวณเอง
  const scorecard = buildVendorScorecard(
    repairTickets.map((t) => ({
      vendorKey: `v${id}`, vendorLabel: vendor.name, assetId: t.assetId, status: t.status,
      cost: t.cost != null ? Number(t.cost) : null, sentDate: t.sentDate, returnedDate: t.returnedDate,
    })),
    allAssetTickets,
    30,
  )[0] ?? null;

  const claims = repairTickets.filter((t) => t.type === "claim");
  const nowMs = currentTimeMs();

  // ค่าเฉลี่ยเวลาซ่อมของ "ทุกร้าน" — ใช้บอกว่าร้านนี้เร็ว/ช้ากว่าค่ากลางเท่าไร คำนวณที่ DB แล้ว (ดู
  // avgTurnaroundRows ใน Promise.all ด้านบน) ไม่ใช่เฉลี่ยของค่าเฉลี่ยรายร้าน
  // AVG(...) ใน Postgres คืน type numeric — Prisma map เป็น Decimal object ไม่ใช่ number ธรรมดา
  // (ต้องแปลงตรงๆ ไม่งั้นส่งลง Client Component ไม่ได้ "Only plain objects..." ตอน render จริง)
  const avgTurnaroundRaw = avgTurnaroundRows[0]?.avgDays;
  const avgTurnaroundAllVendors = avgTurnaroundRaw != null ? Number(avgTurnaroundRaw) : null;

  // เวลารอผู้ให้บริการ = **ผู้ใช้กลับมาทำงานได้ → ระบบจริงกลับมาปกติ** (ไม่ใช่ "เริ่มลงมือ → กู้คืน"
  // แบบเดิม ซึ่งรวมช่วงที่ทีมเรากำลังวางทางเลี่ยงอยู่เข้าไปด้วย ทำให้ตัวเลขที่จะเอาไปต่อรองสูงเกินจริง
  // และผู้ให้บริการโต้กลับได้ทันที) — คนละช่วงกับ KPI M3 ที่วัดแค่ "รู้เหตุ → เริ่มลงมือ" ที่ IT คุมได้
  // สูตรมาจาก src/lib/incident-report.ts ที่เดียว ใช้ร่วมกับ /reports/incidents (ดู docs/adr/0019)
  const waitMinutesList = vendorIncidents.map(vendorWaitMinutes).filter((v): v is number => v != null);
  const incidentWaitStats = {
    count: vendorIncidents.length,
    avgMinutes: waitMinutesList.length ? waitMinutesList.reduce((a, b) => a + b, 0) / waitMinutesList.length : null,
    totalMinutes: waitMinutesList.reduce((a, b) => a + b, 0),
  };

  return (
    <PageShell title={vendor.name} subtitle={`V-${vendor.id} · ${vendor.serviceType ?? `${vendor.contracts.length} สัญญา`}`}>
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
      <VendorDetailView
        vendor={{
          id: vendor.id, name: vendor.name, logoUrl: logoSigned, website: vendor.website, remark: vendor.remark,
          rating: vendor.rating, taxId: vendor.taxId, address: vendor.address, serviceType: vendor.serviceType,
          status: vendor.status,
        }}
        contacts={vendor.contacts.map((c) => ({
          id: c.id, name: c.name, role: c.role, phone: c.phone, email: c.email, line: c.line, isPrimary: c.isPrimary,
        }))}
        contracts={contracts}
        vendorAssets={vendorAssets.map((a) => ({ id: a.id, assetId: a.assetId, label: a.label, status: a.status, warrantyEnd: a.warrantyEnd?.toISOString() ?? null }))}
        purchasedAssets={purchasedAssets.map((a) => ({
          id: a.id, assetId: a.assetId, label: a.deviceName ?? a.brand ?? "", status: a.status,
          categoryName: a.category.nameTh,
          purchasePrice: a.purchasePrice != null ? Number(a.purchasePrice) : null,
          dateAdded: a.dateAdded?.toISOString() ?? null,
          warrantyEnd: a.warrantyEnd?.toISOString() ?? null,
        }))}
        purchaseSummary={{
          assetCount: purchaseAgg._count,
          assetTotal: purchaseAgg._sum.purchasePrice != null ? Number(purchaseAgg._sum.purchasePrice) : 0,
          stockReceiptCount: stockAgg._count,
          stockTotal: stockReceipts.reduce((s, t) => s + (t.unitPrice != null ? Number(t.unitPrice) * t.quantity : 0), 0),
          spendByYear: spendByYear.map((y) => ({
            fiscalYearBE: y.fiscalYearBE,
            count: y._count,
            // net = ฐาน + VAT − หัก ณ ที่จ่าย (ตามคอมเมนต์ในสคีมาของ Expense)
            net: Number(y._sum.baseAmount ?? 0) + Number(y._sum.vatAmount ?? 0) - Number(y._sum.whtAmount ?? 0),
          })),
        }}
        procurements={procurements.map((p) => ({
          id: p.id, requestNo: p.requestNo, poNumber: p.poNumber, status: p.status,
          orderedAt: (p.orderedAt ?? p.createdAt).toISOString(),
        }))}
        scorecard={scorecard}
        claims={claims.map((t) => ({
          id: t.id, ticketNo: t.ticketNo, assetCode: t.asset.assetId, assetLabel: t.asset.deviceName,
          claimRef: t.claimRef, claimOutcome: t.claimOutcome, replacementSerial: t.replacementSerial,
          createdAt: t.createdAt.toISOString(),
        }))}
        allAssets={allAssets.map((a) => ({ id: a.id, assetId: a.assetId, label: a.deviceName ?? a.brand ?? "" }))}
        vendorOptions={[{ id: vendor.id, name: vendor.name }]}
        allVendorNames={allVendorNames}
        sites={sites}
        // ส่งเวลาจากฝั่ง server — ห้ามเรียก Date.now() ตอน render ฝั่ง client (hydration mismatch)
        nowMs={nowMs}
        avgTurnaroundAllVendors={avgTurnaroundAllVendors}
        incidentWaitStats={incidentWaitStats}
        auditLog={auditLog}
      />
        </div>
      </div>
    </PageShell>
  );
}
