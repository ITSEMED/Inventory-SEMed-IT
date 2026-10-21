import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { DocumentPreview } from "@/components/assets/document-preview";
import { buildApprovalSignature } from "@/lib/document-signature";
import { resolveApproverDisplay } from "@/lib/resolve-approver";
import { formatDate, formatDateTime } from "@/lib/utils";
import { PROC_ITEM_TH, type ItemStatus, type IssueMode } from "@/lib/procurement";
import type { FormSpec } from "@/lib/export/form-document";
import { ORG, ORG_NAME } from "@/lib/export/pdf-theme";
import { viewGate } from "@/components/layout/require-view";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "";

export default async function ProcurementPrintPage({ params }: { params: Promise<{ requestNo: string }> }) {
  const denied = await viewGate("procurement:view");
  if (denied) return denied;
  const { requestNo } = await params;

  const request = await prisma.procurementRequest.findUnique({
    where: { requestNo },
    include: {
      department: { select: { name: true } },
      items: { orderBy: { lineNo: "asc" } },
    },
  });
  if (!request || request.deletedAt) notFound();

  // ผู้รับจริงหาได้แค่ 2 ทาง (internal/direct_asset) ที่ createdAssetId ผูกกับ Asset.assignedTo ชัดเจน —
  // customer/consumable ไม่มี FK ย้อนกลับไปยัง StockTransaction ที่บันทึก recipientOrg/employeeId ไว้
  // (createdStockItemId เก็บแค่ "ใช้ StockItem คลังไหน" ไม่ใช่ "ธุรกรรมไหน") จึงยังโชว์ชื่อจริงให้ไม่ได้
  // โดยไม่เดา — โชว์แค่ประเภทไปก่อน ดู procurement-requests.ts:394,462 (createdStockItemId) เทียบกับ
  // stock.ts:138-187 (issueStockToCustomer/issueStock ไม่คืน txn id กลับมาให้ผูกเลย)
  const resolvableAssetIds = request.items
    .filter((it) => (it.issueMode === "internal" || it.issueMode === "direct_asset") && it.createdAssetId != null)
    .map((it) => it.createdAssetId as number);
  const assets = resolvableAssetIds.length
    ? await prisma.asset.findMany({
        where: { id: { in: resolvableAssetIds } },
        select: { id: true, assignedEmployee: { select: { fullName: true } } },
      })
    : [];
  const recipientByAssetId = new Map(assets.map((a) => [a.id, a.assignedEmployee?.fullName ?? null]));

  // เลขที่เอกสาร = เลขประจำตัวของ record เอง เลขเดียวทั้งใบ — เดิมใช้ buildDocNo() สร้างเลขรันชุดที่สอง
  // จากวันเวลา (เช่น "PR-20260918-1119") มาแปะหัวกระดาษ/ท้ายกระดาษ ทั้งที่ในตารางก็พิมพ์เลขจริงอยู่แล้ว
  // คนถือกระดาษจึงเห็นเลขขึ้นต้นเหมือนกันสองชุดในใบเดียว (ดู CONTEXT.md "เลขที่เอกสาร" — แก้ 2569-09-18)
  const docNo = request.requestNo;
  const trackUrl = SITE_URL && request.trackToken ? `${SITE_URL}/track-request/${request.trackToken}` : null;

  // ผู้ลงนามฝั่ง IT: ใช้ผู้ตรวจของชำรุดถ้ามี (ขั้นนี้ใช้บางใบเท่านั้น) ไม่งั้นใช้คนที่กดจ่ายล่าสุด
  // เพราะ "การจ่ายคือการอนุมัติ" (2569-09-23) — เดิมยึด verifiedBy อย่างเดียว ใบที่ไม่ผ่านขั้นตรวจ
  // (ส่วนใหญ่) จึงพิมพ์ออกมาโดยช่องลายเซ็น IT ว่างเปล่า
  const lastIssued = request.items
    .filter((it) => it.issuedAt && it.issuedByEmail)
    .sort((a, b) => b.issuedAt!.getTime() - a.issuedAt!.getTime())[0];
  const signerEmail = request.verifiedByEmail ?? lastIssued?.issuedByEmail ?? null;
  const signedAt = request.verifiedByEmail ? request.verifiedAt : lastIssued?.issuedAt ?? null;
  const signer = await resolveApproverDisplay(signerEmail);
  const approverSig = await buildApprovalSignature({
    role: request.verifiedByEmail ? "ผู้ตรวจสอบ / อนุมัติ (IT)" : "ผู้อนุมัติจ่าย (IT)",
    name: signer.name,
    jobTitle: signer.jobTitle,
    email: signerEmail,
    approvedAt: signedAt,
    docNo,
    trackUrl,
  });

  // สีป้ายสถานะรายการสำหรับ PDF — แปลงมาจาก ITEM_STATUS_CLASS (Tailwind, ใช้บนจอ) เป็น hex ตรง ๆ
  // เก็บไว้ในไฟล์นี้ที่เดียวก่อน (ยังไม่มีฟอร์มอื่นต้องใช้ป้ายสถานะแบบนี้) ค่อยย้ายไปรวมศูนย์ถ้ามีจุดที่ 2
  const ITEM_STATUS_BADGE: Record<ItemStatus, { bg: string; fg: string; border: string }> = {
    pending: { bg: "#e0f2fe", fg: "#0369a1", border: "#bae6fd" },
    awaiting_stock: { bg: "#fef3c7", fg: "#92400e", border: "#fde68a" },
    issued: { bg: "#d1fae5", fg: "#047857", border: "#a7f3d0" },
    cancelled: { bg: "#f3f4f6", fg: "#6b7280", border: "#e5e7eb" },
    rejected: { bg: "#fee2e2", fg: "#b91c1c", border: "#fecaca" },
  };

  const ISSUE_MODE_SHORT: Record<IssueMode, string> = {
    internal: "พนักงาน",
    customer: "ลูกค้า",
    consumable: "สิ้นเปลือง",
    direct_asset: "ครุภัณฑ์ใหม่",
  };

  // ผู้รับต่อรายการ + คีย์เอาไว้เช็คว่า "ทั้งใบมีผู้รับคนเดียวกันไหม" สำหรับช่องเซ็นด้านล่าง
  // resolvableKey ไม่มี = ยังไม่ได้จ่าย (รอดำเนินการ) หรือจ่ายแบบที่หาชื่อจริงไม่ได้ (ลูกค้า/สิ้นเปลือง)
  function resolveRecipient(it: NonNullable<typeof request>["items"][number]): { label: string; resolvableKey: string | null } {
    if (!it.issueMode) return { label: "รอดำเนินการ", resolvableKey: null };
    const mode = it.issueMode as IssueMode;
    if ((mode === "internal" || mode === "direct_asset") && it.createdAssetId != null) {
      const name = recipientByAssetId.get(it.createdAssetId);
      if (name) return { label: name, resolvableKey: `emp:${name}` };
    }
    return { label: "-", resolvableKey: null };
  }

  const itemRows = request.items.map((it, i) => {
    const status = (it.status as ItemStatus) ?? "pending";
    const recipient = resolveRecipient(it);
    return {
      no: String(i + 1),
      item: it.itemDescription,
      qty: String(it.quantity),
      issuedQty: String(it.issuedQty ?? 0),
      mode: it.issueMode ? (ISSUE_MODE_SHORT[it.issueMode as IssueMode] ?? it.issueMode) : "รอดำเนินการ",
      recipient: recipient.label,
      status: { badge: { label: PROC_ITEM_TH[status] ?? status, ...ITEM_STATUS_BADGE[status] } },
    };
  });

  // ช่องเซ็น "ผู้รับของ" ท้ายเอกสาร — ยังไม่มีใครจ่ายเลย = เว้นว่างให้เซ็นสด (พฤติกรรมเดิม)
  // จ่ายแล้วและหาผู้รับได้ตรงกันทุกรายการ = auto-fill ชื่อจริง · ผู้รับต่างกัน/หาไม่ได้บางรายการ = ตัดช่องนี้ทิ้ง
  // (ช่องเซ็นเดียวพูดถึง "ผู้รับของทั้งใบ" ไม่ได้อีกต่อไปเมื่อแต่ละบรรทัดไปคนละทาง — ดูตาราง "ผู้รับ" แทน)
  const issuedItems = request.items.filter((it) => it.issueMode != null);
  const recipientKeys = new Set(issuedItems.map((it) => resolveRecipient(it).resolvableKey));
  const singleRecipientName =
    issuedItems.length > 0 && recipientKeys.size === 1 && !recipientKeys.has(null)
      ? resolveRecipient(issuedItems[0]).label
      : null;

  const pdfSpec: FormSpec = {
    org: ORG_NAME,
    subOrg: "ฝ่ายเทคโนโลยีสารสนเทศ",
    title: "ใบเบิกอุปกรณ์ IT",
    formCode: docNo,
    date: formatDate(request.createdAt),
    logo: true,
    accent: "#1E8A4C",
    sections: [
      {
        type: "fields",
        heading: "รายละเอียดคำขอ",
        fields: [
          { label: "ผู้ขอเบิก", value: request.reporterName },
          { label: "แผนก", value: request.department?.name ?? "-" },
          { label: "เบอร์ติดต่อ", value: request.reporterPhone ?? "-" },
          { label: "ต้องการภายใน", value: request.neededByDate ? formatDate(request.neededByDate) : "-" },
          { label: "เหตุผล/ความจำเป็น", value: request.reason ?? "-" },
        ],
      },
      {
        type: "table",
        heading: `รายการที่ขอเบิก (${request.items.length})`,
        columns: [
          { key: "no", label: "ลำดับ", width: 26, align: "center" },
          { key: "item", label: "รายการอุปกรณ์" },
          { key: "qty", label: "จำนวน", width: 36, align: "center" },
          { key: "issuedQty", label: "ออกแล้ว", width: 36, align: "center" },
          { key: "mode", label: "ประเภท", width: 56, align: "center" },
          { key: "recipient", label: "ผู้รับ", width: 84, align: "center" },
          { key: "status", label: "สถานะ", width: 76, align: "center" },
        ],
        rows: itemRows.length
          ? itemRows
          : [{ no: "-", item: "-", qty: "-", issuedQty: "-", mode: "-", recipient: "-", status: "-" }],
      },
    ],
    signatures: [
      { role: "ผู้ขอเบิก", nameValue: request.reporterName, lines: [{ label: "แผนก", value: request.department?.name ?? undefined }] },
      approverSig,
      ...(issuedItems.length === 0 ? [{ role: "ผู้รับของ" }] : singleRecipientName ? [{ role: "ผู้รับของ", nameValue: singleRecipientName }] : []),
    ],
    footer: `${docNo} · ${ORG} · พิมพ์จากระบบ SEMed Nexus · ออกเมื่อ ${formatDateTime(new Date())}`,
  };

  return (
    <DocumentPreview
      spec={pdfSpec}
      filename={`procurement-${request.requestNo}`}
      title="ใบเบิกอุปกรณ์ IT"
      subtitle={request.requestNo}
      backFallback={`/procurement/${request.requestNo}`}
    />
  );
}
