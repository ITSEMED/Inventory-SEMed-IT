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
import { groupLicensePlans } from "@/lib/software/license-view.pure";
import { entitledWithAddons, toAddonRow } from "@/lib/software/addons.pure";
import { SoftwareComplianceNxView, type ComplianceRow } from "@/components/software/software-compliance-nx-view";
import { getOperator } from "@/lib/actions/_session";
import { viewGate } from "@/components/layout/require-view";
import { getPolicy } from "@/lib/policy/policy-server";

/** คอลัมน์ @db.Date เก็บเป็นเที่ยงคืน UTC ของวันนั้น — ตัดเอาส่วนวันที่ตรง ๆ ได้ (ไม่ใช่การหา "วันนี้") */
const dateISO = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

export default async function SoftwareCompliancePage() {
  const policy = await getPolicy();
  const denied = await viewGate("software:view");
  if (denied) return denied;
  const op = await getOperator();
  const [licenses, consumersFor] = await Promise.all([
    prisma.softwareLicense.findMany({
      where: { deletedAt: null },
      include: { registerEntry: { select: { registrationNo: true } }, _count: { select: { keys: true } }, addons: true },
      orderBy: { softwareName: "asc" },
    }),
    // สูตรนับ seat อยู่ที่ lib/software/seat-usage.ts แหล่งเดียว — หน้าทะเบียนและหน้ารายละเอียดใช้ตัวเดียวกัน
    loadSeatConsumers(),
  ]);

  // ใบสิทธิ์ = ใบแม่ + แผนย่อย (ชุดเดียวกับหน้า /software) · ใบที่ยกเลิกการใช้งานแล้วไม่อยู่ในขอบเขตของรายงาน
  const todayISO = todayISOInThailand();
  const groups = groupLicensePlans(licenses);
  const active = groups.filter((g) => g.parent.cancelledAt == null);
  const signed = await getSignedUrls(active.map((g) => g.parent.logoUrl).filter((v): v is string => !!v));

  const rows: ComplianceRow[] = active.map(({ parent, children }) => {
    const members = [parent, ...children];
    const multi = children.length > 0;
    return {
      id: parent.id,
      cancelled: false,
      startISO: dateISO(parent.purchaseDate),
      endISO: dateISO(parent.expiryDate),
      daysToExpiry: daysUntil(parent.expiryDate),
      expiringWindowDays: policy.alertWindows.license,
      plans: members.map((m) => ({
        id: m.id,
        name: multi ? m.version?.trim() || (m.id === parent.id ? "แผนหลัก" : `แผน #${m.id}`) : "ที่นั่ง",
        used: consumersFor(m.id, m.seatSource).length,
        // รวมที่นั่งจากแพ็กเสริมที่ยังมีผล (lib/software/addons.pure.ts)
        total: entitledWithAddons(m.totalSeats, dateISO(m.expiryDate), m.addons.map(toAddonRow), todayISO),
        perSeatYear: null,
      })),
      yearly: null,
      name: parent.softwareName ?? `#${parent.id}`,
      endLabel: parent.expiryDate ? formatDate(parent.expiryDate) : null,
      hasContract: members.some((m) => m.contractId != null),
      // คีย์แบบเก่าที่เก็บในตัวลิขสิทธิ์มักเป็นคีย์เดียวกับในคลังคีย์ — นับเฉพาะเมื่อคลังคีย์ว่าง ไม่บวกซ้ำ
      keyCount: members.reduce((s, m) => s + m._count.keys, 0) || (members.some((m) => !!m.licenseKey) ? 1 : 0),
      isoNo: members.map((m) => m.registerEntry?.registrationNo).find((v) => !!v) ?? null,
      logoUrl: parent.logoUrl ? signed[parent.logoUrl] ?? null : null,
      kindLabel: [parent.publisher, parent.licenseType, parent.billingCycle ? BILLING_CYCLE_TH[parent.billingCycle] ?? parent.billingCycle : null].filter(Boolean).join(" · "),
    };
  });

  // ฐานที่ใช้นับที่นั่งของใบในรายงาน — พิมพ์ท้ายตารางให้ผู้ตรวจรู้ว่าตัวเลข "ที่ใช้" มาจากไหน
  const seatBases = [...new Set(active.flatMap((g) => [g.parent, ...g.children]).map((m) => (m.seatSource ? SEAT_SOURCE_LABEL[m.seatSource] : null)).filter((v): v is string => !!v))]
    .map((s) => s.replace(/^นับจาก/, ""));

  return (
    <PageShell subnav={<SoftwareSubnav />} title="รายงานตรวจลิขสิทธิ์ซอฟต์แวร์" subtitle="สำหรับตรวจสอบ Software Audit / ISO 9001">
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <SoftwareComplianceNxView
            rows={rows}
            cancelledCount={groups.length - active.length}
            seatBases={seatBases}
            // "วันนี้" คิดฝั่ง server ตามเวลาไทย แล้วส่งลง client (ห้ามใช้เวลาของเบราว์เซอร์ตอน render)
            asOfLabel={formatDate(new Date())}
            todayISO={todayISO}
            preparedBy={op.name ? { name: op.name, jobTitle: op.jobTitle } : undefined}
          />
        </div>
      </div>
    </PageShell>
  );
}
