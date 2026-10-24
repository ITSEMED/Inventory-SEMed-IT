import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { LoanSubnav } from "@/components/layout/module-subnavs";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { getSignedUrls } from "@/lib/media";
import { getOperator } from "@/lib/actions/_session";
import { formatDate, formatDateTime, todayISOInThailand } from "@/lib/utils";
import { upcomingBookings } from "@/lib/loans/booking-ranges.pure";
import { getDepartments } from "@/lib/lookups";
import { LOAN_STATUS_META } from "@/lib/loan-status";
import { loanProgress } from "@/lib/loan-progress";
import { formatTrackToken } from "@/lib/track-token";
import { accessoryRows, parseAccessories } from "@/lib/loans/loan-view.pure";
import type { LoanCustodyDialogData } from "@/components/loans/loan-custody-dialog";
import { LoanDetailNxView, type LoanCustodyRecord, type LoanDetailData } from "@/components/loans/loan-detail-nx-view";
import { viewGate } from "@/components/layout/require-view";

export const dynamic = "force-dynamic";

export default async function LoanDetailPage({ params }: { params: Promise<{ loanNo: string }> }) {
  const denied = await viewGate("asset:view");
  if (denied) return denied;
  const { loanNo } = await params;

  const loan = await prisma.assetLoan.findUnique({
    where: { loanNo },
    include: {
      asset: { select: { assetId: true, deviceName: true, brand: true, loanAccessories: true, serialNo: true, category: { select: { nameTh: true } } } },
      department: { select: { name: true } },
      attachments: { orderBy: { createdAt: "desc" } },
      extensions: { orderBy: { createdAt: "asc" } },
    },
  });
  if (!loan) notFound();

  const [signed, operator, departments, otherLoans] = await Promise.all([
    getSignedUrls(loan.attachments.map((a) => a.filePath)),
    getOperator(),
    getDepartments(),
    // คิวอื่นของเครื่องเดียวกัน — หน้าต่างต่ออายุปิดวันที่ชน (สถานะชุดเดียวกับที่ assetHasLoanConflict ใช้)
    prisma.assetLoan.findMany({
      where: { assetId: loan.assetId, id: { not: loan.id }, status: { in: ["requested", "approved", "picked_up"] } },
      select: { startDate: true, endDate: true },
    }),
  ]);
  const operatorEmployee = operator.email
    ? await prisma.employee.findUnique({ where: { email: operator.email }, select: { id: true } })
    : null;

  const attachmentsOf = (phase: "handover" | "returned") =>
    loan.attachments.filter((a) => a.phase === phase).map((a) => ({ id: a.id, url: signed[a.filePath] ?? null, contentType: a.contentType, fileName: a.fileName }));

  const borrowerFullName = [loan.borrowerName, loan.borrowerSurname].filter(Boolean).join(" ");
  const assetLabel = loan.asset.deviceName ?? loan.asset.brand ?? loan.asset.assetId;
  const handoverList = parseAccessories(loan.handoverAccessories);

  // ตัวเลขเวลาทั้งหมดคิดฝั่ง server ครั้งเดียว (lib/loan-progress.ts — มีเทสต์) แล้วส่งเป็นข้อความลง client
  const p = loanProgress({ startDate: loan.startDate, endDate: loan.endDate, status: loan.status, returnedAt: loan.returnedAt, now: new Date(), inclusive: true });
  const headline =
    p.tone === "overdue" ? `เกินกำหนดคืน ${p.daysOverdue} วัน`
    : p.tone === "due-soon" ? (p.daysLeft === 0 ? "ครบกำหนดคืนวันนี้" : `ใกล้ถึงกำหนด — เหลืออีก ${p.daysLeft} วัน`)
    : p.tone === "ok" ? `อยู่ในกำหนด — เหลืออีก ${p.daysLeft} วัน`
    : p.tone === "returned-late" ? `คืนแล้ว แต่ช้ากว่ากำหนด ${p.lateDays} วัน`
    : p.tone === "returned" ? "คืนเรียบร้อยตามกำหนด"
    : p.tone === "cancelled" ? "ใบยืมนี้ถูกยกเลิก"
    : loan.status === "requested" ? "รอ IT ตรวจและอนุมัติ"
    : "ยังไม่ได้ส่งมอบเครื่อง — ยังไม่เริ่มนับเวลายืม";
  // ⚠️ ระบบยังไม่มีบันทึกว่า "แจ้งเตือนผู้ยืมไปกี่ครั้ง" (ไม่มีตารางรองรับ) จึงไม่เขียนตัวเลขนั้น
  const hint =
    p.tone === "overdue" ? "อยู่ในสรุปแจ้งเตือนรายวันของทีม IT แล้ว"
    : p.tone === "ok" || p.tone === "due-soon" ? "ระบบจะแจ้งเตือนทีม IT เมื่อเลยกำหนดคืน"
    : null;
  const tone: LoanDetailData["tone"] =
    p.tone === "overdue" ? "crit" : p.tone === "due-soon" || p.tone === "returned-late" ? "warn"
    : p.tone === "ok" || p.tone === "returned" ? "ok" : p.tone === "cancelled" ? "dead" : "";
  const bar: LoanDetailData["bar"] = p.showBar ? {
    pct: p.pct, overflowPct: p.overflowPct,
    main: `${p.tone === "returned" || p.tone === "returned-late" ? "ใช้จริง " : ""}${p.elapsedDays} วัน จากกำหนด ${p.totalDays} วัน`,
    sub: p.tone === "overdue" ? `เกิน ${p.daysOverdue} วัน`
      : p.tone === "returned-late" ? `ช้ากว่ากำหนด ${p.lateDays} วัน`
      : p.tone === "returned" ? `รับคืน ${loan.returnedAt ? formatDate(loan.returnedAt) : "ไม่ได้บันทึกวัน"}`
      : `เหลือ ${p.daysLeft} วัน`,
  } : null;

  const cancelled = loan.status === "cancelled";
  const reached = { requested: 0, approved: 1, picked_up: 2, returned: 3, cancelled: 0 }[loan.status];
  /** ขั้นที่ผ่านแล้ว = done · ขั้นถัดไป = next · ใบที่ยกเลิกไม่มีขั้นถัดไป */
  const stateOf = (i: number): "done" | "next" | "todo" => (i <= reached ? "done" : !cancelled && i === reached + 1 ? "next" : "todo");
  const doneTime = (d: Date | null, withTime: boolean) => (d ? (withTime ? formatDateTime(d) : formatDate(d)) : "ไม่ได้บันทึกเวลา");

  const toRecord = (phase: "handover" | "returned"): LoanCustodyRecord | null => {
    const at = phase === "handover" ? loan.handoverAt : loan.returnedAt;
    if (!at) return null;
    return phase === "handover"
      ? { date: formatDate(at), byName: loan.handoverByName, toName: loan.handoverToName, condition: loan.handoverCondition, note: loan.handoverNote, signed: !!loan.handoverSignaturePath, attachments: attachmentsOf("handover") }
      : { date: formatDate(at), byName: loan.returnedByName, toName: loan.returnedToName, condition: loan.returnedCondition, note: loan.returnedNote, signed: !!loan.returnedSignaturePath, attachments: attachmentsOf("returned") };
  };
  const handover = toRecord("handover"), returned = toRecord("returned");

  const data: LoanDetailData = {
    id: loan.id, loanNo: loan.loanNo, status: loan.status,
    statusLabel: p.tone === "overdue" ? "กำลังยืม · เกินกำหนด" : LOAN_STATUS_META[loan.status].label,
    tone, headline, hint,
    dueText: formatDate(loan.endDate), dueOverdue: p.tone === "overdue",
    rangeText: `${formatDate(loan.startDate)} – ${formatDate(loan.endDate)}`,
    bar,
    borrowerFullName, borrowerName: loan.borrowerName, borrowerSurname: loan.borrowerSurname, borrowerPhone: loan.borrowerPhone,
    departmentId: loan.departmentId, departmentName: loan.department?.name ?? null,
    purpose: loan.purpose, note: loan.note,
    sourceText: loan.createdByEmail ? `IT คีย์เอง · ${loan.createdByEmail}` : `ฟอร์มพนักงาน${loan.signaturePath ? " · เซ็นชื่อตอนขอแล้ว" : ""}`,
    startISO: loan.startDate.toISOString().slice(0, 10),
    endISO: loan.endDate.toISOString().slice(0, 10),
    otherBookings: upcomingBookings(otherLoans, todayISOInThailand()),
    trackToken: loan.trackToken, trackCode: loan.trackToken ? formatTrackToken(loan.trackToken) : null,
    asset: { assetId: loan.asset.assetId, name: assetLabel, category: loan.asset.category.nameTh, serialNo: loan.asset.serialNo, baseAccessories: loan.asset.loanAccessories },
    steps: {
      requested: { time: formatDateTime(loan.createdAt), by: borrowerFullName || null },
      approved: {
        state: stateOf(1), by: loan.approvedByName,
        time: stateOf(1) === "done" ? doneTime(loan.approvedAt, true) : stateOf(1) === "next" ? "รอ IT ตรวจ" : "ไม่ได้ทำ",
      },
      handover: {
        state: stateOf(2),
        time: stateOf(2) === "done" ? doneTime(loan.handoverAt, false) : cancelled ? "ไม่ได้ทำ" : `นัดรับ ${formatDate(loan.startDate)}`,
      },
      returned: {
        state: stateOf(3), alert: p.tone === "overdue",
        time: stateOf(3) === "done" ? doneTime(loan.returnedAt, false) : cancelled ? "ไม่ได้ทำ" : p.tone === "overdue" ? `เลยกำหนด ${p.daysOverdue} วัน` : `คาด ${formatDate(loan.endDate)}`,
      },
    },
    extensions: loan.extensions.map((e) => ({ from: formatDate(e.previousEnd), to: formatDate(e.newEnd), reason: e.reason, by: e.extendedByEmail })),
    handover, returned,
    accessories: handover ? accessoryRows(handoverList, returned ? parseAccessories(loan.returnedAccessories) : null) : [],
  };

  // แบบบันทึกของขั้นถัดไป: รออนุมัติ→ไม่มี · อนุมัติแล้ว→ส่งมอบ (ของตั้งต้นจากตัวเครื่อง) · กำลังยืม→รับคืน (ของที่บันทึกตอนส่งมอบ)
  const nextPhase = loan.status === "approved" ? "handover" : loan.status === "picked_up" ? "returned" : null;
  const custody: LoanCustodyDialogData | null = nextPhase ? {
    id: loan.id, loanNo: loan.loanNo, assetLabel: `${loan.asset.assetId} · ${assetLabel}`, borrowerFullName,
    defaultAccessories: nextPhase === "handover" ? loan.asset.loanAccessories : handoverList.map((a) => a.name),
    attachments: attachmentsOf(nextPhase).map((a) => ({ ...a, phase: nextPhase })),
  } : null;

  return (
    <PageShell subnav={<LoanSubnav />} title={`ใบยืม ${loan.loanNo}`} subtitle={assetLabel}>
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <LoanDetailNxView
            loan={data} custody={custody} departments={departments}
            currentUser={{ id: operatorEmployee?.id ?? null, fullName: operator.name ?? operator.email ?? "" }}
          />
        </div>
      </div>
    </PageShell>
  );
}
