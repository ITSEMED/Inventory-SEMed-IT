import { notFound } from "next/navigation";
import Link from "next/link";
import { Boxes, Wallet, TriangleAlert, Store, MapPin, ChevronRight, PackageCheck, QrCode, Palette, type LucideIcon } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { Card } from "@/components/ui/card";
import { BackLink } from "@/components/ui/back-link";
import { QrButton } from "@/components/kb/qr-button";
import { StockRowActions } from "@/components/stock/stock-row-actions";
import { EditStockItem } from "@/components/stock/edit-stock-item";
import { StockItemImage } from "@/components/stock/stock-item-image";
import { StockLedger, type LedgerTxn } from "@/components/stock/stock-ledger";
import { formatCurrency, formatDate } from "@/lib/utils";
import { getSignedUrl } from "@/lib/media";
import { getStockBrands, getStockUnits, getStockLocations, getStockVariantLabels, getVendors } from "@/lib/lookups";

const UNIT_PRESETS = ["ชิ้น", "กล่อง", "ม้วน", "แพ็ค", "ชุด", "ขวด", "หัว", "เมตร", "คู่"];

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/+$/, "");

function Stat({ label, value, sub, icon: Icon, accent }: {
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  icon: LucideIcon;
  accent?: string;
}) {
  return (
    <Card className="flex flex-col gap-1.5 p-4">
      <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
        <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> {label}
      </span>
      <span className={`font-manrope text-2xl font-bold tabular-nums ${accent ?? "text-foreground"}`}>{value}</span>
      {sub}
    </Card>
  );
}

