import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { getSignedUrls } from "@/lib/media";
import { formatCurrency, formatDate, formatDateTime, TH_TIME_ZONE } from "@/lib/utils";
import { REPAIR_TYPE_LABEL } from "@/lib/repair-type";
import { REPAIR_OUTCOME_LABEL } from "@/lib/repair-outcome";
import { CLAIM_OUTCOME_LABEL } from "@/lib/claim-outcome";
import { WIPE_METHOD_LABEL } from "@/lib/wipe-method";
import { isOpenRepairStatus, REPAIR_STATUS_LABEL } from "@/lib/repair-status";
import { WAITING_PARTS_LONG_DAYS } from "@/lib/alerts";
import { RcaEntry } from "@/components/rca/rca-entry";
import { RepairTicketNxView, type RepairTicketViewData, type TicketFact, type TicketHistory } from "@/components/repairs/repair-ticket-nx-view";
import { getOperator, hasCap } from "@/lib/actions/_session";
import { getRepairApprovalThreshold, needsRepairApproval } from "@/lib/repair-approval";
import { getNameMap } from "@/lib/user-names.server";
import { resolveName } from "@/lib/user-names";
import { humanizeRepairAuditSummary, auditActorName } from "@/lib/repair-audit-summary";
import { getAssetRepairHistoryRows } from "@/lib/queries/asset-repair-cost";
import { COMPONENT_TYPE_LABEL } from "@/lib/asset-component-spec";
import { groupRepairAudit, repairRailSteps, repairTicketHero } from "@/lib/repair-ticket-view";
import { nxFontVars } from "@/styles/nx-fonts";
import { NxFx } from "@/components/nx/nx-fx";
import { viewGate } from "@/components/layout/require-view";

export const dynamic = "force-dynamic";

