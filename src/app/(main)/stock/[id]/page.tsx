import { notFound } from "next/navigation";
import Link from "@/components/ui/link";
import { ArrowLeft } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { QrButton } from "@/components/kb/qr-button";
import { StockRowActions } from "@/components/stock/stock-row-actions";
import { StockItemImage } from "@/components/stock/stock-item-image";
import { StockBullet } from "@/components/stock/stock-nx-view";
import { StockLedgerNx, type StockLedgerRow } from "@/components/stock/stock-ledger-nx";
import { stockLevel, stockTarget, STOCK_LEVEL_LABEL } from "@/lib/stock/stock-view.pure";
import { suggestedOrderQty } from "@/lib/stock-reorder";
import { formatCurrency, formatDate } from "@/lib/utils";
import { getSignedUrl } from "@/lib/media";
import { getStockBrands, getStockUnits, getStockLocations, getStockVariantLabels, getVendors, getStockNamesAndModels } from "@/lib/lookups";
import "@/styles/nx-theme.css";
import "@/components/stock/nx-stock.css";
import { viewGate } from "@/components/layout/require-view";

const UNIT_PRESETS = ["ชิ้น", "กล่อง", "ม้วน", "แพ็ค", "ชุด", "ขวด", "หัว", "เมตร", "คู่"];

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/+$/, "");

