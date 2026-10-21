import { daysUntil, todayISOInThailand, TH_TIME_ZONE } from "@/lib/utils";
import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { LoanSubnav } from "@/components/layout/module-subnavs";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { getLoanableAssetsWithBookings } from "@/lib/queries/loan-conflicts";
import { LoansNxView, type LoanDeviceRow, type LoanDoneRow, type LoanQueueRow } from "@/components/loans/loans-nx-view";
import type { OpenLoanStatus } from "@/lib/loans/loan-view.pure";
import { getSignedUrls } from "@/lib/media";
import { getOperator } from "@/lib/actions/_session";
import { loanDeviceLabel, loanDeviceIconKey } from "@/lib/utils/loan-device-label";
import type { LoanableAsset } from "@/app/loan-request/loan-device-picker";
import { viewGate } from "@/components/layout/require-view";

export const dynamic = "force-dynamic";

/** คอลัมน์ `@db.Date` อ่านกลับมาเป็นเที่ยงคืน UTC ของวันนั้น — ตัดเป็น yyyy-mm-dd ได้ตรง ๆ */
const dateOnly = (d: Date) => d.toISOString().slice(0, 10);

const CONDITION_TEXT = { good: "สมบูรณ์", minor_flaw: "มีตำหนิเล็กน้อย", damaged: "ชำรุด" } as const;

