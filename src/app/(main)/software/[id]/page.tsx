export const dynamic = "force-dynamic";

import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { getSignedUrls } from "@/lib/media";
import { daysUntil, formatDate, todayISOInThailand } from "@/lib/utils";
import { BILLING_CYCLE_TH } from "@/lib/software/annual-cost";
import { planCost, toAddonRow } from "@/lib/software/addons.pure";
import { loadSeatConsumers } from "@/lib/software/seat-usage";
import { SEAT_SOURCE_LABEL } from "@/lib/software/seat-source";
import { buildSeatLedger, joinSeatBases, licenseVerdict, termElapsedPct, type LedgerSeat } from "@/lib/software/license-view.pure";
import type { SoftwareFormInit } from "../software-form-dialog";
import { SoftwareDetailNxView, type DetailPlan, type LicenseDetail } from "@/components/software/software-detail-nx-view";
import { viewGate } from "@/components/layout/require-view";
import { getPolicy } from "@/lib/policy/policy-server";

/** คอลัมน์ @db.Date เก็บเป็นเที่ยงคืน UTC ของวันนั้น — ตัดเอาส่วนวันที่ตรง ๆ ได้ (ไม่ใช่การหา "วันนี้") */
const dateISO = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

export default async function SoftwareDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const policy = await getPolicy();
  const denied = await viewGate("software:view");
  if (denied) return denied;
  const { id } = await params;
  const licenseId = Number(id);
  if (!Number.isInteger(licenseId)) notFound();

  const viewed = await prisma.softwareLicense.findUnique({ where: { id: licenseId }, select: { id: true, parentLicenseId: true, deletedAt: true } });
  // soft-delete ต้องเปิดไม่ได้ (เหมือนหน้าใบซ่อม/ใบยืม) — ไม่งั้นของในถังขยะยังเปิดดูได้ด้วย URL
  if (!viewed || viewed.deletedAt) notFound();
  // แผนย่อย (เช่น M365 Standard) ไม่มีหน้าของตัวเอง — ใบสิทธิ์คือทั้งซับสคริปชัน ดูและแก้ทุกแผนได้จากหน้าของใบแม่
  if (viewed.parentLicenseId != null) {
    const parent = await prisma.softwareLicense.findUnique({ where: { id: viewed.parentLicenseId }, select: { deletedAt: true } });
    if (parent && !parent.deletedAt) redirect(`/software/${viewed.parentLicenseId}`);
  }

  const [members, departments, computers, consumersFor, licenseTypeRows, parentCandidates] = await Promise.all([
    // ใบแม่ + แผนย่อยทั้งหมดในซับสคริปชันเดียวกัน (ใบแม่อยู่ลำดับแรกเสมอ — id น้อยสุดไม่การันตี จึงเรียงเองด้านล่าง)
    prisma.softwareLicense.findMany({
      where: { deletedAt: null, OR: [{ id: licenseId }, { parentLicenseId: licenseId }] },
      include: {
        department: { select: { name: true } },
        keys: { include: { asset: { select: { assetId: true, deviceName: true } } }, orderBy: { id: "asc" } },
        registerEntry: { select: { registrationNo: true, name: true, status: true } },
        contract: { select: { contractNo: true, title: true } },
        addons: { orderBy: { id: "asc" } },
      },
      orderBy: { id: "asc" },
    }),
    prisma.department.findMany({ where: { deletedAt: null }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.asset.findMany({ where: { category: { code: "01" } }, select: { id: true, assetId: true, deviceName: true }, orderBy: { assetId: "asc" } }),
    // สูตรนับ seat อยู่ที่ lib/software/seat-usage.ts แหล่งเดียว — หน้าทะเบียนใช้ตัวเดียวกัน
    loadSeatConsumers(),
    prisma.softwareLicense.findMany({ where: { deletedAt: null }, select: { licenseType: true } }),
    prisma.softwareLicense.findMany({
      where: { deletedAt: null, parentLicenseId: null, id: { not: licenseId } },
      select: { id: true, softwareName: true, version: true },
      orderBy: { softwareName: "asc" },
    }),
  ]);
  const root = members.find((m) => m.id === licenseId);
  if (!root) notFound();
  const ordered = [root, ...members.filter((m) => m.id !== licenseId)];
  const multi = ordered.length > 1;

  const logoPaths = ordered.map((m) => m.logoUrl).filter((v): v is string => !!v);
  const signed = logoPaths.length ? await getSignedUrls(logoPaths) : ({} as Record<string, string>);
  const todayISO = todayISOInThailand();
  const name = root.softwareName ?? `#${root.id}`;

  const ledgerInput: { name: string; total: number | null; perSeatYear: number | null; seats: LedgerSeat[] }[] = [];
  const plans: DetailPlan[] = ordered.map((m) => {
    const consumers = consumersFor(m.id, m.seatSource);
    const price = m.purchasePrice != null ? Number(m.purchasePrice) : null;
    const pricePerSeat = m.pricePerSeat != null ? Number(m.pricePerSeat) : null;
    // ที่นั่ง/ราคารวมแพ็กเสริม — สูตรแหล่งเดียวที่ lib/software/addons.pure.ts
    const addons = m.addons.map(toAddonRow);
    const cost = planCost({ pricePerSeat, totalSeats: m.totalSeats, purchasePrice: price, billingCycle: m.billingCycle, includesVat: m.priceIncludesVat, endISO: dateISO(m.expiryDate), addons }, todayISO);
    const perSeatYear = cost.perSeatYear;
    const planName = multi ? m.version?.trim() || (m.id === root.id ? "แผนหลัก" : `แผน #${m.id}`) : "ที่นั่ง";
    ledgerInput.push({
      name: planName,
      total: cost.total,
      perSeatYear,
      seats: consumers.map((c) => ({
        kind: c.kind,
        label: c.label,
        // เครื่อง: ผู้ใช้ · ที่ตั้ง (แผนกเป็นแถวของบัญชีอยู่แล้ว) · ที่นั่งที่บันทึกมือ: หมายเหตุ · พนักงาน: ไม่มีบรรทัดรอง
        detail: c.kind === "computer" ? [c.sub ?? "ไม่ได้ระบุผู้ใช้", c.place].filter(Boolean).join(" · ") : c.kind === "manual" ? c.sub : null,
        dept: c.dept ?? null,
        ...(c.manualId != null ? { manualId: c.manualId } : {}),
      })),
    });
    const form: SoftwareFormInit = {
      id: m.id, softwareName: m.softwareName, publisher: m.publisher, version: m.version,
      licenseType: m.licenseType, hasLicenseKey: !!m.licenseKey, totalSeats: m.totalSeats,
      vendorName: m.vendorName, vendorContact: m.vendorContact, departmentId: m.departmentId,
      assignedAsset: m.assignedAsset,
      purchaseDate: m.purchaseDate ? m.purchaseDate.toISOString() : null,
      expiryDate: m.expiryDate ? m.expiryDate.toISOString() : null,
      purchasePrice: price, pricePerSeat,
      seatSource: m.seatSource, parentLicenseId: m.parentLicenseId, billingCycle: m.billingCycle,
      priceIncludesVat: m.priceIncludesVat,
      notes: m.notes, logoUrl: m.logoUrl ? signed[m.logoUrl] ?? null : null,
    };
    return {
      id: m.id,
      name: planName,
      used: consumers.length,
      total: cost.total,
      baseTotal: cost.baseTotal,
      yearly: cost.yearly,
      baseYearly: cost.baseYearly,
      addonYearly: cost.addonYearly,
      oneTime: cost.oneTime,
      perSeatYear,
      // ป้ายราคาของแผนเอง: เหมาทั้งแพ็ก (ไม่มีราคาต่อที่นั่ง) หรือราคาต่อที่นั่งที่กรอก
      priceNote: pricePerSeat == null && price != null && m.totalSeats ? `เหมา ${m.totalSeats} ที่นั่ง` : null,
      priceIncludesVat: m.priceIncludesVat,
      endISO: dateISO(m.expiryDate),
      addons,
      note: m.notes,
      hasLegacyKey: !!m.licenseKey,
      // ไม่ส่งค่าคีย์จริงไป client — ส่งแค่รูปปิดบัง ดูค่าจริงต้องผ่าน revealLicenseKey (secret:reveal)
      keys: m.keys.map((k) => ({
        id: k.id, masked: k.keyMasked ?? "•••••", status: k.status as "available" | "assigned",
        assetId: k.asset?.assetId ?? null, deviceName: k.asset?.deviceName ?? null,
      })),
      form,
    };
  });

  const ledger = buildSeatLedger(ledgerInput);
  const sumOrNull = (xs: (number | null)[]) => { const v = xs.filter((x): x is number => x != null); return v.length ? v.reduce((s, x) => s + x, 0) : null; };
  const daysToExpiry = daysUntil(root.expiryDate);
  const startISO = dateISO(root.purchaseDate);
  const endISO = dateISO(root.expiryDate);
  const nonManual = ledgerInput.flatMap((p) => p.seats).filter((s) => s.kind !== "manual");
  const assigned = root.assignedAsset != null ? computers.find((c) => c.id === root.assignedAsset) ?? null : null;
  const rootLabel = `${name}${root.version ? ` (${root.version})` : ""}`;

  const detail: LicenseDetail = {
    id: root.id,
    name,
    logoUrl: root.logoUrl ? signed[root.logoUrl] ?? null : null,
    sub: [root.publisher, root.licenseType, root.billingCycle ? BILLING_CYCLE_TH[root.billingCycle] ?? root.billingCycle : null].filter(Boolean).join(" · "),
    verdict: licenseVerdict({
      id: root.id, cancelled: root.cancelledAt != null, startISO, endISO, daysToExpiry, expiringWindowDays: policy.alertWindows.license, yearly: null,
      plans: plans.map((p) => ({ id: p.id, name: p.name, used: p.used, total: p.total, perSeatYear: p.perSeatYear })),
    }),
    cancelled: root.cancelledAt != null,
    startLabel: root.purchaseDate ? formatDate(root.purchaseDate) : null,
    endLabel: root.expiryDate ? formatDate(root.expiryDate) : null,
    daysToExpiry,
    elapsedPct: termElapsedPct({ startISO, endISO }, todayISO),
    yearly: sumOrNull(plans.map((p) => p.yearly)),
    addonYearly: sumOrNull(plans.map((p) => p.addonYearly)),
    oneTime: sumOrNull(plans.map((p) => p.oneTime)),
    todayISO,
    plans,
    ledger,
    machine: nonManual.length > 0 && nonManual.every((s) => s.kind === "computer"),
    basis: joinSeatBases(ordered.map((m) => (m.seatSource ? SEAT_SOURCE_LABEL[m.seatSource] ?? "" : "")).map((s) => s.replace(/^นับจาก/, ""))),
    contract: root.contract ? { contractNo: root.contract.contractNo, title: root.contract.title } : null,
    iso: root.registerEntry ? { registrationNo: root.registerEntry.registrationNo, name: root.registerEntry.name, cancelled: root.registerEntry.status === "cancelled" } : null,
    vendor: root.vendorName,
    vendorContact: root.vendorContact,
    department: root.department?.name ?? null,
    assignedAsset: assigned ? { assetId: assigned.assetId, label: `${assigned.assetId}${assigned.deviceName ? ` · ${assigned.deviceName}` : ""}` } : null,
    licenseType: root.licenseType,
    // เพิ่มแผนใหม่ในซับสคริปชันเดียวกัน (เช่น เพิ่ม Business Premium) — พรีฟิลด์ผู้ขาย/แผนก/ประเภทตามใบแม่ และล็อก "เป็นแผนย่อยของ" ไว้ล่วงหน้า
    newPlanInit: {
      softwareName: root.softwareName, publisher: root.publisher, version: null, licenseType: root.licenseType, hasLicenseKey: false, totalSeats: null,
      vendorName: root.vendorName, vendorContact: root.vendorContact, departmentId: root.departmentId, assignedAsset: null,
      purchaseDate: null, expiryDate: null, purchasePrice: null, pricePerSeat: null, seatSource: null, parentLicenseId: root.id,
      billingCycle: root.billingCycle, priceIncludesVat: root.priceIncludesVat, notes: null, logoUrl: null,
    },
    groupParentOptions: [{ id: root.id, label: rootLabel }],
    // ตัวเลือก "แผนแม่" ตอนแก้ไข — เฉพาะใบที่ยังไม่มีแผนย่อยของตัวเอง (กันวนเป็นวง/ลึกเกิน 1 ชั้น — ดู validateParentLicense ใน lib/actions/software.ts)
    parentOptions: multi ? [] : parentCandidates.map((p) => ({ id: p.id, label: `${p.softwareName ?? "#" + p.id}${p.version ? ` (${p.version})` : ""}` })),
  };
  const licenseTypes = Array.from(new Set(licenseTypeRows.map((l) => l.licenseType).filter((v): v is string => !!v))).sort();

  return (
    <PageShell title={name} subtitle={root.publisher ?? undefined}>
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <SoftwareDetailNxView detail={detail} departments={departments} computers={computers} licenseTypes={licenseTypes} />
        </div>
      </div>
    </PageShell>
  );
}