const COMPONENT_TH = COMPONENT_TYPE_LABEL;
// รางขั้นมีที่แคบ (4 ขั้นในการ์ดเดียว บนมือถือขั้นละ ~68px) — ใช้วันที่แบบสั้นไม่มีปี ปีอยู่ในแถวข้อมูลข้างตัวเลขใหญ่แล้ว
const railDate = (d: Date) => d.toLocaleDateString("th-TH", { day: "numeric", month: "short", timeZone: TH_TIME_ZONE });
const railDateTime = (d: Date) => d.toLocaleString("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: TH_TIME_ZONE });

export default async function RepairTicketPage({ params }: { params: Promise<{ ticketNo: string }> }) {
  const denied = await viewGate("repair:view");
  if (denied) return denied;
  const { ticketNo } = await params;

  const ticket = await prisma.repairTicket.findUnique({
    where: { ticketNo },
    include: {
      asset: {
        select: {
          id: true, assetId: true, deviceName: true, brand: true, serialNo: true,
          category: { select: { code: true, nameTh: true } },
          assignedEmployee: { select: { fullName: true } },
          networkDetails: { select: { ipAddress: true } },
        },
      },
      // ผู้ติดต่อของร้าน (VendorContact — Vendor.contact/phone เดิม deprecated แล้ว) ดึงมาด้วย
      // เพื่อให้โทรตามของจากหน้านี้ได้เลย ไม่ต้องเปิด /vendors/[vendorId] อีกแท็บ
      vendor: { select: { name: true, contacts: { orderBy: [{ isPrimary: "desc" }, { id: "asc" }], take: 1, select: { name: true, phone: true } } } },
      approver: { select: { fullName: true } },
      attachments: true,
      comments: { orderBy: { createdAt: "desc" } },
      // เฉพาะรายการเบิกที่ยังมีผล — รายการที่ยกเลิกแล้วคงแถวไว้ในสมุดของคลัง (issue_cancelled) แต่ไม่ใช่อะไหล่ของใบนี้แล้ว
      stockTransactions: { where: { txnType: "issue" }, include: { stockItem: { select: { name: true, unit: true } } }, orderBy: { createdAt: "desc" } },
      assetComponent: { select: { componentType: true, brand: true, model: true, serialNo: true, status: true } },
      // คำร้องต้นทาง — จากใบซ่อมต้องกลับไปหาผู้แจ้ง/แผนกได้
      sourceRequest: {
        select: {
          id: true, requestNo: true, trackToken: true, location: true,
          reporterName: true, reporterSurname: true,
          department: { select: { name: true } },
        },
      },
      handedOverByEmployee: { select: { fullName: true } },
      handedOverDepartment: { select: { name: true } },
    },
  });
  // ใบที่ถูก soft-delete ต้องเปิดไม่ได้ (เหมือน maintenance/procurement)
  if (!ticket || ticket.deletedAt) notFound();

  const isOpen = isOpenRepairStatus(ticket.status);
  const isComponentTicket = ticket.assetComponentId != null;

  const [signed, auditLog, employees, operator, canApprove, canEdit, hasRca, threshold, nameMap, departments, repairHistoryRows, sentMachine] = await Promise.all([
    // ลายเซ็นผู้รับคืนอยู่ใน bucket เดียวกับไฟล์แนบ — เซ็นครั้งเดียวพร้อมกันไม่ต้องยิงเพิ่ม
    getSignedUrls([...ticket.attachments.map((a) => a.filePath), ...(ticket.signaturePath ? [ticket.signaturePath] : [])]),
    // เฉพาะคอลัมน์ที่ groupRepairAudit ใช้ (ไม่ลาก before/after JSON ทั้งก้อน) + เพดานแถว กันใบที่ถูกแก้ซ้ำนับพันครั้ง
    prisma.auditLog.findMany({
      where: { entity: "repair", entityRef: ticketNo },
      orderBy: { createdAt: "desc" },
      take: 200,
      select: { id: true, action: true, summary: true, byEmail: true, createdAt: true },
    }),
    prisma.employee.findMany({
      where: { isActive: true, department: { OR: [{ code: { startsWith: "10" } }, { code: { startsWith: "50" } }] } },
      select: { fullName: true },
      orderBy: { fullName: "asc" },
    }),
    getOperator(),
    hasCap("repair:approve"),
    hasCap("repair:update"),
    hasCap("rca:update"),
    getRepairApprovalThreshold(),
    getNameMap([ticket.createdByEmail]),
    // ให้เลือก "แผนก" เฉยๆ ตอนรับคืนจากซ่อมได้ — ของกลางที่ไม่สังกัดใครสักคน (เช่น ปริ้นเตอร์ใช้ร่วมกัน)
    prisma.department.findMany({ where: { deletedAt: null }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    // ประวัติซ่อมของเครื่องนี้ (รวมใบนี้เอง) — where-clause เดียวกับที่หน้าอุปกรณ์ใช้ กันตัวเลขไม่ตรงกัน
    getAssetRepairHistoryRows(ticket.asset.id),
    // ใบซ่อมเฉพาะชิ้นส่วน: เครื่องไปด้วยหรือเปล่า — เงื่อนไขเดียวกับ cancelRepair (ใช้บอกผลของการยกเลิกให้ตรงจริง)
    isOpen && isComponentTicket
      ? prisma.assetMovement.findFirst({ where: { assetId: ticket.asset.id, documentNo: ticket.ticketNo, movementType: "repair_out", voidedAt: null }, select: { id: true } })
      : Promise.resolve(null),
  ]);

  const [auditNameMap, commentNameMap] = await Promise.all([
    getNameMap(auditLog.map((l) => l.byEmail)),
    getNameMap(ticket.comments.map((c) => c.authorEmail)),
  ]);

  const assetName = ticket.asset.deviceName ?? ticket.asset.brand ?? ticket.asset.category.nameTh;
  // เครื่องที่วางบนผังอาคารแล้ว (อุปกรณ์บนผัง — CONTEXT.md) มีลิงก์ "ดูตำแหน่งบนผัง"
  const onMap = !!(await prisma.floorProp.findFirst({ where: { assetId: ticket.asset.id }, select: { id: true } }));
  const vendorName = ticket.vendorName?.trim() || ticket.vendor?.name || null;
  const vc = ticket.vendor?.contacts[0] ?? null;
  const componentTypeLabel = ticket.assetComponent ? (COMPONENT_TH[ticket.assetComponent.componentType] ?? ticket.assetComponent.componentType) : null;
  const componentLabel = ticket.assetComponent ? [componentTypeLabel, ticket.assetComponent.brand, ticket.assetComponent.model].filter(Boolean).join(" ") : null;

  const signatureUrl = ticket.signaturePath ? signed[ticket.signaturePath] ?? null : null;
  // technicianSignature (base64 PNG ฝังตรงคอลัมน์) คือของเก่าก่อนย้ายมาเก็บเป็นไฟล์ที่ signaturePath
  // ค่าที่เก็บไว้เดิมมี "data:image/png;base64," นำหน้าอยู่แล้ว ต่อ prefix ซ้ำเฉพาะกรณีเป็น base64 ดิบ
  const legacySignatureDataUrl = !signatureUrl && ticket.technicianSignature
    ? (ticket.technicianSignature.startsWith("data:") ? ticket.technicianSignature : `data:image/png;base64,${ticket.technicianSignature}`)
    : null;

  const cost = ticket.cost != null ? Number(ticket.cost) : null;
  const estimatedCost = ticket.estimatedCost != null ? Number(ticket.estimatedCost) : null;
  // วงเงินอนุมัติเช็คจากค่าประมาณการระหว่างใบยังเปิดอยู่ (ค่าจริงยังไม่รู้) พอปิดแล้วอิงค่าจริง
  // (ดู CONTEXT.md "Estimated Cost vs Actual Cost")
  const overThreshold = needsRepairApproval(ticket.status === "returned" ? cost : estimatedCost, threshold);
  const needsApproval = overThreshold && !ticket.approvedAt;
  const partsTotal = ticket.stockTransactions.reduce((sum, t) => sum + (t.unitPrice != null ? Number(t.unitPrice) : 0) * t.quantity, 0);
  const receiverNames = Array.from(new Set(employees.map((e) => e.fullName))).sort();
  const costDelta = cost != null && estimatedCost != null ? cost - estimatedCost : null;

  // "ตอนนี้" คิดฝั่ง server แล้วส่งผลลัพธ์เป็นข้อความลง client (Vercel เป็น UTC + กัน hydration ไม่ตรง)
  const now = new Date().getTime();
  const hero = repairTicketHero({
    type: ticket.type, status: ticket.status, hasVendor: vendorName != null && ticket.type !== "internal",
    createdAt: ticket.createdAt, sentDate: ticket.sentDate, expectedReturn: ticket.expectedReturn, returnedDate: ticket.returnedDate,
  }, now, WAITING_PARTS_LONG_DAYS, formatDate);
  const rail = repairRailSteps({
    type: ticket.type, status: ticket.status, createdAt: ticket.createdAt, sentDate: ticket.sentDate,
    expectedReturn: ticket.expectedReturn, returnedDate: ticket.returnedDate,
  }, railDate, railDateTime);

  const assignedName = ticket.asset.assignedEmployee?.fullName ?? null;
  const whereLine = [
    assignedName ? `ใช้โดย ${assignedName}` : null,
    ticket.type === "internal" && !vendorName ? "ซ่อมในแผนก"
      : vendorName ? `${ticket.type === "claim" ? "เคลมที่" : isOpen ? "อยู่ที่" : "ซ่อมที่"} ${vendorName}` : null,
  ].filter(Boolean).join(" · ");

  const handedOverName = ticket.handedOverByEmployee?.fullName || ticket.handedOverByName;
  const facts: TicketFact[] = [];
  // ใบซ่อมภายในไม่มีร้าน/เลขเคลม — ซ่อนแทนโชว์ช่องว่าง (ถ้ากรอกไว้เองก็ยังโชว์)
  if (ticket.type !== "internal" || vendorName) facts.push({ k: "ร้าน / ศูนย์", v: vendorName ?? "ไม่ได้ระบุ", dim: !vendorName, sub: vc?.name ? `ผู้ติดต่อ ${vc.name}` : null });
  if (ticket.type !== "internal" || ticket.claimRef) facts.push(ticket.claimRef ? { k: "เลขเคลม / RMA", v: ticket.claimRef, copy: true } : { k: "เลขเคลม / RMA", v: "ไม่ได้ระบุ", dim: true });
  // ใบเคลมต้องบอกผลเคลมเสมอ (ยังไม่มีค่าก็ต้องรู้ว่ายังไม่ได้บันทึก)
  if (ticket.type === "claim" || ticket.claimOutcome) facts.push({ k: "ผลเคลม", v: ticket.claimOutcome ? CLAIM_OUTCOME_LABEL[ticket.claimOutcome] : "ยังไม่ได้บันทึก", dim: !ticket.claimOutcome });
  if (ticket.technicianName) facts.push({ k: "ช่างซ่อม", v: ticket.technicianName });
  if (ticket.asset.networkDetails?.ipAddress) facts.push({ k: "IP", v: ticket.asset.networkDetails.ipAddress, copy: true });
  if (componentLabel) facts.push({ k: "ชิ้นส่วนที่ซ่อม", v: componentLabel });
  if (ticket.replacementSerial) facts.push({ k: "S/N ตัวที่ได้มา", v: ticket.replacementSerial, copy: true });
  else if (ticket.outcome === "replaced") facts.push({ k: "S/N ตัวที่ได้มา", v: "ไม่ได้บันทึก", dim: true });
  if (handedOverName || ticket.handedOverDepartment) facts.push({ k: "ผู้ส่งซ่อม", v: handedOverName ?? "ไม่ได้ระบุ", dim: !handedOverName, sub: ticket.handedOverDepartment?.name ?? null });
  facts.push({ k: "เปิดใบโดย", v: resolveName(nameMap, ticket.createdByEmail) ?? "ไม่ได้ระบุ", sub: formatDateTime(ticket.createdAt) });
  facts.push({ k: "แก้ไขล่าสุด", v: formatDateTime(ticket.updatedAt) });

  const none = (s: string) => ({ v: s, dim: true });
  const costRows = [
    { k: "ค่าประมาณการ", ...(estimatedCost != null ? { v: formatCurrency(estimatedCost) } : none("ยังไม่ประมาณการ")) },
    { k: "ค่าอะไหล่ที่เบิก", ...(partsTotal > 0 ? { v: formatCurrency(partsTotal) } : none(isOpen ? "ยังไม่เบิก" : "ไม่มี")) },
    { k: "ค่าใช้จ่ายจริง", ...(cost != null ? { v: cost === 0 && ticket.type === "claim" ? "ไม่มีค่าใช้จ่าย (เคลม)" : formatCurrency(cost) } : none(isOpen ? "บันทึกตอนรับคืน" : ticket.status === "cancelled" ? "ไม่นับ (ยกเลิก)" : "ไม่ได้บันทึก")) },
  ];

  // ประวัติซ่อมของเครื่อง: ใบนี้ไว้บนสุด (ใบที่ยกเลิกไม่อยู่ในชุดข้อมูล — เติมใบนี้เองถ้าขาด)
  const others = repairHistoryRows.tickets.filter((h) => h.id !== ticket.id);
  const history: TicketHistory[] = others.length === 0 ? [] : [
    {
      id: ticket.id, ticketNo: ticket.ticketNo, symptom: ticket.symptom?.trim() || "ไม่ได้ระบุอาการ",
      sub: `ใบนี้ · ${cost != null ? REPAIR_STATUS_LABEL[ticket.status] : "ค่าประมาณการ"}`,
      costText: cost != null ? formatCurrency(cost) : estimatedCost != null ? formatCurrency(estimatedCost) : "-", cost: cost ?? estimatedCost ?? 0, cur: true,
    },
    ...others.map((h) => ({
      id: h.id, ticketNo: h.ticketNo, symptom: h.symptom?.trim() || "ไม่ได้ระบุอาการ",
      sub: `${formatDate(h.createdAt)} · ${REPAIR_STATUS_LABEL[h.status]}`,
      costText: h.cost != null ? formatCurrency(h.cost) : "-", cost: h.cost ?? 0, cur: false,
    })),
  ];

  // ผลของการยกเลิกใบ — ต้องตรงกับ cancelRepair (actions/repairs.ts) ทุกข้อ ถ้าแก้ที่นั่นให้แก้ที่นี่ด้วย
  const machineWentToo = !isComponentTicket || sentMachine !== null;
  const cancelLines = isOpen ? [
    machineWentToo
      ? `เครื่อง ${ticket.asset.assetId} จะเป็นสถานะ สำรอง${assignedName ? ` และถูกปลดจาก ${assignedName}` : ""}`
      : `สถานะของเครื่อง ${ticket.asset.assetId} ไม่เปลี่ยน (ใบนี้ส่งเฉพาะชิ้นส่วน)`,
    ...(ticket.stockTransactions.length > 0 ? [`อะไหล่ที่เบิก ${ticket.stockTransactions.length} รายการ${partsTotal > 0 ? ` (${formatCurrency(partsTotal)})` : ""} คืนเข้าคลัง`] : []),
    ...(ticket.sourceRequest ? [`คำร้องต้นทาง ${ticket.sourceRequest.requestNo} จะถูกปิด`] : []),
    "ใบนี้ไม่ถูกนับเป็นค่าใช้จ่าย และไม่แสดงในประวัติซ่อมของเครื่อง",
  ] : [];

  const data: RepairTicketViewData = {
    id: ticket.id, ticketNo: ticket.ticketNo, status: ticket.status, statusLabel: REPAIR_STATUS_LABEL[ticket.status],
    typeLabel: REPAIR_TYPE_LABEL[ticket.type], type: ticket.type,
    tone: ticket.status === "in_progress" ? "info" : ticket.status === "waiting_parts" ? "warn" : ticket.status === "returned" ? "ok" : "muted",
    symptom: ticket.symptom,
    asset: { dbId: ticket.asset.id, assetId: ticket.asset.assetId, name: assetName, serialNo: ticket.asset.serialNo?.trim() || null, categoryCode: ticket.asset.category.code, onMap },
    whereLine,
    phone: vc?.phone ? { number: vc.phone, name: vc.name ?? null } : null,
    outcomeLabel: ticket.outcome ? REPAIR_OUTCOME_LABEL[ticket.outcome] : null,
    hero, rail,
    needsApproval, overThreshold, thresholdText: formatCurrency(threshold),
    amountText: estimatedCost != null ? formatCurrency(estimatedCost) : null,
    approved: ticket.approvedAt ? { by: ticket.approver?.fullName ?? null, at: formatDateTime(ticket.approvedAt) } : null,
    canApprove, canEdit,
    cost: {
      rows: costRows,
      // ห้ามสื่อด้วยสีอย่างเดียว — มีคำว่า "สูงกว่า/ต่ำกว่า" กำกับเสมอ
      delta: costDelta != null && costDelta !== 0 ? { text: `${costDelta > 0 ? "สูงกว่า" : "ต่ำกว่า"} ${formatCurrency(Math.abs(costDelta))}`, tone: costDelta > 0 ? "crit" : "ok" } : null,
    },
    facts,
    request: ticket.sourceRequest ? {
      id: ticket.sourceRequest.id, requestNo: ticket.sourceRequest.requestNo,
      who: [[ticket.sourceRequest.reporterName, ticket.sourceRequest.reporterSurname].filter(Boolean).join(" "), ticket.sourceRequest.department?.name, ticket.sourceRequest.location].filter(Boolean).join(" · "),
      // ลิงก์ติดตามเป็นของคำร้อง (RepairTicket ไม่มี trackToken ของตัวเอง)
      trackPath: ticket.sourceRequest.trackToken ? `/track/${ticket.sourceRequest.trackToken}` : null,
    } : null,
    parts: ticket.stockTransactions.map((t) => ({
      id: t.id, stockItemName: t.stockItem.name, quantity: t.quantity, unit: t.stockItem.unit, note: t.note, createdAt: t.createdAt.toISOString(),
      warrantyEnd: t.partWarrantyEnd ? t.partWarrantyEnd.toISOString() : null, unitPrice: t.unitPrice != null ? Number(t.unitPrice) : null,
    })),
    partsTotalText: partsTotal > 0 ? formatCurrency(partsTotal) : null,
    comments: ticket.comments.map((c) => ({
      id: c.id, body: c.body, internal: c.internal, at: formatDateTime(c.createdAt),
      who: c.authorEmail ? (resolveName(commentNameMap, c.authorEmail) ?? c.authorEmail) : "ผู้แจ้ง (จากหน้าติดตาม)",
      mine: c.authorEmail != null && c.authorEmail === operator.email,
    })),
    files: ticket.attachments.map((a) => ({ id: a.id, name: a.fileName ?? "ไฟล์แนบ", url: signed[a.filePath] ?? null, isImage: (a.contentType ?? "").startsWith("image/") })),
    log: groupRepairAudit(auditLog, humanizeRepairAuditSummary).map((l) => ({
      key: l.key, at: formatDateTime(l.at), text: l.text, sub: [auditActorName(auditNameMap, l.byEmail), l.sub].filter(Boolean).join(" · "),
    })),
    history,
    result: ticket.status === "returned" ? {
      text: ticket.resolution?.trim() || null, by: ticket.receivedBy, at: ticket.returnedDate ? formatDate(ticket.returnedDate) : null,
      signatureUrl: signatureUrl ?? legacySignatureDataUrl,
      // ผลลัพธ์ unrepairable = ชิ้นถูกถอดทิ้งถาวร — โชว์หลักฐานล้าง/ทำลายข้อมูลถ้ากรอกไว้ตอนรับคืน
      wipe: ticket.outcome === "unrepairable" && ticket.wipeMethod
        ? `${WIPE_METHOD_LABEL[ticket.wipeMethod]}${ticket.wipeVerifiedByEmail ? ` · ยืนยันโดย ${ticket.wipeVerifiedByEmail}` : ""}` : null,
    } : null,
    cancelLines,
    expectedReturnISO: ticket.expectedReturn ? ticket.expectedReturn.toISOString().slice(0, 10) : null,
    // ใบทั้งเครื่องของคอมพิวเตอร์ที่ยังไม่ผูกชิ้นส่วน — บอกไว้ตรงนี้ว่าผูกย้อนหลังได้ที่ปุ่มแก้ไข
    bindHint: canEdit && ticket.asset.category.code === "01" && !isComponentTicket && isOpen,
    editInit: {
      id: ticket.id, type: ticket.type, vendorName: ticket.vendorName, technicianName: ticket.technicianName,
      symptom: ticket.symptom, resolution: ticket.resolution, estimatedCost, cost,
      claimRef: ticket.claimRef, claimOutcome: ticket.claimOutcome, outcome: ticket.outcome, replacementSerial: ticket.replacementSerial,
      expectedReturn: ticket.expectedReturn ? ticket.expectedReturn.toISOString().slice(0, 10) : null,
      status: ticket.status, assetDbId: ticket.asset.id, isComputerAsset: ticket.asset.category.code === "01", assetComponentId: ticket.assetComponentId,
    },
    actions: {
      estimatedCost, partsTotal, receiverNames, departments,
      isComponentTicket, componentLabel, componentSerialNo: ticket.assetComponent?.serialNo ?? null,
      componentType: ticket.assetComponent?.componentType ?? null,
      componentAlreadyOut: ticket.assetComponent != null && ticket.assetComponent.status !== "active",
      operatorEmail: operator.email, initialClaimOutcome: ticket.claimOutcome,
    },
    label: isComponentTicket ? { componentTypeLabel: componentTypeLabel ?? "ชิ้นส่วน", sentDateLabel: formatDate(ticket.sentDate ?? ticket.createdAt) } : null,
    hasRca,
  };

  return (
    <PageShell title={`ใบซ่อม ${ticket.ticketNo}`} subtitle={assetName}>
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <RepairTicketNxView
            data={data}
            rcaSlot={hasRca ? (
              <RcaEntry
                nx
                className="nxvt-rca"
                where={{ repairTicketId: ticket.id }}
                prefill={{ title: `${ticket.asset.assetId} ${(ticket.symptom ?? "").slice(0, 80)}`.trim(), problem: ticket.symptom ?? undefined, assetId: ticket.asset.id, assetLabel: `${ticket.asset.assetId} · ${assetName}`, repairTicketId: ticket.id }}
              />
            ) : null}
          />
        </div>
      </div>
    </PageShell>
  );
}