export default async function LoansPage() {
  const denied = await viewGate("asset:view");
  if (denied) return denied;
  const [loans, closed, assets, departments, operator] = await Promise.all([
    prisma.assetLoan.findMany({
      where: { status: { in: ["requested", "approved", "picked_up"] } },
      include: {
        asset: { select: { id: true, assetId: true, deviceName: true, brand: true, loanAccessories: true } },
        department: { select: { name: true } },
        attachments: { orderBy: { createdAt: "desc" } },
      },
      orderBy: { startDate: "asc" },
    }),
    // "คืนล่าสุด" — ประวัติเต็มอยู่ที่ /loans/history
    prisma.assetLoan.findMany({
      where: { status: { in: ["returned", "cancelled"] } },
      select: {
        loanNo: true, status: true, borrowerName: true, borrowerSurname: true, startDate: true, endDate: true,
        returnedCondition: true, returnedAccessories: true,
        asset: { select: { assetId: true, deviceName: true, brand: true } },
      },
      orderBy: { updatedAt: "desc" },
      take: 5,
    }),
    getLoanableAssetsWithBookings(),
    prisma.department.findMany({ where: { deletedAt: null }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    getOperator(),
  ]);

  // ไม่ขึ้นต่อกันเอง (คนละ input) — ยิงคู่ขนาน
  const [operatorEmployee, signed, assetImageSigned] = await Promise.all([
    operator.email
      ? prisma.employee.findUnique({ where: { email: operator.email }, select: { id: true } })
      : Promise.resolve(null),
    getSignedUrls(loans.flatMap((l) => l.attachments.map((a) => a.filePath))),
    getSignedUrls(assets.map((a) => a.imagePath).filter((p): p is string => !!p)),
  ]);

  // ฟอร์ม "สร้างรายการยืม" ใช้ตัวเลือกอุปกรณ์แบบเดียวกับฟอร์มสาธารณะ /loan-request — แปลงข้อมูลด้วยฟังก์ชันเดียวกับ loan-request/page.tsx
  const loanableAssets: LoanableAsset[] = assets.map((a) => ({
    id: a.id,
    assetId: a.assetId,
    label: loanDeviceLabel(a),
    deviceName: a.deviceName,
    sublabel: a.sublabel,
    iconKey: loanDeviceIconKey(a),
    imageUrl: a.imagePath ? (assetImageSigned[a.imagePath] ?? null) : null,
    bookedUntil: a.bookedUntil,
    bookedPurpose: a.bookedPurpose,
  }));

  // เครื่องในตารางจอง = เครื่องที่เปิดให้ยืมและยังใช้งานได้ (ชุดเดียวกับที่ฟอร์มให้เลือก)
  const devices: LoanDeviceRow[] = assets.map((a) => ({
    id: a.id,
    assetId: a.assetId,
    name: a.deviceName ?? loanDeviceLabel(a),
    sublabel: [a.assetId, loanDeviceLabel(a), a.sublabel].filter(Boolean).join(" · "),
  }));

  const groupSize = new Map<string, number>();
  for (const l of loans) if (l.requestGroupToken) groupSize.set(l.requestGroupToken, (groupSize.get(l.requestGroupToken) ?? 0) + 1);

  const rows: LoanQueueRow[] = loans.map((l) => {
    const ago = -(daysUntil(l.createdAt) ?? 0);
    return {
      id: l.id, loanNo: l.loanNo, status: l.status as OpenLoanStatus,
      assetDbId: l.asset.id, assetId: l.asset.assetId, deviceLabel: l.asset.deviceName ?? l.asset.brand ?? l.asset.assetId,
      borrowerFullName: [l.borrowerName, l.borrowerSurname].filter(Boolean).join(" "),
      borrowerName: l.borrowerName, borrowerSurname: l.borrowerSurname, borrowerPhone: l.borrowerPhone,
      departmentId: l.departmentId, departmentName: l.department?.name ?? null,
      purpose: l.purpose, note: l.note, start: dateOnly(l.startDate), end: dateOnly(l.endDate),
      requestedAgo: ago <= 0 ? "วันนี้" : ago === 1 ? "เมื่อวาน" : `${ago} วันที่แล้ว`,
      fromForm: !l.createdByEmail,
      groupSize: l.requestGroupToken ? (groupSize.get(l.requestGroupToken) ?? 1) : 1,
      trackToken: l.trackToken,
      assetLoanAccessories: l.asset.loanAccessories,
      handoverAccessories: Array.isArray(l.handoverAccessories) ? (l.handoverAccessories as { name: string; included: boolean }[]).map((a) => a.name) : [],
      attachments: l.attachments.map((a) => ({ id: a.id, phase: a.phase, fileName: a.fileName, contentType: a.contentType, url: signed[a.filePath] ?? null })),
    };
  });

  const done: LoanDoneRow[] = closed.map((l) => {
    const missing = Array.isArray(l.returnedAccessories) && (l.returnedAccessories as { included?: boolean }[]).some((a) => a.included === false);
    const cancelled = l.status === "cancelled";
    return {
      loanNo: l.loanNo,
      borrowerFullName: [l.borrowerName, l.borrowerSurname].filter(Boolean).join(" "),
      device: [l.asset.deviceName ?? l.asset.brand, l.asset.assetId].filter(Boolean).join(" · "),
      start: dateOnly(l.startDate), end: dateOnly(l.endDate),
      result: cancelled ? "ยกเลิก" : ["คืนแล้ว", l.returnedCondition ? CONDITION_TEXT[l.returnedCondition] : null, missing ? "ของไม่ครบ" : null].filter(Boolean).join(" · "),
      tone: cancelled ? "plain" : l.returnedCondition === "damaged" ? "crit" : l.returnedCondition === "minor_flaw" || missing ? "warn" : "ok",
    };
  });

  const todayLabel = new Date().toLocaleDateString("th-TH", { weekday: "long", day: "numeric", month: "short", year: "numeric", timeZone: TH_TIME_ZONE });

  return (
    <PageShell subnav={<LoanSubnav />} title="ยืม-คืนอุปกรณ์ชั่วคราว" subtitle="คิวงานวันนี้ — อนุมัติ ส่งมอบ ทวงคืน">
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <LoansNxView
            loans={rows} devices={devices} done={done}
            today={todayISOInThailand()} todayLabel={todayLabel}
            publicFormUrl={`${process.env.NEXT_PUBLIC_SITE_URL ?? ""}/loan-request`}
            loanableAssets={loanableAssets} departments={departments}
            currentUser={{ id: operatorEmployee?.id ?? null, fullName: operator.name ?? operator.email ?? "" }}
          />
        </div>
      </div>
    </PageShell>
  );
}
