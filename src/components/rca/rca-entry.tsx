import Link from "@/components/ui/link";
import { SearchCheck } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { getOperator, hasCap } from "@/lib/actions/_session";
import { listRcaOwners } from "@/lib/rca-query";
import { RCA_STATUS_META } from "@/lib/rca/status";
import { Badge } from "@/components/ui/badge";
import { NewRcaCaseDialog, type RcaPrefill } from "@/components/rca/new-case-dialog";

/**
 * ทางเข้า RCA จากหน้าอื่น (ใบซ่อม/อุปกรณ์/เหตุขัดข้อง) — server component
 * ถ้าเรื่องนี้มี RCA ผูกอยู่แล้วโชว์ลิงก์ไปเรื่องนั้น (กันเปิดซ้ำ) ไม่มีค่อยโชว์ปุ่มเปิดเรื่องใหม่ · ไม่มีสิทธิ์ rca:write = ไม่โชว์อะไรเลย
 * where = เงื่อนไขหาเรื่องที่ผูกอยู่ (เช่น { assetId } / { repairTicketId } / { incidentId })
 * nx = หน้าในธีม nx: เรื่องที่ผูกอยู่และปุ่มเปิดเรื่องเป็น .nxr-btn (สถานะเป็นข้อความกำกับ ไม่ใช้ Badge ของธีมเดิม)
 */
export async function RcaEntry({ where, prefill, className, nx }: {
  where: { assetId?: number; repairTicketId?: number; incidentId?: number };
  prefill: RcaPrefill;
  className?: string;
  nx?: boolean;
}) {
  if (!(await hasCap("rca:update"))) return null;
  const [cases, owners, op] = await Promise.all([
    prisma.rcaCase.findMany({
      where: { deletedAt: null, status: { not: "cancelled" }, ...where },
      select: { caseNo: true, title: true, status: true },
      orderBy: { createdAt: "desc" },
      take: 5,
    }),
    listRcaOwners(),
    getOperator(),
  ]);
  const open = cases.filter((c) => c.status !== "closed");
  const newLabel = cases.length > 0 ? "เปิดเรื่อง RCA ใหม่" : "เปิดเรื่อง RCA (วิเคราะห์สาเหตุราก)";
  if (nx) {
    return (
      <div className={className}>
        {cases.map((c) => (
          <Link key={c.caseNo} href={`/rca/${c.caseNo}`} className="nxr-btn" title={c.title}>
            <SearchCheck aria-hidden="true" /><span translate="no">{c.caseNo}</span><span style={{ fontWeight: 400, opacity: 0.75 }}>{RCA_STATUS_META[c.status].label}</span>
          </Link>
        ))}
        {open.length === 0 && <NewRcaCaseDialog nx owners={owners} meEmail={op.email ?? null} prefill={prefill} label={newLabel} />}
      </div>
    );
  }
  return (
    <div className={className ?? "flex flex-wrap items-center gap-2 text-xs"}>
      <SearchCheck className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
      {cases.map((c) => (
        <Link key={c.caseNo} href={`/rca/${c.caseNo}`} className="tap-target inline-flex items-center gap-1.5 rounded-full border border-border px-2.5 py-1 hover:bg-muted">
          <span className="font-mono">{c.caseNo}</span>
          <Badge variant={RCA_STATUS_META[c.status].badge}>{RCA_STATUS_META[c.status].label}</Badge>
        </Link>
      ))}
      {open.length === 0 && (
        <NewRcaCaseDialog owners={owners} meEmail={op.email ?? null} prefill={prefill} label={newLabel} variant="outline" />
      )}
    </div>
  );
}
