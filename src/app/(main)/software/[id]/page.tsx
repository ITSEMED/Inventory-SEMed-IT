export const dynamic = "force-dynamic";

import Link from "next/link";
import { notFound } from "next/navigation";
import {
  Building2, CalendarClock, Phone, Users, Monitor, KeyRound, Wallet, StickyNote, Tag, ShoppingCart, ScrollText,
} from "lucide-react";
import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { Breadcrumb } from "@/components/layout/breadcrumb";
import { BackButton } from "@/components/assets/back-button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { getSignedUrls } from "@/lib/media";
import { cn, formatDate } from "@/lib/utils";
import { annualCost, costBase, BILLING_CYCLE_TH } from "@/lib/software/annual-cost";
import { loadSeatConsumers } from "@/lib/software/seat-usage";
import { ManualSeats } from "./manual-seats";
import { SEAT_SOURCE_LABEL } from "@/lib/software/seat-source";
import { SoftwareFormDialog, type SoftwareFormInit } from "../software-form-dialog";
import { LicenseKeysDialog } from "../license-keys-dialog";
import { RevealLicenseKey } from "../reveal-license-key";
import { DeleteSoftwareButton } from "../software-row-actions";

const money = (n: number) => `฿${n.toLocaleString("th-TH", { maximumFractionDigits: 0 })}`;

/** สีประจำแผนย่อย (Basic/Standard ฯลฯ) วนตามลำดับ — แค่ทำให้แยกแผนด้วยสายตาได้เร็วกว่าไล่อ่านชื่อ
 * ทุกครั้ง (ผู้ใช้ถามตอนรีวิว UI 2569-09-02) ใช้ Badge variant ที่มีอยู่แล้วของธีม ไม่สร้างสีใหม่ */
const PLAN_ACCENTS = [
  { badge: "active" as const, border: "border-l-primary/60", dot: "bg-primary" },
  { badge: "spare" as const, border: "border-l-violet/60", dot: "bg-violet" },
  { badge: "repair" as const, border: "border-l-warm/60", dot: "bg-warm" },
];

/** ป้ายบอก field ที่ไม่มีค่า — ตัดทั้งแถวทิ้งดีกว่าโชว์ "-" เปล่า ๆ เต็มหน้า */
function Fact({ label, value }: { label: string; value: React.ReactNode }) {
  if (value == null || value === "") return null;
  return (
    <div>
      <dt className="text-2xs uppercase tracking-wider text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-sm text-foreground">{value}</dd>
    </div>
  );
}

