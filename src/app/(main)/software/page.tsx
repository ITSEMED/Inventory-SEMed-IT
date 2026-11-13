export const dynamic = "force-dynamic";

import { daysUntil, formatDate, todayISOInThailand } from "@/lib/utils";
import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { SoftwareSubnav } from "@/components/layout/module-subnavs";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { getSignedUrls } from "@/lib/media";
import { loadSeatConsumers } from "@/lib/software/seat-usage";
import { SEAT_SOURCE_LABEL } from "@/lib/software/seat-source";
import { BILLING_CYCLE_TH } from "@/lib/software/annual-cost";
import { addonTag, planCost, toAddonRow } from "@/lib/software/addons.pure";
import { groupLicensePlans, isExpiring, joinSeatBases } from "@/lib/software/license-view.pure";
import { SoftwareNxView, type LicenseCard } from "@/components/software/software-nx-view";
import { viewGate } from "@/components/layout/require-view";
import { getPolicy } from "@/lib/policy/policy-server";

/** คอลัมน์ @db.Date เก็บเป็นเที่ยงคืน UTC ของวันนั้น — ตัดเอาส่วนวันที่ตรง ๆ ได้ (ไม่ใช่การหา "วันนี้") */
const dateISO = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

export default async function SoftwarePage() {
  const policy = await getPolicy();
  const denied = await viewGate("software:view");
  if (denied) return denied;
  const [licenses, departments, computers, consumersFor] = await Promise.all([
    prisma.softwareLicense.findMany({
      where: { deletedAt: null },
      include: {
        department: true,
        keys: { include: { asset: { select: { assetId: true, deviceName: true } } }, orderBy: { id: "asc" } },
        addons: { orderBy: { id: "asc" } },
      },
      orderBy: { softwareName: "asc" },
    }),
    prisma.department.findMany({ where: { deletedAt: null }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    // เครื่องคอมพิวเตอร์ (หมวด 01) สำหรับผูกคีย์
    prisma.asset.findMany({
      where: { category: { code: "01" } },
      select: { id: true, assetId: true, deviceName: true },
      orderBy: { assetId: "asc" },
    }),
    // สูตรนับ seat อยู่ที่ lib/software/seat-usage.ts แหล่งเดียว — หน้ารายละเอียดใช้ตัวเดียวกัน
    loadSeatConsumers(),
  ]);

  // sign logo URLs in batch
  const logoPaths = licenses.map((l) => l.logoUrl).filter((v): v is string => !!v);
  const signed = await getSignedUrls(logoPaths);
  const todayISO = todayISOInThailand();

  /**
   * ลิขสิทธิ์ที่ซื้อหลายแผนในซับสคริปชันเดียว (M365 Basic + Standard) เป็นใบสิทธิ์ใบเดียว แผนย่อยเป็นแถวในใบ
   * (ผู้ใช้มองว่าเป็น "ซอฟต์แวร์เดียวกัน" — 2569-09-01) อายุสิทธิ์ ผู้ขาย และสถานะยกเลิกยึดตามใบแม่
   * รายละเอียดแยกตามแผน (ใครใช้ ราคาต่อแผน) ดูได้ที่หน้า /software/[id] ของใบแม่
   */
  const cards: LicenseCard[] = groupLicensePlans(licenses).map(({ parent, children }) => {
    const members = [parent, ...children];
    const multi = children.length > 0;
    const plans = members.map((m) => {
      const consumers = consumersFor(m.id, m.seatSource);
      // ที่นั่ง/ราคารวมแพ็กเสริม — สูตรแหล่งเดียวที่ lib/software/addons.pure.ts (หน้ารายละเอียดใช้ตัวเดียวกัน)
      const cost = planCost({
        pricePerSeat: m.pricePerSeat != null ? Number(m.pricePerSeat) : null, totalSeats: m.totalSeats,
        purchasePrice: m.purchasePrice != null ? Number(m.purchasePrice) : null, billingCycle: m.billingCycle,
        includesVat: m.priceIncludesVat, endISO: dateISO(m.expiryDate), addons: m.addons.map(toAddonRow),
      }, todayISO);
      return {
        id: m.id,
        name: multi ? m.version?.trim() || (m.id === parent.id ? "แผนหลัก" : `แผน #${m.id}`) : "ที่นั่ง",
        used: consumers.length,
        total: cost.total,
        baseTotal: cost.baseTotal,
        perSeatYear: cost.perSeatYear,
        yearly: cost.yearly,
        oneTime: cost.oneTime,
        addons: cost.active,
        source: m.seatSource,
        consumers,
      };
    });
    const yearlyParts = plans.map((p) => p.yearly).filter((v): v is number => v != null);
    const oneTimeParts = plans.map((p) => p.oneTime).filter((v): v is number => v != null);
    const basis = joinSeatBases(plans.map((p) => (p.source ? SEAT_SOURCE_LABEL[p.source] ?? "" : "")).map((s) => s.replace(/^นับจาก/, "")));
    const keys = members.flatMap((m) => m.keys);
    const name = parent.softwareName ?? `#${parent.id}`;

    return {
      id: parent.id,
      cancelled: parent.cancelledAt != null,
      startISO: dateISO(parent.purchaseDate),
      endISO: dateISO(parent.expiryDate),
      daysToExpiry: daysUntil(parent.expiryDate),
      expiringWindowDays: policy.alertWindows.license,
      plans: plans.map(({ id, name: planName, used, total, baseTotal, perSeatYear }) => ({ id, name: planName, used, total, baseTotal, perSeatYear })),
      // แพ็กเสริมที่ยังมีผล — การ์ดโชว์บรรทัดสรุป "แพ็กหลัก 10 + แพ็กเสริม 2 รายการ: …"
      addons: plans.flatMap((p) => p.addons.map((a) => ({ name: a.name, tag: addonTag(a) }))),
      yearly: yearlyParts.length ? yearlyParts.reduce((s, v) => s + v, 0) : null,
      name,
      optionLabel: `${name}${parent.version ? ` (${parent.version})` : ""}`,
      logoUrl: parent.logoUrl ? signed[parent.logoUrl] ?? null : null,
      publisher: parent.publisher,
      licenseType: parent.licenseType,
      cycleLabel: parent.billingCycle ? BILLING_CYCLE_TH[parent.billingCycle] ?? parent.billingCycle : null,
      vendor: parent.vendorName,
      startLabel: parent.purchaseDate ? formatDate(parent.purchaseDate) : null,
      endLabel: parent.expiryDate ? formatDate(parent.expiryDate) : null,
      oneTime: oneTimeParts.length ? oneTimeParts.reduce((s, v) => s + v, 0) : null,
      basis,
      // ไม่ส่งค่าคีย์จริงไป client — ส่งแค่รูปปิดบัง ดูค่าจริงต้องผ่าน revealLicenseKey (secret:reveal)
      keys: keys.map((k) => ({
        id: k.id,
        masked: k.keyMasked ?? "•••••",
        status: k.status as "available" | "assigned",
        assetId: k.asset?.assetId ?? null,
        deviceName: k.asset?.deviceName ?? null,
      })),
      hasLegacyKey: members.some((m) => !!m.licenseKey),
      seatLists: plans.filter((p) => p.source).map((p) => ({ plan: p.name, consumers: p.consumers })),
      form: {
        id: parent.id, softwareName: parent.softwareName, publisher: parent.publisher, version: parent.version,
        licenseType: parent.licenseType, hasLicenseKey: !!parent.licenseKey, totalSeats: parent.totalSeats,
        vendorName: parent.vendorName, vendorContact: parent.vendorContact, departmentId: parent.departmentId,
        assignedAsset: parent.assignedAsset,
        purchaseDate: parent.purchaseDate ? parent.purchaseDate.toISOString() : null,
        expiryDate: parent.expiryDate ? parent.expiryDate.toISOString() : null,
        purchasePrice: parent.purchasePrice != null ? Number(parent.purchasePrice) : null,
        pricePerSeat: parent.pricePerSeat != null ? Number(parent.pricePerSeat) : null,
        seatSource: parent.seatSource, parentLicenseId: parent.parentLicenseId, billingCycle: parent.billingCycle,
        priceIncludesVat: parent.priceIncludesVat,
        notes: parent.notes, logoUrl: parent.logoUrl ? signed[parent.logoUrl] ?? null : null,
      },
      hasChildren: multi,
    };
  });

  // ค่าประเภทลิขสิทธิ์ที่มีอยู่ (สำหรับ dropdown + พิมพ์เพิ่มใหม่ได้)
  const licenseTypes = Array.from(new Set(licenses.map((l) => l.licenseType).filter((v): v is string => !!v))).sort();

  const expiringSoon = cards.filter(isExpiring).length;
  const subtitle =
    expiringSoon > 0
      ? `ทั้งหมด ${cards.length} รายการ · ใกล้หมดอายุ ${expiringSoon} รายการ`
      : `บริหารจัดการลิขสิทธิ์ซอฟต์แวร์ · ทั้งหมด ${cards.length} รายการ`;

  return (
    <PageShell subnav={<SoftwareSubnav />} title="ลิขสิทธิ์ซอฟต์แวร์" subtitle={subtitle}>
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <SoftwareNxView cards={cards} todayISO={todayISO} departments={departments} computers={computers} licenseTypes={licenseTypes} />
        </div>
      </div>
    </PageShell>
  );
}