export default async function StockItemPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const itemId = Number(id);
  if (Number.isNaN(itemId)) notFound();

  const [item, departments, categories, employees, sites, stockBrands, stockUnits, stockLocations, stockVariantLabels, vendorList] = await Promise.all([
    prisma.stockItem.findUnique({
      where: { id: itemId },
      include: {
        category: { select: { nameTh: true } },
        transactions: {
          include: {
            employee: { select: { fullName: true } },
            department: { select: { name: true } },
            approver: { select: { fullName: true } },
            createdAsset: { select: { assetId: true } },
            vendor: { select: { name: true } },
            repairTicket: { select: { ticketNo: true } },
          },
          orderBy: [{ txnDate: "desc" }, { id: "desc" }],
          take: 200,
        },
      },
    }),
    prisma.department.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.assetCategory.findMany({ select: { id: true, code: true, nameTh: true }, orderBy: { code: "asc" } }),
    prisma.employee.findMany({ where: { isActive: true }, select: { id: true, fullName: true, department: { select: { name: true } } }, orderBy: { fullName: "asc" } }),
    prisma.site.findMany({ select: { id: true, code: true, name: true }, orderBy: { code: "asc" } }),
    getStockBrands(),
    getStockUnits(),
    getStockLocations(),
    getStockVariantLabels(),
    // ช่อง "ร้านที่ซื้อ" ในหน้าต่างรับเข้า/เบิกเป็นอุปกรณ์ — เดิมไม่ได้ส่งลงไป dropdown ว่าง
    getVendors(),
  ]);
  const unitOptions = Array.from(new Set([...UNIT_PRESETS, ...stockUnits])).sort();

  if (!item) notFound();

  // ตัวเลือกอื่น (สี/ขนาด) ของสินค้าเดียวกัน — name+brand+model ตรงกันแบบไม่สนตัวพิมพ์ (เดียวกับตัวกันสร้างซ้ำ
  // ใน createStockItem) ไม่ใช่ "ทรัพย์สินที่ดูแล" คนละความหมาย — นี่คือของชิ้นเดียวกันแค่คนละสี
  const SIBLING_VARIANTS_CAP = 12;
  const siblingVariants = await prisma.stockItem.findMany({
    where: {
      id: { not: item.id },
      isActive: true,
      name: { equals: item.name, mode: "insensitive" },
      brand: item.brand ? { equals: item.brand, mode: "insensitive" } : null,
      model: item.model ? { equals: item.model, mode: "insensitive" } : null,
    },
    select: { id: true, variantLabel: true, sku: true, onHand: true, unit: true },
    orderBy: { variantLabel: "asc" },
    take: SIBLING_VARIANTS_CAP + 1, // +1 เอาไว้รู้ว่ามีเกินที่โชว์ไหม (ไม่ได้เอาไปแสดงจริง)
  });
  const siblingVariantsTruncated = siblingVariants.length > SIBLING_VARIANTS_CAP;
  const siblingVariantsShown = siblingVariants.slice(0, SIBLING_VARIANTS_CAP);
  const imageUrl = item.imageUrl ? await getSignedUrl(item.imageUrl) : null;
  const low = item.reorderLevel > 0 && item.onHand <= item.reorderLevel;
  // alertDate/daysBefore/sentAt (AlertNotification) — เดิมเขียนไว้ตอนของเริ่มต่ำกว่าจุดสั่งซื้อแต่
  // ไม่มีจุดไหนอ่านกลับเลย (syncLowStockAlert ใน actions/stock.ts) โชว์ "ต่ำกว่าจุดสั่งซื้อตั้งแต่เมื่อไหร่"
  // + ครั้งล่าสุดที่ระบบยิงเข้า digest Discord ให้เห็นที่นี่แทน
  const lowStockAlert = low
    ? await prisma.alertNotification.findFirst({
        where: { stockItemId: item.id, alertType: "low_stock", isSent: false },
        select: { alertDate: true, sentAt: true },
      })
    : null;
  const stockTone = item.onHand <= 0
    ? { label: "หมดสต็อก", cls: "border-destructive/30 bg-destructive/10 text-destructive", accent: "text-destructive" }
    : low
    ? { label: "ใกล้หมด", cls: "border-warm/30 bg-warm/10 text-warm", accent: "text-warm" }
    : { label: "พร้อมจ่าย", cls: "border-primary/30 bg-primary/10 text-primary", accent: "text-foreground" };

  // เทียบราคาต่อร้าน — จากประวัติรับเข้าที่มีทั้งร้านและราคา (ผูกกับครั้งที่ซื้อ ไม่ใช่ราคาคงที่ของสินค้า)
  const priceByVendor = new Map<string, { count: number; total: number; last: number; lastDate: Date }>();
  for (const t of item.transactions) {
    if (t.txnType !== "receive" || !t.vendor || t.unitPrice == null) continue;
    const price = Number(t.unitPrice);
    const existing = priceByVendor.get(t.vendor.name);
    if (existing) {
      existing.count += 1;
      existing.total += price;
      if (t.txnDate > existing.lastDate) { existing.last = price; existing.lastDate = t.txnDate; }
    } else {
      priceByVendor.set(t.vendor.name, { count: 1, total: price, last: price, lastDate: t.txnDate });
    }
  }
  const vendorComparison = Array.from(priceByVendor.entries())
    .map(([name, v]) => ({ name, count: v.count, avg: v.total / v.count, last: v.last }))
    .sort((a, b) => a.avg - b.avg);
  // ผู้ขายหลัก = ร้านที่รับเข้าบ่อยที่สุด (นับครั้ง ไม่ใช่ถูกสุด)
  const mainVendor = Array.from(priceByVendor.entries())
    .map(([name, v]) => ({ name, count: v.count }))
    .sort((a, b) => b.count - a.count)[0] ?? null;
  const inventoryValue = item.unitPrice != null ? item.onHand * Number(item.unitPrice) : null;

  // เบิกใช้ในองค์กรแล้วกลายเป็น Asset จริง — ข้อมูลอยู่ใน transactions ที่ query มาแล้ว ไม่ต้องยิงเพิ่ม
  const convertedAssets = item.transactions
    .filter((t) => t.issueType === "internal" && t.createdAsset != null)
    .map((t) => ({ id: t.id, assetId: t.createdAsset!.assetId, employeeName: t.employee?.fullName ?? null, txnDate: t.txnDate }));

  const ledger: LedgerTxn[] = item.transactions.map((t) => ({
    id: t.id,
    txnType: t.txnType,
    quantity: t.quantity,
    balanceAfter: t.balanceAfter,
    createdAt: t.createdAt,
    employeeName: t.employee?.fullName ?? null,
    departmentName: t.department?.name ?? null,
    vendorName: t.vendor?.name ?? null,
    unitPrice: t.unitPrice != null ? Number(t.unitPrice) : null,
    issueType: t.issueType,
    recipientOrg: t.recipientOrg,
    dataCategory: t.dataCategory,
    approverName: t.approver?.fullName ?? null,
    createdAssetId: t.createdAsset?.assetId ?? null,
    repairTicketNo: t.repairTicket?.ticketNo ?? null,
    warrantyEnd: t.warrantyEnd,
    partWarrantyEnd: t.partWarrantyEnd,
    documentNo: t.documentNo,
    note: t.note,
    performedByEmail: t.performedByEmail,
  }));

  const editButton = (
    <EditStockItem
      label="แก้ไขอุปกรณ์"
      item={{
        id: item.id, name: item.name, brand: item.brand, model: item.model, variantLabel: item.variantLabel,
        sku: item.sku, barcode: item.barcode, categoryId: item.categoryId,
        unit: item.unit, reorderLevel: item.reorderLevel, location: item.location,
        unitPrice: item.unitPrice != null ? Number(item.unitPrice) : null,
        canConvertToAsset: item.canConvertToAsset,
      }}
      categories={categories}
      brands={stockBrands}
      units={unitOptions}
      locations={stockLocations}
      variantLabels={stockVariantLabels}
    />
  );
  const rowActionsBase = {
    stockItemId: item.id,
    unit: item.unit,
    onHand: item.onHand,
    departments,
    canConvertToAsset: item.canConvertToAsset,
    employees: employees.map((e) => ({ id: e.id, fullName: e.fullName, department: e.department?.name ?? null })),
    sites,
    itemName: item.name,
    warrantyEnd: item.warrantyEnd ? item.warrantyEnd.toISOString().slice(0, 10) : null,
    vendorNames: vendorList.map((v) => v.name),
  };
  // แถบล่างมือถือ = แถวปุ่มเล็ก (compact, ของเดิม) · การ์ด "การจัดการด่วน" บนเดสก์ท็อป = ปุ่มใหญ่ 2x2 ตามดีไซน์
  const rowActionsCompact = <StockRowActions {...rowActionsBase} variant="compact" />;
  const rowActionsGrid = <StockRowActions {...rowActionsBase} variant="grid" />;

  // รายละเอียดอุปกรณ์ — ใช้ฟิลด์จริงที่มีอยู่แล้วเท่านั้น (ของเดิมในดีไซน์ต้นแบบเป็น spec เฉพาะอุปกรณ์เครือข่ายตัวอย่าง
  // ที่ schema ไม่มีข้อมูลรองรับจริง จึงสลับมาใช้ยี่ห้อ/รุ่น/หมวดหมู่/หน่วยนับ/ที่จัดเก็บ/จุดสั่งซื้อแทน)
  const specChips: { label: string; value: string }[] = [
    { label: "ยี่ห้อ", value: item.brand ?? "-" },
    { label: "รุ่น", value: item.model ?? "-" },
    { label: "สี/ตัวเลือก", value: item.variantLabel ?? "-" },
    { label: "หมวดหมู่", value: item.category?.nameTh ?? "-" },
    { label: "หน่วยนับ", value: item.unit },
    { label: "ที่จัดเก็บ", value: item.location ?? "-" },
    { label: "จุดสั่งซื้อ", value: item.reorderLevel > 0 ? `${item.reorderLevel} ${item.unit}` : "ไม่ได้ตั้งไว้" },
    { label: "บาร์โค้ด", value: item.barcode ?? "-" },
  ];
  // โชว์เฉพาะเมื่อมีค่าจริง — ไม่ใช่ของทุกชิ้นที่มีประกัน ต่างจาก chip อื่นด้านบนที่โชว์ "-" เสมอ
  if (item.warrantyEnd) specChips.push({ label: "วันหมดประกัน (ล่าสุด)", value: formatDate(item.warrantyEnd) });

  // แยกออกมาเป็นตัวแปรเพื่อใช้ซ้ำ 2 จุด (มือถือในคอลัมน์เดียว + เดสก์ท็อปใน rail) — เดิมอยู่แค่ใน
  // <aside className="hidden lg:block"> ทำให้ฟีเจอร์เด่นของรอบนี้ (ดูสีอื่นที่มีในสต็อก) มองไม่เห็น
  // บนมือถือเลย ทั้งที่งานตรวจนับสต็อกภาคสนามบนมือถือคือ use case หลักของระบบนี้
  const siblingVariantsCard = siblingVariants.length > 0 ? (
    <Card className="space-y-2 p-4">
      <h2 className="flex items-center gap-1.5 font-manrope text-sm font-semibold">
        <Palette className="h-4 w-4 text-muted-foreground" aria-hidden="true" /> สี/ตัวเลือกอื่นของสินค้านี้
      </h2>
      <div className="max-h-64 space-y-1.5 overflow-y-auto">
        {siblingVariantsShown.map((v) => (
          <Link key={v.id} href={`/stock/${v.id}`}
            className="flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-xs transition-colors hover:border-primary/40 hover:bg-foreground/[0.02]">
            <span className="min-w-0">
              <span className="block truncate font-medium text-foreground">{v.variantLabel || "ไม่ระบุตัวเลือก"}</span>
              <span className="block truncate text-2xs text-muted-foreground">{v.sku ?? "-"}</span>
            </span>
            <span className={`shrink-0 tabular-nums ${v.onHand <= 0 ? "text-destructive" : "text-muted-foreground"}`}>
              {v.onHand} {v.unit}
            </span>
          </Link>
        ))}
      </div>
      {siblingVariantsTruncated && (
        <p className="text-2xs text-muted-foreground">มีมากกว่านี้ — แสดง {SIBLING_VARIANTS_CAP} รายการแรก</p>
      )}
    </Card>
  ) : null;

  return (
    <PageShell title={item.name} subtitle={item.sku ?? item.category?.nameTh ?? undefined}
      // pb เผื่อแถบปุ่มลอยล่างจอบนมือถือ ไม่ให้ทับเนื้อหาท้ายหน้า
      className="space-y-5 p-4 pb-28 md:p-6 lg:pb-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <BackLink href="/stock" label="กลับคลัง" />
          <nav aria-label="breadcrumb" className="hidden min-w-0 items-center gap-1 text-xs text-muted-foreground sm:flex">
            <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {item.category?.nameTh && <><span className="truncate">{item.category.nameTh}</span><ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /></>}
            <span className="truncate text-foreground">{item.name}</span>
          </nav>
        </div>
        <div className="hidden items-center gap-2 lg:flex">{editButton}</div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        {/* ── คอลัมน์ซ้าย ─────────────────────────────────────── */}
        <div className="min-w-0 space-y-4">
          {/* Identity hero */}
          <Card className="flex flex-col gap-4 p-4 sm:flex-row sm:items-start">
            <StockItemImage id={item.id} name={item.name} imageUrl={imageUrl} />
            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                {item.category?.nameTh && (
                  <span className="rounded-full border border-border bg-foreground/[0.04] px-2 py-0.5 text-2xs font-medium text-muted-foreground">{item.category.nameTh}</span>
                )}
                <span className={`rounded-full border px-2 py-0.5 text-2xs font-semibold ${stockTone.cls}`}>{stockTone.label}</span>
                {item.canConvertToAsset && (
                  <span className="rounded-full border border-primary/25 bg-primary/[0.08] px-2 py-0.5 text-2xs font-medium text-primary">แปลงเป็นทรัพย์สินได้</span>
                )}
                {item.variantLabel && (
                  <span className="rounded-full border border-border bg-foreground/[0.04] px-2 py-0.5 text-2xs font-medium text-muted-foreground">{item.variantLabel}</span>
                )}
              </div>
              <h1 className="font-manrope text-xl font-bold tracking-tight text-foreground">{item.name}</h1>
              {/* ยี่ห้อ/รุ่น — เดิมเป็นข้อความสีเทาก้อนเดียวจนแยกไม่ออกว่าไหนป้าย ไหนค่า แก้เป็นคู่ label+value
                  แบบเดียวกับดีไซน์ต้นแบบ (label สีเทา ค่าสีเข้ม น้ำหนักกลาง คั่นด้วยจุด) */}
              {(item.brand || item.model) ? (
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm">
                  {item.brand && <span className="text-foreground"><span className="text-muted-foreground">ยี่ห้อ</span> <span className="font-medium">{item.brand}</span></span>}
                  {item.brand && item.model && <span className="h-1 w-1 rounded-full bg-border" aria-hidden="true" />}
                  {item.model && <span className="text-foreground"><span className="text-muted-foreground">รุ่น</span> <span className="font-medium">{item.model}</span></span>}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">ไม่ระบุยี่ห้อ/รุ่น</p>
              )}
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                <span>SKU <span className="font-mono text-foreground">{item.sku ?? "-"}</span></span>
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-3.5 w-3.5" aria-hidden="true" /> {item.location ?? "ยังไม่ระบุที่จัดเก็บ"}
                </span>
              </div>
              <div className="pt-1 lg:hidden">{editButton}</div>
            </div>
          </Card>

          {/* รายละเอียดอุปกรณ์ — การ์ด spec chip ตามดีไซน์ต้นแบบ ใช้ฟิลด์จริงที่มีอยู่ในระบบ */}
          <Card className="p-4">
            <h2 className="mb-3 font-manrope text-sm font-semibold text-foreground">รายละเอียดอุปกรณ์</h2>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {specChips.map((c) => (
                <div key={c.label} className="rounded-xl border border-border bg-foreground/[0.02] px-3 py-2">
                  <p className="text-2xs text-muted-foreground">{c.label}</p>
                  <p className="truncate text-sm font-medium text-foreground">{c.value}</p>
                </div>
              ))}
            </div>
          </Card>

          {/* สี/ตัวเลือกอื่น — โชว์เฉพาะบนมือถือ (เดสก์ท็อปมีเวอร์ชันเดียวกันใน rail ด้านขวาแล้ว) */}
          {siblingVariantsCard && <div className="lg:hidden">{siblingVariantsCard}</div>}

          {/* การ์ด "คงเหลือตอนนี้" — แทนคอลัมน์ขวาบนจอมือถือ */}
          <Card className={`flex items-center justify-between gap-3 p-4 lg:hidden ${item.onHand <= 0 ? "border-destructive/25" : low ? "border-warm/25" : ""}`}>
            <div>
              <p className="text-xs text-muted-foreground">คงเหลือตอนนี้</p>
              <p className={`font-manrope text-4xl font-bold tabular-nums ${stockTone.accent}`}>{item.onHand}</p>
              <p className="text-xs text-muted-foreground">{item.unit}{item.reorderLevel > 0 ? ` · จุดสั่งซื้อ ${item.reorderLevel}` : ""}</p>
            </div>
            <span className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${stockTone.cls}`}>{stockTone.label}</span>
          </Card>

          {/* KPI 4 ใบ */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat
              label="คงเหลือปัจจุบัน" icon={Boxes}
              value={`${item.onHand} ${item.unit}`}
              accent={stockTone.accent}
              sub={low && (
                <span className="inline-flex flex-col gap-0.5">
                  <span className="inline-flex w-fit items-center gap-1 rounded-full bg-warm/15 px-2 py-0.5 text-2xs font-medium text-warm">
                    <TriangleAlert className="h-3 w-3" aria-hidden="true" /> ต่ำกว่าจุดสั่งซื้อ
                    {lowStockAlert && ` ตั้งแต่ ${formatDate(lowStockAlert.alertDate)}`}
                  </span>
                  {lowStockAlert?.sentAt && (
                    <span className="text-2xs text-muted-foreground">แจ้งเตือนล่าสุดเมื่อ {formatDate(lowStockAlert.sentAt)}</span>
                  )}
                </span>
              )}
            />
            <Stat label="มูลค่าคงคลัง" icon={Wallet} value={inventoryValue != null ? formatCurrency(inventoryValue) : "-"}
              sub={item.unitPrice != null && <span className="text-2xs text-muted-foreground">ราคา {formatCurrency(Number(item.unitPrice))}/หน่วย</span>} />
            <Stat label="จุดสั่งซื้อ" icon={TriangleAlert} value={item.reorderLevel || "-"} />
            <Stat label="แปลงเป็น Asset แล้ว" icon={PackageCheck} value={convertedAssets.length}
              sub={<span className="text-2xs text-muted-foreground">{convertedAssets.length > 0 ? "จากการเบิกใช้ในองค์กร" : "ยังไม่มี"}</span>} />
          </div>

          <StockLedger transactions={ledger} />
        </div>

        {/* ── คอลัมน์ขวา (rail) ───────────────────────────────── */}
        <aside className="hidden lg:block">
          <div className="sticky top-6 space-y-4">
            <Card className="space-y-3 p-4">
              <h2 className="font-manrope text-sm font-semibold">การจัดการด่วน</h2>
              {rowActionsGrid}
              {editButton}
            </Card>

            {siblingVariantsCard}

            <Card className="space-y-3 p-4">
              <h2 className="flex items-center gap-1.5 font-manrope text-sm font-semibold">
                <QrCode className="h-4 w-4 text-primary" aria-hidden="true" /> QR ป้ายชั้นวาง
              </h2>
              <p className="text-xs text-muted-foreground">
                พิมพ์ไปแปะหน้าตู้/ชั้นวาง สแกนด้วยมือถือแล้วเช็คคงเหลือหรือเบิกได้ทันที (ต้องล็อกอินก่อนเหมือนทุกหน้าในระบบ)
              </p>
              {SITE_URL
                ? <QrButton url={`${SITE_URL}/stock/${item.id}`} title={item.name} />
                : <p className="text-2xs text-warm">ยังไม่ได้ตั้งค่า NEXT_PUBLIC_SITE_URL — QR จะไม่มีโดเมนให้สแกน</p>}
            </Card>

            {vendorComparison.length > 0 && (
              <Card className="space-y-2 p-4">
                <h2 className="flex items-center gap-1.5 font-manrope text-sm font-semibold">
                  <Store className="h-4 w-4 text-muted-foreground" aria-hidden="true" /> เทียบราคาต่อร้าน
                </h2>
                {mainVendor && <p className="text-2xs text-muted-foreground">ผู้ขายหลัก: {mainVendor.name} · ซื้อแล้ว {mainVendor.count} ครั้ง</p>}
                <div className="space-y-1.5">
                  {vendorComparison.map((v, i) => (
                    <div key={v.name} className={`rounded-xl border px-3 py-2 ${i === 0 && vendorComparison.length > 1 ? "border-primary/25 bg-primary/[0.05]" : "border-border"}`}>
                      <div className="flex items-center justify-between gap-2">
                        <span className="min-w-0 truncate text-xs font-medium text-foreground">{v.name}</span>
                        {i === 0 && vendorComparison.length > 1 && (
                          <span className="shrink-0 rounded-full bg-primary/15 px-1.5 py-0.5 text-2xs font-medium text-primary">ถูกสุด</span>
                        )}
                      </div>
                      <div className="mt-0.5 flex items-center justify-between gap-2 text-2xs text-muted-foreground">
                        <span>เฉลี่ย <span className="tabular-nums text-foreground">{formatCurrency(v.avg)}</span></span>
                        <span>ล่าสุด <span className="tabular-nums">{formatCurrency(v.last)}</span></span>
                        <span className="tabular-nums">{v.count} ครั้ง</span>
                      </div>
                    </div>
                  ))}
                </div>
              </Card>
            )}

            {convertedAssets.length > 0 && (
              <Card className="space-y-2 p-4">
                <h2 className="flex items-center gap-1.5 font-manrope text-sm font-semibold">
                  <PackageCheck className="h-4 w-4 text-muted-foreground" aria-hidden="true" /> แปลงเป็น Asset แล้ว
                </h2>
                <div className="space-y-1">
                  {convertedAssets.map((a) => (
                    <Link key={a.id} href={`/assets/item/${a.assetId}`}
                      className="flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-1.5 transition-colors hover:border-primary/40 hover:bg-foreground/[0.02]">
                      <span className="min-w-0">
                        <span className="block font-mono text-xs text-primary">{a.assetId}</span>
                        {a.employeeName && <span className="block truncate text-2xs text-muted-foreground">{a.employeeName}</span>}
                      </span>
                      <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                    </Link>
                  ))}
                </div>
              </Card>
            )}
          </div>
        </aside>
      </div>

      {/* แถบปุ่มลอยล่างจอ (มือถือ) — ยืนหน้าตู้แล้วเอื้อมกดได้ทันที ใช้ dialog ชุดเดียวกับบนเดสก์ท็อป
          bottom-16 ใต้ md: เผื่อที่ให้แถบเมนูลัดของแอป (sidebar.tsx เมนูลัด, h-16, ซ่อนที่ md:hidden)
          ไม่งั้นทั้งสองแถบซ้อนทับกันพอดี (fixed bottom-0 เท่ากันทั้งคู่) เหลือแค่แถบเดียวที่เห็น */}
      <div className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-30 border-t border-border bg-background/95 px-4 py-3 backdrop-blur-xl md:bottom-0 lg:hidden"
        style={{ paddingBottom: "calc(0.75rem + env(safe-area-inset-bottom))" }}>
        <div className="flex items-center justify-between gap-2">
          <span className="min-w-0 truncate text-xs text-muted-foreground">
            คงเหลือ <span className={`font-semibold tabular-nums ${stockTone.accent}`}>{item.onHand}</span> {item.unit}
          </span>
          {rowActionsCompact}
        </div>
      </div>
    </PageShell>
  );
}