export default async function SoftwareDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const licenseId = Number(id);
  if (!Number.isInteger(licenseId)) notFound();

  const [license, departments, computers, consumersFor] = await Promise.all([
    prisma.softwareLicense.findUnique({
      where: { id: licenseId },
      include: {
        department: true,
        keys: { include: { asset: { select: { assetId: true, deviceName: true } } }, orderBy: { id: "asc" } },
        manualSeats: { orderBy: { label: "asc" } },
        registerEntry: { select: { registrationNo: true, name: true, status: true } },
        contract: { select: { id: true, contractNo: true, title: true, vendorId: true } },
      },
    }),
    prisma.department.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.asset.findMany({
      where: { category: { code: "01" } },
      select: { id: true, assetId: true, deviceName: true },
      orderBy: { assetId: "asc" },
    }),
    loadSeatConsumers(),
  ]);
  // soft-delete ต้องเปิดไม่ได้ (เหมือนหน้าใบซ่อม/ใบยืม) — ไม่งั้นของในถังขยะยังเปิดดูได้ด้วย URL
  if (!license || license.deletedAt) notFound();

  // licenseTypeRows กับ signedLogo ไม่ขึ้นต่อกันเลย — เดิมรอทีละตัว ยิงคู่ขนานแทน
  // แผนทั้งหมดในซับสคริปชันเดียวกัน (เช่น M365 Basic + Standard) — แม่คือ parentLicenseId ถ้ามี
  // ไม่งั้นตัวเองเป็นแม่ โชว์เฉพาะตอนที่มีมากกว่า 1 แผนจริง ๆ
  const rootLicenseId = license.parentLicenseId ?? license.id;
  const [licenseTypeRows, signedLogo, groupPlans] = await Promise.all([
    prisma.softwareLicense.findMany({ where: { deletedAt: null }, select: { licenseType: true } }),
    license.logoUrl ? getSignedUrls([license.logoUrl]) : Promise.resolve({} as Record<string, string>),
    prisma.softwareLicense.findMany({
      where: { deletedAt: null, OR: [{ id: rootLicenseId }, { parentLicenseId: rootLicenseId }] },
      // ครบทุกฟิลด์ที่ SoftwareFormDialog ต้องใช้ (ไม่ใช่แค่ที่การ์ดนี้โชว์) — แต่ละแผนแก้ไข/ลบเองได้
      // จากการ์ดนี้โดยตรง ไม่ต้องกดลิงก์ "ดูรายละเอียด" ไปหน้าของแผนนั้นก่อนเหมือนแต่ก่อน (ผู้ใช้แจ้ง
      // 2569-09-02 ว่าแก้ไขแผน Standard จากหน้า Basic ไม่ได้เลย)
      select: {
        id: true, softwareName: true, publisher: true, version: true, licenseType: true, licenseKey: true,
        totalSeats: true, vendorName: true, vendorContact: true, departmentId: true, assignedAsset: true,
        purchaseDate: true, expiryDate: true, purchasePrice: true, pricePerSeat: true,
        seatSource: true, parentLicenseId: true, billingCycle: true, notes: true, logoUrl: true,
      },
      orderBy: { id: "asc" },
    }),
  ]);

  // ตัวเลือก "แผนแม่" ในฟอร์มแก้ไข — เฉพาะรายการ top-level อื่น ๆ ที่ไม่ใช่ตัวเอง และตัวเองต้องยัง
  // ไม่มีแผนย่อยของตัวเอง (กันวนเป็นวง/ลึกเกิน 1 ชั้น — ดู validateParentLicense ใน lib/actions/software.ts)
  const hasOwnChildren = groupPlans.some((p) => p.id !== license.id) && license.parentLicenseId == null;
  const parentCandidates = license.parentLicenseId == null && !hasOwnChildren
    ? await prisma.softwareLicense.findMany({
        where: { deletedAt: null, parentLicenseId: null, id: { not: license.id } },
        select: { id: true, softwareName: true, version: true },
        orderBy: { softwareName: "asc" },
      })
    : [];
  const parentOptions = parentCandidates.map((p) => ({ id: p.id, label: `${p.softwareName ?? "#" + p.id}${p.version ? ` (${p.version})` : ""}` }));
  const licenseTypes = Array.from(new Set(licenseTypeRows.map((l) => l.licenseType).filter((v): v is string => !!v))).sort();
  const logo = license.logoUrl ? signedLogo[license.logoUrl] ?? null : null;

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const DAY = 86400000;
  const dayDiff = (d: Date | null) => {
    if (!d) return null;
    const x = new Date(d);
    x.setHours(0, 0, 0, 0);
    return Math.ceil((x.getTime() - today.getTime()) / DAY);
  };
  const daysToExpiry = dayDiff(license.expiryDate);
  const daysSincePurchase = license.purchaseDate ? Math.max(0, -(dayDiff(license.purchaseDate) ?? 0)) : null;

  const seatConsumers = consumersFor(license.id, license.seatSource);
  const usedSeats = seatConsumers.length;
  const overQuota = license.totalSeats != null && usedSeats > license.totalSeats;
  const cancelled = license.cancelledAt != null;

  const costInput = {
    pricePerSeat: license.pricePerSeat != null ? Number(license.pricePerSeat) : null,
    totalSeats: license.totalSeats,
    purchasePrice: license.purchasePrice != null ? Number(license.purchasePrice) : null,
    billingCycle: license.billingCycle,
  };
  const yearly = annualCost(costInput);
  const oneTime = license.billingCycle === "perpetual" ? costBase(costInput) || null : null;
  const perSeat = costInput.pricePerSeat
    ?? (costInput.purchasePrice != null && license.totalSeats ? costInput.purchasePrice / license.totalSeats : null);

  const availableKeys = license.keys.filter((k) => k.status === "available").length;
  // assignedAsset (per-device เช่น dongle) — คอลัมน์เก่าที่ไม่มี relation ตรง ๆ ผูกกับ Asset.id
  // เลย resolve เอาจาก `computers` ที่ query ไว้แล้วสำหรับ LicenseKeysDialog อยู่แล้ว
  const assignedAssetInfo = license.assignedAsset != null
    ? computers.find((c) => c.id === license.assignedAsset) ?? null : null;

  // สรุปรวมทั้งซับสคริปชัน (ทุกแผน) — ใช้เฉพาะตอนมีมากกว่า 1 แผนจริง ๆ (เช่น M365 Basic + Standard)
  const isGrouped = groupPlans.length > 1;
  const planBreakdown = isGrouped
    ? groupPlans.map((p) => {
        const consumers = consumersFor(p.id, p.seatSource);
        const pCostInput = {
          pricePerSeat: p.pricePerSeat != null ? Number(p.pricePerSeat) : null,
          totalSeats: p.totalSeats,
          purchasePrice: p.purchasePrice != null ? Number(p.purchasePrice) : null,
          billingCycle: p.billingCycle,
        };
        const formInit: SoftwareFormInit = {
          id: p.id, softwareName: p.softwareName, publisher: p.publisher, version: p.version,
          licenseType: p.licenseType, hasLicenseKey: !!p.licenseKey, totalSeats: p.totalSeats,
          vendorName: p.vendorName, vendorContact: p.vendorContact, departmentId: p.departmentId,
          assignedAsset: p.assignedAsset,
          purchaseDate: p.purchaseDate ? p.purchaseDate.toISOString() : null,
          expiryDate: p.expiryDate ? p.expiryDate.toISOString() : null,
          purchasePrice: pCostInput.purchasePrice, pricePerSeat: pCostInput.pricePerSeat,
          seatSource: p.seatSource, parentLicenseId: p.parentLicenseId, billingCycle: p.billingCycle,
          notes: p.notes, logoUrl: p.logoUrl,
        };
        return {
          id: p.id,
          label: p.version ?? p.softwareName ?? "—",
          self: p.id === license.id,
          totalSeats: p.totalSeats,
          used: consumers.length,
          consumers,
          purchasePrice: pCostInput.purchasePrice,
          yearly: annualCost(pCostInput),
          formInit,
        };
      })
    : [];
  // ให้แก้ไข/ลบแต่ละแผนได้ตรง ๆ จากการ์ดนี้เลย ไม่ต้องกดลิงก์ "ดูรายละเอียด" ไปหน้าของแผนนั้นก่อน
  // (ผู้ใช้แจ้ง 2569-09-02 ว่าหน้า Basic แก้ไขแผน Standard ไม่ได้ — ตารางหลัก /software ยุบแผนย่อย
  // เป็นแถวเดียวไปแล้วตั้งแต่ 2569-09-01 เลยไม่มีที่ไหนให้แก้/ลบแผนย่อยได้อีกนอกจากตรงนี้)
  const rootPlan = groupPlans.find((p) => p.id === rootLicenseId);
  const groupParentOptions = rootPlan
    ? [{ id: rootPlan.id, label: `${rootPlan.softwareName ?? "#" + rootPlan.id}${rootPlan.version ? ` (${rootPlan.version})` : ""}` }]
    : [];
  const newPlanInit: SoftwareFormInit = {
    softwareName: rootPlan?.softwareName ?? license.softwareName, publisher: rootPlan?.publisher ?? license.publisher,
    version: null, licenseType: rootPlan?.licenseType ?? license.licenseType, hasLicenseKey: false, totalSeats: null,
    vendorName: rootPlan?.vendorName ?? license.vendorName, vendorContact: rootPlan?.vendorContact ?? license.vendorContact,
    departmentId: rootPlan?.departmentId ?? license.departmentId, assignedAsset: null, purchaseDate: null, expiryDate: null,
    purchasePrice: null, pricePerSeat: null, seatSource: null, parentLicenseId: rootLicenseId,
    billingCycle: rootPlan?.billingCycle ?? license.billingCycle, notes: null, logoUrl: null,
  };
  const groupTotalSeats = isGrouped && planBreakdown.every((p) => p.totalSeats != null)
    ? planBreakdown.reduce((sum, p) => sum + (p.totalSeats ?? 0), 0)
    : null;
  const groupUsedSeats = isGrouped ? planBreakdown.reduce((sum, p) => sum + p.used, 0) : null;
  const groupPurchasePrice = isGrouped && planBreakdown.every((p) => p.purchasePrice != null)
    ? planBreakdown.reduce((sum, p) => sum + (p.purchasePrice ?? 0), 0)
    : null;
  const groupYearly = isGrouped && planBreakdown.every((p) => p.yearly != null)
    ? planBreakdown.reduce((sum, p) => sum + (p.yearly ?? 0), 0)
    : null;

  return (
    <PageShell title={license.softwareName ?? "ลิขสิทธิ์ซอฟต์แวร์"} subtitle={license.publisher ?? undefined}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <BackButton fallback="/software" label="กลับหน้าซอฟต์แวร์" />
          <Breadcrumb items={[{ label: "Software", href: "/software" }, { label: license.softwareName ?? String(license.id) }]} />
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <SoftwareFormDialog
            init={{
              id: license.id, softwareName: license.softwareName, publisher: license.publisher, version: license.version,
              licenseType: license.licenseType, hasLicenseKey: !!license.licenseKey, totalSeats: license.totalSeats,
              vendorName: license.vendorName, vendorContact: license.vendorContact, departmentId: license.departmentId,
              assignedAsset: license.assignedAsset,
              purchaseDate: license.purchaseDate ? license.purchaseDate.toISOString() : null,
              expiryDate: license.expiryDate ? license.expiryDate.toISOString() : null,
              purchasePrice: costInput.purchasePrice, pricePerSeat: costInput.pricePerSeat,
              seatSource: license.seatSource, parentLicenseId: license.parentLicenseId, billingCycle: license.billingCycle,
              notes: license.notes, logoUrl: logo,
            }}
            departments={departments}
            licenseTypes={licenseTypes}
            parentOptions={parentOptions}
            computers={computers}
            trigger="edit"
          />
        </div>
      </div>

      {/* หัวเรื่อง */}
      <Card className={cn("flex flex-wrap items-center gap-4 p-5", cancelled && "opacity-70")}>
        <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border bg-muted">
          {logo
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={logo} alt="" className="h-full w-full object-contain" />
            : <span className="text-base font-semibold text-muted-foreground">{(license.softwareName ?? "?").slice(0, 2).toUpperCase()}</span>}
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="font-manrope text-lg font-semibold text-foreground">
            {license.softwareName ?? "—"}
            {license.version && <span className="ml-2 text-sm font-normal text-muted-foreground">v{license.version}</span>}
          </h2>
          <p className="text-xs text-muted-foreground">{license.publisher ?? "ไม่ระบุผู้ผลิต"}</p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {cancelled && <Badge className="border-border bg-muted text-xs text-muted-foreground">ยกเลิกแล้ว · {formatDate(license.cancelledAt)}</Badge>}
          {!cancelled && daysToExpiry != null && daysToExpiry < 0 && (
            <Badge className="border-destructive/30 bg-destructive/15 text-xs text-destructive">หมดอายุแล้ว {Math.abs(daysToExpiry)} วัน</Badge>
          )}
          {!cancelled && daysToExpiry != null && daysToExpiry >= 0 && daysToExpiry <= 90 && (
            <Badge className="border-warm/30 bg-warm/15 text-xs text-warm">เหลือ {daysToExpiry} วัน</Badge>
          )}
          {overQuota && <Badge className="border-destructive/30 bg-destructive/15 text-xs text-destructive">เกินโควต้า</Badge>}
        </div>
      </Card>

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {/* ข้อมูลลิขสิทธิ์ */}
          <Card className="space-y-3 p-5">
            <h3 className="flex items-center gap-1.5 font-manrope text-sm font-semibold"><Tag className="h-4 w-4 text-muted-foreground" aria-hidden="true" /> ข้อมูลลิขสิทธิ์</h3>
            <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3">
              <Fact label="ประเภทลิขสิทธิ์" value={license.licenseType} />
              <Fact label="รอบจ่าย" value={license.billingCycle ? BILLING_CYCLE_TH[license.billingCycle] ?? license.billingCycle : null} />
              <Fact label="แผนกที่ดูแล" value={license.department?.name} />
              {assignedAssetInfo && (
                <Fact label="ผูกกับอุปกรณ์" value={
                  <Link href={`/assets/item/${assignedAssetInfo.assetId}`} className="text-primary hover:underline">
                    {assignedAssetInfo.assetId}{assignedAssetInfo.deviceName ? ` — ${assignedAssetInfo.deviceName}` : ""}
                  </Link>
                } />
              )}
              <Fact label="ผู้ขาย" value={license.vendorName && (
                <span className="inline-flex items-center gap-1"><Building2 className="h-3 w-3 text-muted-foreground" aria-hidden="true" />{license.vendorName}</span>
              )} />
              <Fact label="ผู้ติดต่อ" value={license.vendorContact && (
                <a href={`tel:${license.vendorContact}`} className="inline-flex items-center gap-1 hover:underline">
                  <Phone className="h-3 w-3 text-muted-foreground" aria-hidden="true" />{license.vendorContact}
                </a>
              )} />
              <Fact label="License Key" value={license.licenseKey ? <RevealLicenseKey licenseId={license.id} /> : null} />
              {/* เอกสารซื้อ (ใบเสนอราคา/ใบส่งของ/ใบกำกับภาษี/เอกสาร license) แนบไว้ที่สัญญา ไม่ใช่ที่นี่
                  โดยตั้งใจ — กันแนบไฟล์ซ้ำ 2 ที่ (ดู SoftwareLicense.contractId ใน schema.prisma) */}
              <Fact label="สัญญา/เอกสารซื้อ" value={license.contract && (
                <Link href={`/vendors/${license.contract.vendorId}?tab=contracts`} className="inline-flex items-center gap-1 hover:underline">
                  <ScrollText className="h-3 w-3 text-muted-foreground" aria-hidden="true" />
                  {license.contract.contractNo}
                </Link>
              )} />
            </dl>
          </Card>

          {/* Seat */}
          <Card className="space-y-3 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-1.5 font-manrope text-sm font-semibold">
                {seatConsumers[0]?.kind === "computer" ? <Monitor className="h-4 w-4 text-muted-foreground" aria-hidden="true" /> : <Users className="h-4 w-4 text-muted-foreground" aria-hidden="true" />}
                {isGrouped ? "การใช้ seat รวมทุกแผน" : "การใช้ seat"}
              </h3>
              {isGrouped ? (
                <span className="text-sm tabular-nums text-foreground">
                  {groupUsedSeats} / {groupTotalSeats ?? "—"}
                </span>
              ) : (
                <span className={cn("text-sm tabular-nums", overQuota ? "font-semibold text-destructive" : "text-foreground")}>
                  {usedSeats} / {license.totalSeats ?? "—"}
                </span>
              )}
            </div>
            {isGrouped && groupTotalSeats ? (
              <div className="h-2 rounded-full bg-muted">
                <div className={cn("h-2 rounded-full transition-all",
                  (groupUsedSeats ?? 0) >= groupTotalSeats ? "bg-destructive" : ((groupUsedSeats ?? 0) / groupTotalSeats) * 100 >= 80 ? "bg-warm" : "bg-primary")}
                  style={{ width: `${Math.min(((groupUsedSeats ?? 0) / groupTotalSeats) * 100, 100)}%` }} />
              </div>
            ) : !isGrouped && license.totalSeats ? (
              <div className="h-2 rounded-full bg-muted">
                <div className={cn("h-2 rounded-full transition-all",
                  usedSeats >= license.totalSeats ? "bg-destructive" : (usedSeats / license.totalSeats) * 100 >= 80 ? "bg-warm" : "bg-primary")}
                  style={{ width: `${Math.min((usedSeats / license.totalSeats) * 100, 100)}%` }} />
              </div>
            ) : null}

            {isGrouped ? (
              // แยกแต่ละแผน (เช่น Basic/Standard) — โชว์จำนวน/ราคา/รายชื่อคนใช้ของแต่ละแผนแยกกันชัดเจน
              // แทนที่จะโชว์แค่ตัวเลขรวมเฉย ๆ (ผู้ใช้ขอ 2569-09-01 — ดู M365 Basic+Standard)
              <div className="space-y-3">
                {planBreakdown.map((p, i) => {
                  const over = p.totalSeats != null && p.used > p.totalSeats;
                  const accent = PLAN_ACCENTS[i % PLAN_ACCENTS.length];
                  return (
                    // เส้นสีซ้าย + Badge ชื่อแผน = จุดสังเกตด้วยสายตาแรกสุดก่อนอ่านตัวหนังสือเลย —
                    // แต่ละแผนสีไม่ซ้ำกัน (วนจาก PLAN_ACCENTS) ต่างจากเดิมที่ทุกแผนหน้าตาเหมือนกันหมด
                    <div key={p.id} className={cn("space-y-1.5 rounded-xl border border-l-4 border-border/60 bg-muted/20 p-3", accent.border)}>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <Badge variant={accent.badge} className="shrink-0">{p.label}</Badge>
                          {p.self && <span className="text-2xs text-muted-foreground">(แผนนี้)</span>}
                          {!p.self && (
                            <Link href={`/software/${p.id}`} className="text-2xs text-primary hover:underline">
                              ดูรายละเอียด
                            </Link>
                          )}
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <span className={cn("text-xs tabular-nums", over ? "font-semibold text-destructive" : "text-muted-foreground")}>
                            {p.used} / {p.totalSeats ?? "—"} seat
                            {p.purchasePrice != null && <span className="ml-1.5 text-foreground">· {money(p.purchasePrice)}</span>}
                          </span>
                          {/* แก้ไข/ลบแผนนี้ตรงนี้เลย — ไม่ต้องกด "ดูรายละเอียด" ไปหน้าอื่นก่อนเหมือนแต่ก่อน */}
                          <div className="flex items-center gap-0.5">
                            <SoftwareFormDialog init={p.formInit} departments={departments} licenseTypes={licenseTypes}
                              parentOptions={groupParentOptions.filter((o) => o.id !== p.id)} computers={computers} trigger="edit" />
                            <DeleteSoftwareButton id={p.id} name={p.label} />
                          </div>
                        </div>
                      </div>
                      {p.consumers.length > 0 && (
                        <div className="max-h-60 space-y-1 overflow-y-auto">
                          {p.consumers.map((c, ci) => (
                            <div key={ci} className="flex items-center justify-between gap-2 rounded-lg border border-border/50 bg-card px-3 py-1.5 text-xs">
                              <span className="min-w-0 truncate text-foreground">{c.label}</span>
                              {c.sub && <span className="shrink-0 text-2xs text-muted-foreground">{c.sub}</span>}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
                {/* เพิ่มแผนใหม่ในซับสคริปชันเดียวกัน (เช่น เพิ่ม Business Premium อีกแผน) — พรีฟิลด์
                    ผู้ขาย/แผนก/ประเภทลิขสิทธิ์ตามแผนแม่ และล็อก "เป็นแผนย่อยของ" ไว้ล่วงหน้าแล้ว */}
                <SoftwareFormDialog init={newPlanInit} departments={departments} licenseTypes={licenseTypes}
                  parentOptions={groupParentOptions} computers={computers} trigger="add" />
              </div>
            ) : (
              <>
                <p className="text-2xs text-muted-foreground">
                  {license.seatSource
                    ? SEAT_SOURCE_LABEL[license.seatSource] ?? license.seatSource
                    : "ยังไม่ได้ตั้งค่าแหล่งนับ seat — แก้ไขลิขสิทธิ์เพื่อเลือกว่าจะนับจากอะไร"}
                </p>
                {seatConsumers.length > 0 && (
                  <div className="max-h-80 space-y-1 overflow-y-auto">
                    {seatConsumers.map((c, i) => (
                      <div key={i} className="flex items-center justify-between gap-2 rounded-lg border border-border/60 px-3 py-1.5 text-xs">
                        <span className="min-w-0 truncate text-foreground">{c.label}</span>
                        {c.sub && <span className="shrink-0 text-2xs text-muted-foreground">{c.sub}</span>}
                      </div>
                    ))}
                  </div>
                )}
                {/* ซื้อเพิ่มอีกแผนในซับสคริปชันเดียวกันทีหลังได้ (เช่น เริ่มจาก M365 Basic แผนเดียว
                    แล้วค่อยเพิ่ม Standard) — กดแล้วหน้านี้จะกลายเป็นแบบแยกแผนด้านบนทันที */}
                <SoftwareFormDialog init={newPlanInit} departments={departments} licenseTypes={licenseTypes}
                  parentOptions={groupParentOptions} computers={computers} trigger="add" />
              </>
            )}
            <ManualSeats
              licenseId={license.id}
              seats={license.manualSeats.map((m) => ({ id: m.id, label: m.label, note: m.note }))}
            />
          </Card>

          {/* คลังคีย์ — จัดการผ่าน dialog ตัวเดียวกับหน้ารายการ ไม่เขียน logic ซ้ำสองชุด */}
          <Card className="space-y-3 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-1.5 font-manrope text-sm font-semibold">
                <KeyRound className="h-4 w-4 text-muted-foreground" aria-hidden="true" /> คลังคีย์ ({license.keys.length})
                {license.keys.length > 0 && <span className="text-2xs font-normal text-muted-foreground">· ว่าง {availableKeys}</span>}
              </h3>
              <LicenseKeysDialog licenseId={license.id} softwareName={license.softwareName} keys={license.keys.map((k) => ({
                id: k.id, masked: k.keyMasked ?? "•••••", status: k.status as "available" | "assigned",
                assetId: k.asset?.assetId ?? null, deviceName: k.asset?.deviceName ?? null,
              }))} computers={computers} />
            </div>
            {license.keys.length === 0 ? (
              <p className="text-xs text-muted-foreground">ยังไม่มีคีย์ในคลัง — กดปุ่มด้านบนเพื่อเพิ่ม</p>
            ) : (
              <div className="divide-y divide-border rounded-xl border border-border">
                {license.keys.map((k) => (
                  <div key={k.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs">
                    <span className="font-mono text-foreground">•••••-{k.keyMasked ?? "•••••"}</span>
                    {k.asset ? (
                      <Link href={`/assets/item/${k.asset.assetId}`} className="text-primary hover:underline">
                        {k.asset.assetId}{k.asset.deviceName ? ` · ${k.asset.deviceName}` : ""}
                      </Link>
                    ) : (
                      <span className="text-muted-foreground">ยังอยู่ในคลัง</span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Card>

          {license.notes && (
            <Card className="space-y-2 p-5">
              <h3 className="flex items-center gap-1.5 font-manrope text-sm font-semibold"><StickyNote className="h-4 w-4 text-muted-foreground" aria-hidden="true" /> หมายเหตุ</h3>
              <p className="whitespace-pre-wrap text-sm text-foreground">{license.notes}</p>
            </Card>
          )}

          {/* ลิงก์ย้อนกลับไปทะเบียน ISO — mirror ของการ์ด "License ที่ผูกไว้" ฝั่ง register/[registrationNo]/page.tsx */}
          <Card className="space-y-3 p-5">
            <h3 className="flex items-center gap-1.5 font-manrope text-sm font-semibold"><ScrollText className="h-4 w-4 text-muted-foreground" aria-hidden="true" /> ทะเบียนซอฟต์แวร์ ISO</h3>
            {license.registerEntry ? (
              <Link
                href={`/software/register/${encodeURIComponent(license.registerEntry.registrationNo)}`}
                className="flex items-center justify-between gap-2 rounded-lg border border-border/60 px-3 py-2 text-xs hover:bg-muted/50"
              >
                <span className="min-w-0 truncate text-foreground">{license.registerEntry.registrationNo} · {license.registerEntry.name}</span>
                <span className="shrink-0 text-2xs text-muted-foreground">{license.registerEntry.status === "cancelled" ? "ยกเลิกใช้งาน" : "ใช้งานอยู่"}</span>
              </Link>
            ) : (
              <p className="text-xs text-muted-foreground">
                ยังไม่ได้ขึ้นทะเบียน ISO — <Link href="/software/register" className="text-primary hover:underline">ไปเพิ่มในทะเบียนซอฟต์แวร์</Link>
              </p>
            )}
          </Card>
        </div>

        <div className="space-y-4">
          {/* ค่าใช้จ่าย */}
          <Card className="space-y-3 p-5">
            <h3 className="flex items-center gap-1.5 font-manrope text-sm font-semibold"><Wallet className="h-4 w-4 text-muted-foreground" aria-hidden="true" /> {isGrouped ? "ค่าใช้จ่ายรวมทุกแผน" : "ค่าใช้จ่าย"}</h3>
            {isGrouped ? (
              <dl className="space-y-3">
                <Fact label="ยอดรวม (ทุกแผน)" value={groupPurchasePrice != null ? <span className="font-semibold text-foreground">{money(groupPurchasePrice)}</span> : null} />
                <Fact label="ค่าใช้จ่ายต่อปีรวม (ประมาณ)" value={groupYearly != null ? <span className="font-semibold text-primary">{money(groupYearly)}</span> : null} />
                <div className="space-y-1 border-t border-border/60 pt-3">
                  {/* จุดสีเดียวกับ Badge ในการ์ด "การใช้ seat" ด้านซ้าย — จับคู่แผนข้ามการ์ดได้ด้วยสายตา
                      โดยไม่ต้องอ่านชื่อซ้ำ */}
                  {planBreakdown.map((p, i) => (
                    <div key={p.id} className="flex items-center justify-between gap-2 text-xs">
                      <span className="flex items-center gap-1.5 text-muted-foreground">
                        <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", PLAN_ACCENTS[i % PLAN_ACCENTS.length].dot)} aria-hidden="true" />
                        {p.label} ({p.totalSeats ?? "—"} seat)
                      </span>
                      <span className="tabular-nums text-foreground">{p.purchasePrice != null ? money(p.purchasePrice) : "—"}</span>
                    </div>
                  ))}
                </div>
              </dl>
            ) : (
              <dl className="space-y-3">
                <Fact label="ยอดรวม" value={costInput.purchasePrice != null ? money(costInput.purchasePrice) : null} />
                <Fact label="ราคาต่อ seat" value={perSeat != null ? money(perSeat) : null} />
                {/* ตัวเลขนี้เคยคำนวณอยู่ในฟอร์มกรอกเท่านั้น กรอกเสร็จก็หายไป ไม่มีที่ไหนแสดงอีก */}
                <Fact label="ค่าใช้จ่ายต่อปี (ประมาณ)" value={yearly != null ? (
                  <span className="font-semibold text-primary">{money(yearly)}{license.billingCycle === "monthly" && <span className="ml-1 text-2xs font-normal text-muted-foreground">(รายเดือน × 12)</span>}</span>
                ) : null} />
                <Fact label="จ่ายครั้งเดียว" value={oneTime != null ? (
                  <span>{money(oneTime)} <span className="text-2xs text-muted-foreground">— ซื้อขาด ไม่นับเป็นค่าใช้จ่ายประจำปี</span></span>
                ) : null} />
              </dl>
            )}
          </Card>

          {/* วันที่ */}
          <Card className="space-y-3 p-5">
            <h3 className="flex items-center gap-1.5 font-manrope text-sm font-semibold"><CalendarClock className="h-4 w-4 text-muted-foreground" aria-hidden="true" /> วันที่</h3>
            <dl className="space-y-3">
              <Fact label="วันที่ซื้อ" value={license.purchaseDate && (
                <span className="inline-flex items-center gap-1.5">
                  <ShoppingCart className="h-3 w-3 text-muted-foreground" aria-hidden="true" />
                  {formatDate(license.purchaseDate)}
                  {daysSincePurchase != null && <span className="text-2xs text-muted-foreground">· ใช้งานมา {daysSincePurchase} วัน</span>}
                </span>
              )} />
              <Fact label="วันหมดอายุ" value={license.expiryDate && (
                <span className={cn("inline-flex items-center gap-1.5",
                  daysToExpiry != null && daysToExpiry < 0 ? "font-semibold text-destructive"
                    : daysToExpiry != null && daysToExpiry <= 90 ? "font-semibold text-warm" : "")}>
                  {formatDate(license.expiryDate)}
                  {daysToExpiry != null && (
                    <span className="text-2xs">{daysToExpiry < 0 ? `· เลยมา ${Math.abs(daysToExpiry)} วัน` : `· เหลือ ${daysToExpiry} วัน`}</span>
                  )}
                </span>
              )} />
            </dl>
          </Card>
        </div>
      </div>
    </PageShell>
  );
}