export default async function StockItemPage({ params }: { params: Promise<{ id: string }> }) {
  const denied = await viewGate("stock:view");
  if (denied) return denied;
  const { id } = await params;
  const itemId = Number(id);
  if (Number.isNaN(itemId)) notFound();

  const [item, departments, categories, employees, sites, stockBrands, stockUnits, stockLocations, stockVariantLabels, vendorList, stockNamesModels, groups] = await Promise.all([
    prisma.stockItem.findUnique({
      where: { id: itemId },
      include: {
        category: { select: { nameTh: true } },
        group: { select: { name: true } },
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
    prisma.department.findMany({ where: { deletedAt: null }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.assetCategory.findMany({ select: { id: true, code: true, nameTh: true }, orderBy: { code: "asc" } }),
    prisma.employee.findMany({ where: { isActive: true }, select: { id: true, fullName: true, department: { select: { name: true } } }, orderBy: { fullName: "asc" } }),
    prisma.site.findMany({ select: { id: true, code: true, name: true }, orderBy: { code: "asc" } }),
    getStockBrands(),
    getStockUnits(),
    getStockLocations(),
    getStockVariantLabels(),
    // ช่อง "ร้านที่ซื้อ" ในหน้าต่างรับเข้า/เบิกเป็นอุปกรณ์ — เดิมไม่ได้ส่งลงไป dropdown ว่าง
    getVendors(),
    getStockNamesAndModels(),
    // กลุ่มคลังสต็อก — ต่อท้ายเสมอ (destructuring ของ Promise.all เป็นตามลำดับ)
    prisma.stockGroup.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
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
  const level = stockLevel(item.onHand, item.reorderLevel);
  // ยอดควรสั่งใช้สูตรเดียวกับมุมมอง "ต้องสั่ง" (lib/stock-reorder.ts) — หน้านี้ไม่รู้ยอดที่คำขอรออยู่ จึงคิดจากคลังอย่างเดียว
  const suggested = level === "ok" ? 0 : suggestedOrderQty(item.onHand, item.reorderLevel, 0);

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

  const ledger: StockLedgerRow[] = item.transactions.map((t, idx) => {
    // รายการเรียงใหม่สุดก่อน บรรทัดถัดไปในอาร์เรย์คือรายการก่อนหน้าตามเวลา
    const prev = item.transactions[idx + 1];
    const adjustSign = t.txnType !== "adjust" ? null : !prev ? null : (Math.sign(t.balanceAfter - prev.balanceAfter) as 1 | -1 | 0);
    const detail = t.issueType === "customer"
      ? `ให้ลูกค้า ${t.recipientOrg ?? ""}${t.dataCategory ? ` (${t.dataCategory})` : ""}`.trim()
      : t.createdAsset ? `ขึ้นทะเบียนเป็น ${t.createdAsset.assetId}${t.employee ? ` · ${t.employee.fullName}` : ""}`
      : t.repairTicket ? `เข้าใบซ่อม ${t.repairTicket.ticketNo}`
      : t.txnType === "receive" ? [t.vendor?.name, t.unitPrice != null ? `${formatCurrency(Number(t.unitPrice))} / ${item.unit}` : null].filter(Boolean).join(" · ") || null
      : [t.employee?.fullName, t.department?.name].filter(Boolean).join(" · ") || null;
    const warranty = t.warrantyEnd ?? t.partWarrantyEnd;
    return {
      id: t.id,
      type: t.txnType,
      quantity: t.quantity,
      balanceAfter: t.balanceAfter,
      date: formatDate(t.txnDate),
      adjustSign,
      detail,
      href: t.createdAsset ? `/assets/item/${t.createdAsset.assetId}` : t.repairTicket ? `/repairs/${t.repairTicket.ticketNo}` : null,
      extra: [
        t.documentNo ? `เอกสาร ${t.documentNo}` : null,
        t.approver ? `อนุมัติโดย ${t.approver.fullName}` : null,
        warranty ? `ประกันถึง ${formatDate(warranty)}` : null,
        t.note,
      ].filter(Boolean).join(" · ") || null,
      serialNos: t.serialNos,
    };
  });

  const headActions = (
    <StockRowActions
      variant="nx-head"
      stockItemId={item.id} unit={item.unit} onHand={item.onHand} departments={departments} canConvertToAsset={item.canConvertToAsset}
      employees={employees.map((e) => ({ id: e.id, fullName: e.fullName, department: e.department?.name ?? null }))}
      sites={sites} itemName={item.name} warrantyEnd={item.warrantyEnd ? item.warrantyEnd.toISOString().slice(0, 10) : null}
      vendorNames={vendorList.map((v) => v.name)}
      edit={{
          item: {
            id: item.id, name: item.name, brand: item.brand, model: item.model, variantLabel: item.variantLabel,
            sku: item.sku, barcode: item.barcode, categoryId: item.categoryId, groupId: item.groupId,
            unit: item.unit, reorderLevel: item.reorderLevel, location: item.location,
            unitPrice: item.unitPrice != null ? Number(item.unitPrice) : null,
            canConvertToAsset: item.canConvertToAsset, imageSrc: imageUrl,
          },
          categories, groups, brands: stockBrands, units: unitOptions, locations: stockLocations, variantLabels: stockVariantLabels,
          names: stockNamesModels.names, models: stockNamesModels.models,
      }}
    />
  );

  const facts: { label: string; value: string | null }[] = [
    { label: "ที่เก็บ", value: item.location },
    { label: "จุดสั่งซื้อ", value: item.reorderLevel > 0 ? `${item.reorderLevel.toLocaleString()} ${item.unit}` : null },
    { label: "เป้าเมื่อเติม", value: item.reorderLevel > 0 ? `${stockTarget(item.reorderLevel).toLocaleString()} ${item.unit}` : null },
    { label: "ราคาต่อหน่วย", value: item.unitPrice != null ? formatCurrency(Number(item.unitPrice)) : null },
    { label: "มูลค่าที่เหลือ", value: inventoryValue != null ? formatCurrency(inventoryValue) : null },
    { label: "ร้านที่ซื้อบ่อยที่สุด", value: mainVendor ? `${mainVendor.name} (${mainVendor.count} ครั้ง)` : null },
    { label: "รหัส (SKU)", value: item.sku },
    { label: "บาร์โค้ด", value: item.barcode },
    { label: "หน่วยนับ", value: item.unit },
    { label: "จ่ายออกแล้วขึ้นทะเบียนเป็นอุปกรณ์", value: item.canConvertToAsset ? "ได้" : "ไม่" },
  ];
  // โชว์เฉพาะเมื่อมีค่าจริง — ไม่ใช่ของทุกชิ้นที่มีประกัน
  if (item.warrantyEnd) facts.push({ label: "วันหมดประกัน (ล่าสุด)", value: formatDate(item.warrantyEnd) });

  return (
    <PageShell title={item.name} subtitle={item.sku ?? item.group?.name ?? undefined}>
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <div className="nxsk">
            <div className="nxsk-page nx-enter">
              <header className="nxsk-head">
                {/* รูปของรายการอยู่บนสุดคู่กับชื่อ — เปิดหน้ามาเห็นทันที (ผู้ใช้สั่ง 2569-10-08: หน้าที่มีรูปประจำเครื่องให้รูปอยู่บน) */}
                <div className="nxsk-hero">
                  <Link className="nxsk-back" href="/stock"><ArrowLeft aria-hidden="true" />คลังอุปกรณ์สิ้นเปลือง</Link>
                  <div className="nxsk-legacy nxsk-hero-img"><StockItemImage id={item.id} name={item.name} imageUrl={imageUrl} /></div>
                  <div className="nxsk-hero-txt">
                    <h1>{item.name}</h1>
                    <p>{[item.brand, item.model, item.variantLabel].filter(Boolean).join(" · ") || "ไม่ระบุยี่ห้อ/รุ่น"} · {item.group?.name ?? "ไม่ระบุกลุ่ม"}</p>
                  </div>
                </div>
                {headActions}
              </header>

              <div className="nxsk-item">
                <div className="nxsk-col">
                  <section className={`nx-card nxsk-now ${level}`}>
                    <div className="nxsk-fig">
                      <b>{item.onHand.toLocaleString()}</b>
                      <span>{item.unit} คงเหลือ</span>
                      <em className={`nxsk-st ${level}`}>{STOCK_LEVEL_LABEL[level]}</em>
                    </div>
                    <StockBullet onHand={item.onHand} reorderLevel={item.reorderLevel} unit={item.unit} />
                    {(suggested > 0 || lowStockAlert) && (
                      <p className="nx-note" style={{ margin: 0 }}>
                        {suggested > 0 && <>ควรสั่งเพิ่ม {suggested.toLocaleString()} {item.unit}{item.unitPrice != null ? ` ประมาณ ${formatCurrency(suggested * Number(item.unitPrice))}` : ""} เพื่อให้ถึงเป้า</>}
                        {suggested > 0 && lowStockAlert ? " · " : ""}
                        {lowStockAlert && <>ต่ำกว่าจุดสั่งซื้อตั้งแต่ {formatDate(lowStockAlert.alertDate)}{lowStockAlert.sentAt ? ` แจ้งเตือนล่าสุด ${formatDate(lowStockAlert.sentAt)}` : ""}</>}
                      </p>
                    )}
                  </section>

                  <StockLedgerNx rows={ledger} />
                </div>

                <div className="nxsk-col">
                  <section className="nx-card">
                    <h2 style={{ marginBottom: 14 }}>ข้อมูลของรายการ</h2>
                    <dl className="nxsk-facts" style={{ margin: 0 }}>
                      {facts.map((x) => (
                        <div key={x.label}><dt>{x.label}</dt><dd className={x.value ? undefined : "blank"}>{x.value ?? "ยังไม่ระบุ"}</dd></div>
                      ))}
                    </dl>
                  </section>

                  {siblingVariants.length > 0 && (
                    <section className="nx-card nxsk-side-card">
                      <h2>สีหรือตัวเลือกอื่นของสินค้านี้</h2>
                      {siblingVariantsShown.map((v) => (
                        <Link key={v.id} href={`/stock/${v.id}`} className="nxsk-li">
                          <span><b>{v.variantLabel || "ไม่ระบุตัวเลือก"}</b>{v.sku && <small>{v.sku}</small>}</span>
                          <span className={`nxsk-st ${v.onHand <= 0 ? "out" : "none"}`}>{v.onHand <= 0 ? "หมด" : `${v.onHand.toLocaleString()} ${v.unit}`}</span>
                        </Link>
                      ))}
                      {siblingVariantsTruncated && <p className="nx-note">มีมากกว่านี้ แสดง {SIBLING_VARIANTS_CAP} รายการแรก</p>}
                    </section>
                  )}

                  {vendorComparison.length > 0 && (
                    <section className="nx-card nxsk-side-card">
                      <h2>ราคาที่เคยซื้อแต่ละร้าน</h2>
                      {vendorComparison.map((v, i) => (
                        <div key={v.name} className="nxsk-li">
                          <span><b>{v.name}</b><small>ซื้อ {v.count.toLocaleString()} ครั้ง · ล่าสุด {formatCurrency(v.last)}{i === 0 && vendorComparison.length > 1 ? " · เฉลี่ยถูกสุด" : ""}</small></span>
                          <span>เฉลี่ย {formatCurrency(v.avg)}</span>
                        </div>
                      ))}
                    </section>
                  )}

                  {convertedAssets.length > 0 && (
                    <section className="nx-card nxsk-side-card">
                      <h2>ขึ้นทะเบียนเป็นอุปกรณ์แล้ว {convertedAssets.length.toLocaleString()} ชิ้น</h2>
                      {convertedAssets.map((a) => (
                        <Link key={a.id} href={`/assets/item/${a.assetId}`} className="nxsk-li">
                          <span><b translate="no">{a.assetId}</b>{a.employeeName && <small>{a.employeeName}</small>}</span>
                          <span className="nxsk-cnt">{formatDate(a.txnDate)}</span>
                        </Link>
                      ))}
                    </section>
                  )}

                  <section className="nx-card nxsk-side-card">
                    <h2>QR ติดชั้นวาง</h2>
                    <p className="nx-note" style={{ marginTop: 0 }}>พิมพ์ไปแปะหน้าตู้หรือชั้น สแกนด้วยมือถือแล้วเปิดหน้านี้เพื่อดูคงเหลือหรือจ่ายออก (ต้องล็อกอิน)</p>
                    {SITE_URL
                      ? <div className="nxsk-legacy"><QrButton url={`${SITE_URL}/stock/${item.id}`} title={item.name} /></div>
                      : <p className="nx-note" style={{ marginTop: 0 }}>ยังไม่ได้ตั้งค่า NEXT_PUBLIC_SITE_URL จึงยังสร้าง QR ไม่ได้</p>}
                  </section>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </PageShell>
  );
}
