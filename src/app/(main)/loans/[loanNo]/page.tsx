import { Breadcrumb } from "@/components/layout/breadcrumb";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Store, User2, Building2, CalendarClock, PackageCheck, Undo2, Copy, Hash, Tag } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { BackButton } from "@/components/assets/back-button";
import { Card } from "@/components/ui/card";
import { getSignedUrls } from "@/lib/media";
import { getOperator } from "@/lib/actions/_session";
import { cn, formatDate, formatDateTime } from "@/lib/utils";
import { Fact, FactGrid, LongTextCard, MetaFooter } from "@/components/repairs/repair-timeline";
import { LoanTracker } from "@/components/loans/loan-tracker";
import { ExtendLoanDialog } from "@/components/loans/extend-loan-dialog";
import { EditLoanDialog } from "@/components/loans/edit-loan-dialog";
import { getDepartments } from "@/lib/lookups";
import { LoanCustodyDialog, type LoanCustodyDialogData } from "@/components/loans/loan-custody-dialog";
import { CopyTrackLinkButton } from "@/components/loans/copy-track-link-button";
import { LoanDetailQuickActions } from "@/components/loans/loan-detail-quick-actions";
// ต้อง import จาก lib โดยตรง — ถ้าดึงผ่าน loans-view.tsx (โมดูล "use client")
// ค่าจะกลายเป็น client reference แล้ว dot ใช้ฝั่ง server ไม่ได้ (หน้าพังทั้งหน้า)
import { LOAN_STATUS_META } from "@/lib/loan-status";
import type { LoanConditionGrade } from "@/lib/actions/loans";
import { CUSTODY_LABELS, type LoanCustodyPhase } from "@/lib/loans/custody-labels";

export const dynamic = "force-dynamic";

const CONDITION_LABEL: Record<LoanConditionGrade, string> = {
  good: "สมบูรณ์", minor_flaw: "มีตำหนิเล็กน้อย", damaged: "ชำรุด",
};

type AccessoryEntry = { name: string; included?: boolean; reason?: string };

function AccessoryList({ items }: { items: unknown }) {
  const list = Array.isArray(items) ? (items as AccessoryEntry[]) : [];
  if (list.length === 0) return <span className="text-xs text-muted-foreground">ไม่มีรายการ</span>;
  return (
    <div className="flex flex-wrap gap-1.5">
      {list.map((a, i) => {
        const missing = a.included === false;
        return (
          <span
            key={`${a.name}-${i}`}
            title={missing && a.reason ? a.reason : undefined}
            className={cn(
              "rounded-lg border px-2 py-1 text-xs",
              missing ? "border-warm/30 bg-warm/10 text-warm line-through" : "border-border bg-foreground/[0.03] text-foreground"
            )}
          >
            {a.name}
          </span>
        );
      })}
    </div>
  );
}

function CustodyBlock({ phase, Icon, at, byName, toName, condition, note, accessories, attachments }: {
  phase: LoanCustodyPhase; Icon: typeof PackageCheck; at: Date | null; byName: string | null; toName: string | null;
  condition: LoanConditionGrade | null; note: string | null; accessories: unknown;
  attachments: { id: number; url: string | null; contentType: string | null; fileName: string | null }[];
}) {
  // คำทุกคำมาจากแหล่งเดียวกับ dialog ที่ใช้กรอก — กรอกคำไหน อ่านคำนั้น
  const L = CUSTODY_LABELS[phase];
  if (!at) {
    return (
      <Card className="p-4">
        <h3 className="flex items-center gap-1.5 text-sm font-semibold text-foreground"><Icon className="h-4 w-4 text-muted-foreground" aria-hidden="true" /> {L.section}</h3>
        <p className="mt-2 text-xs text-muted-foreground">ยังไม่ถึงขั้นตอนนี้</p>
      </Card>
    );
  }
  const missingCount = Array.isArray(accessories) ? (accessories as AccessoryEntry[]).filter((a) => a.included === false).length : 0;
  return (
    <Card className="space-y-3 p-4">
      <div className="flex items-center justify-between">
        <h3 className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
          <Icon className="h-4 w-4 text-primary" aria-hidden="true" /> {L.section}
          {missingCount > 0 && (
            <span className="rounded-full border border-warm/30 bg-warm/10 px-2 py-0.5 text-2xs font-semibold text-warm">
              ของไม่ครบ {missingCount} รายการ
            </span>
          )}
        </h3>
        <span className="text-xs tabular-nums text-muted-foreground">{formatDate(at)}</span>
      </div>
      <FactGrid>
        <Fact Icon={User2} label={L.by} value={byName} />
        <Fact Icon={User2} label={L.to} value={toName} />
        <Fact Icon={PackageCheck} label="สภาพเครื่อง" value={condition ? CONDITION_LABEL[condition] : "-"} />
      </FactGrid>
      <div>
        <p className="mb-1.5 text-xs font-medium text-muted-foreground">{L.accessoriesView}</p>
        <AccessoryList items={accessories} />
      </div>
      {note && <LongTextCard Icon={CalendarClock} title="หมายเหตุ" body={note} emptyText="-" accent="border-l-warm/60" />}
      {attachments.length > 0 && (
        <div>
          <p className="mb-1.5 text-xs font-medium text-muted-foreground">รูปสภาพเครื่อง ({attachments.length})</p>
          <div className="flex flex-wrap gap-2">
            {attachments.map((a) => (
              <a key={a.id} href={a.url ?? "#"} target="_blank" rel="noopener noreferrer" className="block h-16 w-16 overflow-hidden rounded-lg border border-border bg-muted">
                {a.contentType === "application/pdf" || !a.url
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <div className="flex h-full w-full items-center justify-center text-2xs text-muted-foreground">{a.contentType === "application/pdf" ? "PDF" : "ไฟล์"}</div>
                  // eslint-disable-next-line @next/next/no-img-element
                  : <img src={a.url} alt={a.fileName ?? "รูปสภาพเครื่อง"} className="h-full w-full object-cover" />}
              </a>
            ))}
          </div>
        </div>
      )}
    </Card>
  );
}

