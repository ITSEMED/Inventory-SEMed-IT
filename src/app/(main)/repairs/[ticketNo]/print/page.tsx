import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { DocumentPreview } from "@/components/assets/document-preview";
import { buildApprovalSignature } from "@/lib/document-signature";
import { getSignedUrl } from "@/lib/media";
import { formatDate, formatDateTime, formatCurrency } from "@/lib/utils";
import { REPAIR_TYPE_LABEL } from "@/lib/repair-type";
import { getRepairApprovalThreshold, needsRepairApproval } from "@/lib/repair-approval";
import { COMPONENT_TYPE_LABEL } from "@/lib/asset-component-spec";
import type { FormSpec, FormField, FormSection, FormSignature } from "@/lib/export/form-document";
import { ORG, ORG_NAME } from "@/lib/export/pdf-theme";
import { viewGate } from "@/components/layout/require-view";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "";

export default async function RepairPrintPage({ params }: { params: Promise<{ ticketNo: string }> }) {
  const denied = await viewGate("repair:view");
  if (denied) return denied;
  const { ticketNo } = await params;

  const ticket = await prisma.repairTicket.findUnique({
    where: { ticketNo },
    include: {
      asset: { select: { assetId: true, deviceName: true, brand: true, serialNo: true, category: { select: { nameTh: true } } } },
      // ใบซ่อมระดับชิ้นส่วน (Component Ticket) — ต้องบอกบนกระดาษว่าส่งชิ้นไหนไป ไม่ใช่ปล่อยให้ดูเหมือน
      // ส่งทั้งเครื่อง (ดู CONTEXT.md "Repair Ticket": ใบหนึ่งเล็งที่ทั้งเครื่อง *หรือ* ชิ้นส่วนเดียว)
      assetComponent: { select: { componentType: true, brand: true, model: true, serialNo: true } },
      // อะไหล่ที่เบิกเข้าใบนี้ — ราคาต่อหน่วยเป็น snapshot ณ วันที่เบิก (ดู CONTEXT.md "Parts Cost")
      stockTransactions: {
        where: { txnType: "issue" },
        select: { stockItemId: true, quantity: true, unitPrice: true, partWarrantyEnd: true, stockItem: { select: { name: true, unit: true } } },
        orderBy: { createdAt: "asc" },
      },
      vendor: { select: { name: true } },
      approver: { select: { jobTitle: true, email: true, fullName: true } },
      sourceRequest: { select: { trackToken: true, reporterName: true, reporterSurname: true, department: { select: { name: true } } } },
      handedOverByEmployee: { select: { fullName: true } },
      handedOverDepartment: { select: { name: true } },
    },
  });
  if (!ticket || ticket.deletedAt) notFound();

  // เลขที่เอกสาร = เลขใบซ่อมจริง เลขเดียวทั้งใบ — เดิมใช้ buildDocNo() สร้างเลขรันชุดที่สอง
  // ("RP-20260918-1119") มาแปะหัวกระดาษคู่กับ "RP-2569-0023" ในตาราง ทั้งที่หมายถึงใบเดียวกัน
  // (ดู CONTEXT.md "เลขที่เอกสาร") buildDocNo ยังใช้ได้กับรายงานที่ไม่มีเลขประจำตัวของตัวเอง
  const docNo = ticket.ticketNo;
  const trackUrl = SITE_URL && ticket.sourceRequest?.trackToken ? `${SITE_URL}/track/${ticket.sourceRequest.trackToken}` : null;
  // ใบใหม่ (หลัง migration ผู้ส่งซ่อม) มี handedOverBy* ตรงๆ อยู่แล้วไม่ว่าเปิดตรงหรือแปลงจากคำร้อง —
  // ใบเก่าก่อน migration fallback ไปที่ sourceRequest.reporterName เหมือนเดิม
  const reporterName = ticket.handedOverByEmployee?.fullName || ticket.handedOverByName
    || (ticket.sourceRequest ? [ticket.sourceRequest.reporterName, ticket.sourceRequest.reporterSurname].filter(Boolean).join(" ") : null);
  const handoverDeptName = ticket.handedOverDepartment?.name ?? ticket.sourceRequest?.department?.name ?? null;

  const cost = ticket.cost != null ? Number(ticket.cost) : null;
  const estimatedCost = ticket.estimatedCost != null ? Number(ticket.estimatedCost) : null;
  const closed = ticket.status === "returned";

  // "ร้านที่ซื้อ" ของอะไหล่ผูกกับ *ครั้งที่รับเข้าคลัง* (StockTransaction txnType=receive → vendorId)
  // ไม่ใช่ครั้งที่เบิกออก และระบบไม่ได้ติดตามล็อต → ถ้า item หนึ่งเคยรับเข้าจากหลายร้าน จะตอบไม่ได้ว่า
  // ชิ้นที่เบิกไปมาจากร้านไหน จึงพิมพ์ชื่อร้านเฉพาะตอนที่ไม่กำกวม (รับเข้าจากร้านเดียวตลอด) เท่านั้น
  const partItemIds = [...new Set(ticket.stockTransactions.map((t) => t.stockItemId))];
  const receipts = partItemIds.length
    ? await prisma.stockTransaction.findMany({
        where: { txnType: "receive", stockItemId: { in: partItemIds }, vendorId: { not: null } },
        select: { stockItemId: true, vendor: { select: { name: true } } },
      })
    : [];
  const vendorsByItem = new Map<number, Set<string>>();
  for (const r of receipts) {
    if (!r.vendor?.name) continue;
    if (!vendorsByItem.has(r.stockItemId)) vendorsByItem.set(r.stockItemId, new Set());
    vendorsByItem.get(r.stockItemId)!.add(r.vendor.name);
  }
  const partVendor = (stockItemId: number): string => {
    const names = vendorsByItem.get(stockItemId);
    return names && names.size === 1 ? [...names][0] : "—";
  };

  const threshold = await getRepairApprovalThreshold();
  // วงเงินเช็คจากค่าประมาณการระหว่างใบยังเปิด พอปิดแล้วอิงค่าจริง — เกณฑ์เดียวกับหน้ารายละเอียด
  const overThreshold = needsRepairApproval(closed ? cost : estimatedCost, threshold);

  const [receivedSigUrl, intakeSigUrl, approverSig] = await Promise.all([
    getSignedUrl(ticket.signaturePath),
    getSignedUrl(ticket.intakeSignaturePath),
    // ช่องผู้อนุมัติมีความหมายเฉพาะใบที่เกินวงเงิน — เดิมติดมาทุกใบเป็นช่องเปล่า ทำให้ช่องเซ็นกลายเป็น
    // 4 ช่องแล้วตกเป็นแถว 3+1 (ช่องสุดท้ายโดดเดี่ยวมุมซ้าย) ในใบที่ไม่ต้องอนุมัติเลย
    overThreshold
      ? buildApprovalSignature({
          role: "ผู้อนุมัติค่าซ่อม (เกินวงเงิน)",
          name: ticket.approver?.fullName,
          jobTitle: ticket.approver?.jobTitle,
          email: ticket.approver?.email,
          approvedAt: ticket.approvedAt,
          docNo,
          trackUrl,
        })
      : Promise.resolve(null),
  ]);

  const componentLabel = ticket.assetComponent
    ? [
        COMPONENT_TYPE_LABEL[ticket.assetComponent.componentType] ?? ticket.assetComponent.componentType,
        [ticket.assetComponent.brand, ticket.assetComponent.model].filter(Boolean).join(" ") || null,
        ticket.assetComponent.serialNo ? `S/N ${ticket.assetComponent.serialNo}` : null,
      ].filter(Boolean).join(" · ")
    : null;

  // ช่องที่ "ไม่เกี่ยวกับใบนี้" ตัดออกทั้งแถว ส่วนช่องที่ "ยังไม่ถึงเวลากรอก" เว้นเส้นประให้เขียนด้วยปากกา
  // (blank: true) — เดิมทั้งสองแบบพิมพ์เป็น "-" เหมือนกันหมด แยกความหมายไม่ออก (ดู DESIGN.md §8)
  const detailFields: FormField[] = [
    { label: "อุปกรณ์", value: `${ticket.asset.assetId} · ${ticket.asset.deviceName ?? ticket.asset.brand ?? ticket.asset.category.nameTh}` },
    ticket.asset.serialNo
      ? { label: "Serial No.", value: ticket.asset.serialNo }
      : { label: "Serial No.", blank: true },
    ...(componentLabel ? [{ label: "ชิ้นส่วนที่ส่งซ่อม", value: componentLabel }] : []),
    { label: "ประเภทงาน", value: REPAIR_TYPE_LABEL[ticket.type] },
    { label: "ผู้แจ้ง", value: reporterName || ticket.createdByEmail || "-" },
    { label: "แผนก", value: handoverDeptName ?? "-" },
  ];
  // ซ่อมภายใน = ทีม IT ทำเอง ไม่มีร้าน/ศูนย์ซ่อม (ฟอร์มกรอกก็สลับช่องนี้เป็น "ผู้ซ่อม (IT)" อยู่แล้ว)
  if (ticket.type !== "internal") {
    detailFields.push({ label: "ร้าน/ศูนย์ซ่อม", value: ticket.vendor?.name ?? ticket.vendorName ?? "-" });
  }
  if (ticket.technicianName) detailFields.push({ label: "ช่างผู้ซ่อม", value: ticket.technicianName });
  if (ticket.type === "claim") detailFields.push({ label: "เลขเคลม/RMA", value: ticket.claimRef ?? "-" });
  detailFields.push({ label: "วันที่ส่งซ่อม", value: ticket.sentDate ? formatDate(ticket.sentDate) : "-" });
  detailFields.push(
    ticket.returnedDate
      ? { label: "วันที่รับคืน", value: formatDate(ticket.returnedDate) }
      : { label: "วันที่รับคืน", blank: true },
  );
  // ตั๋วปิดแล้วพิมพ์ค่าจริง — ยังเปิดอยู่พิมพ์ค่าประมาณการแทน (คนละฟิลด์ ดู CONTEXT.md "Estimated Cost vs Actual Cost")
  detailFields.push(
    closed
      ? (cost != null ? { label: "ค่าใช้จ่ายจริง", value: formatCurrency(cost) } : { label: "ค่าใช้จ่ายจริง", blank: true })
      : { label: "ค่าประมาณการ", value: estimatedCost != null ? formatCurrency(estimatedCost) : "-" },
  );

  // ราคาอะไหล่เป็น snapshot ตอนเบิก และเพิ่งเริ่มเก็บเมื่อ 2569-08-29 — รายการที่เบิกก่อนหน้านั้นไม่มี
  // ราคาเลย การพิมพ์ "รวมค่าอะไหล่ ฿0" ในกรณีนั้นคือการบอกตัวเลขที่ไม่จริงบนเอกสาร ISO → พิมพ์ "—" แทน
  const partsPriced = ticket.stockTransactions.some((t) => t.unitPrice != null);
  // 3 ช่องพื้นฐาน (ผู้แจ้ง/ช่าง/ผู้รับคืน) + ช่องผู้อนุมัติเฉพาะใบที่เกินวงเงิน — เกิน 3 ช่องเมื่อไร
  // SignatureRows จะจัดเป็น 2 แถว ซึ่งกินพื้นที่แนวตั้งเพิ่มอีกราวหนึ่งแถว
  const signatureCount = 3 + (approverSig ? 1 : 0);
  const partsTotal = ticket.stockTransactions.reduce(
    (sum, t) => sum + (t.unitPrice != null ? Number(t.unitPrice) : 0) * t.quantity, 0);

  const sections: FormSection[] = [
    { type: "fields", heading: "รายละเอียดงานซ่อม", fields: detailFields },
  ];

  // ตารางอะไหล่โผล่เฉพาะใบที่เบิกจริง — ใบที่ไม่ได้เบิกจะไม่มีหัวข้อว่างเปล่าติดมา
  if (ticket.stockTransactions.length > 0) {
    sections.push({
      type: "table",
      heading: "อะไหล่ที่เบิกใช้",
      // width เป็น "จุด (pt)" ไม่ใช่สัดส่วน — คอลัมน์ที่ไม่ใส่ width จะได้ flex:1 กินที่เหลือ
      // (ใส่เป็นสัดส่วนแบบ 3/1/2 จะได้คอลัมน์กว้าง 3pt แล้วตัวอักษรตัดทีละตัว — เจอจริงตอนทดสอบ)
      columns: [
        { key: "name", label: "รายการ" },
        { key: "qty", label: "จำนวน", width: 52, align: "center" },
        { key: "vendor", label: "ร้านที่ซื้อ", width: 100 },
        { key: "price", label: "ราคา", width: 72, align: "right" },
        { key: "warranty", label: "ประกันถึง", width: 76, align: "center" },
      ],
      rows: [
        ...ticket.stockTransactions.map((t) => ({
          name: t.stockItem.name,
          qty: `${t.quantity} ${t.stockItem.unit ?? ""}`.trim(),
          vendor: partVendor(t.stockItemId),
          price: t.unitPrice != null ? formatCurrency(Number(t.unitPrice) * t.quantity) : "—",
          warranty: t.partWarrantyEnd ? formatDate(t.partWarrantyEnd) : "—",
        })),
        // ช่องว่างต้องเป็นช่องว่างจริง ไม่ใช่ "" — TableCellView แปลงค่า falsy เป็น "-" เสมอ
        // (แถวรวมจะกลายเป็น "- - -" เรียงกันทั้งแถว)
        { name: "รวมค่าอะไหล่", qty: " ", vendor: " ", price: partsPriced ? formatCurrency(partsTotal) : "—", warranty: " " },
      ],
    });
  }

  sections.push({
    type: "fields",
    heading: "อาการ / ผลการซ่อม",
    fields: [{ label: "อาการที่แจ้ง", value: ticket.symptom ?? "-" }],
  });
  // ยังไม่มีผลการซ่อม → เว้นกรอบให้ช่างเขียนหน้างานจริง (เดิมพิมพ์ "-" แล้วเหลือที่ว่างกลางหน้าเปล่า ๆ
  // อีกราวหนึ่งในสี่หน้า)
  // กล่องเขียนมือปรับตามพื้นที่ที่เหลือ — ใบซ่อมควรจบในหน้าเดียวเสมอเท่าที่เป็นไปได้ ไม่งั้นหน้า 2
  // จะมีแต่ช่องเซ็นโดด ๆ (เจอจริงตอนทดสอบทั้งใบที่มีตารางอะไหล่ และใบที่เกินวงเงินซึ่งมีช่องเซ็น 2 แถว)
  // ตัวหักสองตัวนี้คือของที่กินพื้นที่แนวตั้งเพิ่มจากใบพื้นฐาน: ตารางอะไหล่ ~66pt · ช่องเซ็นแถวที่สอง ~66pt
  const writeBoxHeight = Math.max(
    36,
    130 - (ticket.stockTransactions.length > 0 ? 66 : 0) - (signatureCount > 3 ? 66 : 0),
  );
  sections.push(
    ticket.resolution
      ? { type: "text", heading: "ผลการซ่อม / สิ่งที่ทำ", value: ticket.resolution }
      : { type: "box", label: "ผลการซ่อม / สิ่งที่ทำ", height: writeBoxHeight },
  );

  const signatures: FormSignature[] = [
    { role: "ผู้แจ้งซ่อม", nameValue: reporterName ?? undefined, signatureImageUrl: intakeSigUrl ?? undefined },
    { role: "ช่างผู้ปฏิบัติงาน", nameValue: ticket.technicianName ?? undefined },
    ...(approverSig ? [approverSig] : []),
    { role: "ผู้รับคืน", nameValue: ticket.receivedBy ?? undefined, signatureImageUrl: receivedSigUrl ?? undefined },
  ];

  const pdfSpec: FormSpec = {
    org: ORG_NAME,
    subOrg: "ฝ่ายเทคโนโลยีสารสนเทศ",
    title: "ใบงานซ่อม / เคลมอุปกรณ์ IT",
    formCode: docNo,
    date: formatDate(ticket.createdAt),
    logo: true,
    accent: "#C2410C",
    sections,
    signatures,
    footer: `${docNo} · ${ORG} · พิมพ์จากระบบ SEMed Nexus · ออกเมื่อ ${formatDateTime(new Date())}`,
  };

  return (
    <DocumentPreview
      spec={pdfSpec}
      filename={`repair-${ticket.ticketNo}`}
      title="ใบงานซ่อม / เคลมอุปกรณ์ IT"
      subtitle={ticket.ticketNo}
      backFallback={`/repairs/${ticket.ticketNo}`}
    />
  );
}