export default async function LoanDetailPage({ params }: { params: Promise<{ loanNo: string }> }) {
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

  const [signed, operator, departments] = await Promise.all([
    getSignedUrls(loan.attachments.map((a) => a.filePath)),
    getOperator(),
    getDepartments(),
  ]);
  const operatorEmployee = operator.email
    ? await prisma.employee.findUnique({ where: { email: operator.email }, select: { id: true } })
    : null;

  const attachmentsOf = (phase: "handover" | "returned") =>
    loan.attachments.filter((a) => a.phase === phase).map((a) => ({ id: a.id, url: signed[a.filePath] ?? null, contentType: a.contentType, fileName: a.fileName }));

  const borrowerFullName = [loan.borrowerName, loan.borrowerSurname].filter(Boolean).join(" ");
  const assetLabel = loan.asset.deviceName ?? loan.asset.brand ?? "";

  const custodyData: LoanCustodyDialogData = {
    id: loan.id, loanNo: loan.loanNo, assetLabel: `${loan.asset.assetId} · ${assetLabel}`,
    borrowerFullName,
    defaultAccessories: loan.status === "approved"
      ? loan.asset.loanAccessories
      : (Array.isArray(loan.handoverAccessories) ? (loan.handoverAccessories as { name: string }[]).map((a) => a.name) : []),
    attachments: attachmentsOf(loan.status === "approved" ? "handover" : "returned").map((a) => ({ ...a, phase: (loan.status === "approved" ? "handover" : "returned") as "handover" | "returned" })),
  };

  /* ปุ่มที่ทำได้จริงในสถานะปัจจุบัน — ยังไม่มีปุ่ม "ส่งแจ้งเตือนอีกครั้ง" ตามดีไซน์
     เพราะระบบไม่มีช่องทางแจ้งกลับผู้ยืม ใส่ไปก็เป็นปุ่มที่กดแล้วไม่เกิดอะไรขึ้น */
  const loanActions = (
    <>
      <LoanDetailQuickActions loanId={loan.id} status={loan.status} />
      <EditLoanDialog
        loanId={loan.id}
        initial={{
          borrowerName: loan.borrowerName, borrowerSurname: loan.borrowerSurname, borrowerPhone: loan.borrowerPhone,
          departmentId: loan.departmentId, purpose: loan.purpose, note: loan.note,
        }}
        departments={departments}
      />
      {(loan.status === "approved" || loan.status === "picked_up") && (
        <ExtendLoanDialog loanId={loan.id} currentEnd={loan.endDate} />
      )}
      {loan.status === "approved" && (
        <LoanCustodyDialog
          loan={custodyData} phase="handover" currentUser={{ id: operatorEmployee?.id ?? null, fullName: operator.name ?? operator.email ?? "" }}
          trigger={<button className="inline-flex items-center gap-1 rounded-lg border border-warm/30 bg-warm/10 px-3 py-1.5 text-xs font-medium text-warm hover:bg-warm/15"><PackageCheck className="h-3.5 w-3.5" aria-hidden="true" /> บันทึกส่งมอบ</button>}
        />
      )}
      {loan.status === "picked_up" && (
        <LoanCustodyDialog
          loan={custodyData} phase="returned" currentUser={{ id: operatorEmployee?.id ?? null, fullName: operator.name ?? operator.email ?? "" }}
          trigger={<button className="inline-flex items-center gap-1 rounded-lg border border-primary/30 bg-primary/10 px-3 py-1.5 text-xs font-medium text-primary hover:bg-primary/15"><Undo2 className="h-3.5 w-3.5" aria-hidden="true" /> บันทึกรับคืน</button>}
        />
      )}
    </>
  );

  return (
    <PageShell title={`ใบยืม ${loan.loanNo}`} subtitle={assetLabel}>
        <Breadcrumb items={[{ label: "ยืม-คืนอุปกรณ์", href: "/loans" }, { label: loan.loanNo }]} />
        <BackButton fallback="/loans" label="กลับหน้ายืม-คืน" />

        <div className="relative overflow-hidden rounded-2xl border border-border bg-gradient-to-br from-primary/12 via-card to-card p-5">
          <div className="pointer-events-none absolute -right-8 -top-10 h-32 w-32 rounded-full bg-primary/10 blur-3xl" />
          <div className="relative flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-lg tracking-tight text-primary">{loan.loanNo}</span>
                <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-2xs font-semibold ${LOAN_STATUS_META[loan.status].cls}`}>{LOAN_STATUS_META[loan.status].label}</span>
              </div>
              <p className="mt-1.5 text-sm text-foreground">
                <Link href={`/assets/item/${loan.asset.assetId}`} className="font-mono text-primary/90 hover:underline">{loan.asset.assetId}</Link>
                <span className="mx-1.5 text-muted-foreground">·</span>
                <span className="text-muted-foreground">{assetLabel}</span>
              </p>
            </div>
            {/* ปุ่มดำเนินการย้ายไปอยู่ในตัวติดตามสถานะที่เดียว — อยู่ติดกับ "ตอนนี้ถึงไหน" ตรงกว่า */}
            <div className="flex items-center gap-2">
              <Link href={`/loans/${loan.loanNo}/print`} className="rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground hover:bg-foreground/[0.04]">
                🖨️ พิมพ์ใบยืม
              </Link>
              {loan.trackToken && <CopyTrackLinkButton token={loan.trackToken} />}
            </div>
          </div>
        </div>

        <LoanTracker
          loan={{
            status: loan.status,
            createdAt: loan.createdAt.toISOString(),
            approvedAt: loan.approvedAt?.toISOString() ?? null,
            handoverAt: loan.handoverAt?.toISOString() ?? null,
            returnedAt: loan.returnedAt?.toISOString() ?? null,
            startDate: loan.startDate,
            endDate: loan.endDate,
            returnedAtDate: loan.returnedAt,
            extensions: loan.extensions,
          }}
          steps={[
            { at: loan.createdAt, by: borrowerFullName || null },
            { at: loan.approvedAt, by: loan.approvedByName },
            { at: loan.handoverAt, by: loan.handoverToName ?? loan.handoverByName },
            { at: loan.returnedAt, by: loan.returnedByName ?? loan.returnedToName },
          ]}
          actions={loanActions}
        />

        <FactGrid>
          <Fact Icon={User2} label="ผู้ยืม" value={borrowerFullName} />
          <Fact Icon={Building2} label="แผนก" value={loan.department?.name} />
          <Fact Icon={CalendarClock} label="ช่วงที่ขอยืม" value={`${formatDate(loan.startDate)} – ${formatDate(loan.endDate)}`} />
          <Fact Icon={Store} label="เบอร์ติดต่อ" value={loan.borrowerPhone} />
          <Fact Icon={Tag} label="หมวดหมู่" value={loan.asset.category.nameTh} />
          <Fact Icon={Hash} label="Serial No." value={loan.asset.serialNo} />
        </FactGrid>

        <LongTextCard Icon={CalendarClock} title="วัตถุประสงค์การยืม" body={loan.purpose} emptyText="ไม่ได้ระบุ" accent="border-l-primary/60" />

        <div>
          <p className="mb-1.5 text-xs font-medium text-muted-foreground">ของที่ต้องส่งไปด้วย (ค่าตั้งต้นของเครื่อง)</p>
          <AccessoryList items={loan.asset.loanAccessories.map((name) => ({ name }))} />
        </div>

        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          <CustodyBlock phase="handover" Icon={PackageCheck} at={loan.handoverAt} byName={loan.handoverByName} toName={loan.handoverToName} condition={loan.handoverCondition} note={loan.handoverNote} accessories={loan.handoverAccessories} attachments={attachmentsOf("handover")} />
          <CustodyBlock phase="returned" Icon={Undo2} at={loan.returnedAt} byName={loan.returnedByName} toName={loan.returnedToName} condition={loan.returnedCondition} note={loan.returnedNote} accessories={loan.returnedAccessories} attachments={attachmentsOf("returned")} />
        </div>

        <MetaFooter Icon={Copy} name={borrowerFullName} email={loan.createdByEmail} date={loan.createdAt.toISOString()} />
    </PageShell>
  );
}
