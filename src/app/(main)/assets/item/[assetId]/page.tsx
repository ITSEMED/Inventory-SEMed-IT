import { VISIT_ROUND_SELECT, VISIT_ROUND_ORDER, toVisitRounds, roundSignaturePaths } from "@/lib/queries/visit-rounds";
import { getExpenseCreateContexts } from "@/lib/queries/expense-context";
import { assetCategoryHref } from "@/lib/asset-category-routes";
import { notFound, redirect } from "next/navigation";
import { currentCodeForPrevious } from "@/lib/assets/previous-code";
import Link from "@/components/ui/link";
import { prisma } from "@/lib/prisma";
import { getDepartments, getVendors, getComponentBrands, getComponentModels, getActiveEmployees, getAssetCategories, getItEmployees, getRoomsForSite, getUpsBatteryBrands } from "@/lib/lookups";
import { needsRelation, type CategoryRelation } from "@/lib/assets/category-relations";
import { PageShell } from "@/components/layout/page-shell";
import { AssetItemTabs } from "@/components/assets/asset-item-tabs";
import { VisibleOnce } from "@/components/ui/visible-once";
import { AssetActions } from "@/components/assets/asset-actions";
import { REPAIR_TYPE_LABEL_SHORT } from "@/lib/repair-type";
import { CLAIM_OUTCOME_LABEL } from "@/lib/claim-outcome";
import { REPAIR_STATUS_LABEL, isOpenRepairStatus, OPEN_TICKET_WHERE } from "@/lib/repair-status";
import { LinkDeviceDialog } from "@/components/assets/link-device-dialog";
import { UnlinkButton } from "@/components/assets/unlink-button";
import { overdueDaysOf } from "@/components/assets/open-repair-chip";
import { LINKED_ASSET_SELECT, toLinkedAssetSummary } from "@/lib/assets/linked-asset-summary";
import { RevealField } from "@/components/assets/reveal-field";
import { adminUrl } from "@/lib/assets/asset-form-profile";
import { DisposalRowActions } from "@/components/assets/disposal-row-actions";
import { type MovementItem } from "@/components/assets/movement-timeline";
import { MovementHistoryCard } from "@/components/assets/movement-history-card";
import { hasCap, getOperator } from "@/lib/actions/_session";
import { listAssetLocations } from "@/lib/actions/lookups";
import { AssetPhoto } from "@/components/assets/asset-photo";
import { AssetDocuments } from "@/components/assets/asset-documents";
import { AssetEditDialog } from "@/components/assets/asset-edit-dialog";
import { CopyAssetButton } from "@/components/assets/copy-asset-button";
import { CopyAssetIdButton } from "@/components/assets/copy-asset-id-button";
import { DeleteAssetButton } from "@/components/assets/delete-asset-button";
import { RecodeAssetButton } from "@/components/assets/recode-asset-button";
import { InspectionPanel } from "@/components/assets/inspection-panel";
import { UpsBatteryHistory } from "@/components/assets/ups-battery-history";
import { PrinterTonerHistory } from "@/components/assets/printer-toner-history";
import { ComponentBom, type ComponentRow } from "@/components/assets/component-bom";
import { DeleteRepairHistoryButton } from "@/components/repairs/delete-history-button";
import { RepairActions } from "@/components/repairs/repair-actions";
import { RoomSelector } from "@/components/assets/room-selector";
import { OpenRepairDialog } from "@/components/repairs/open-repair-dialog";
import { RepairDetailDialog, type RepairTicketFull } from "@/components/repairs/repair-detail-dialog";
import { CreateVisitDialog } from "@/components/maintenance/create-visit-dialog";
import { VisitDetailDialog, type VisitDetailFull } from "@/components/maintenance/visit-detail-dialog";
import { getSignedUrls } from "@/lib/media";
import { getAssetRepairHistoryRows } from "@/lib/queries/asset-repair-cost";
import { mergeRepairAggregate } from "@/lib/utils/maintenance-cost";
import { buildAssetRepairTrend } from "@/lib/asset-repair-trend";
import { buildMttrReport } from "@/lib/utils/mttr";
import { AssetRepairTrendChart } from "@/components/assets/lazy-charts";
import { AssetRepairTrendTable } from "@/components/assets/asset-repair-trend-table";
import { AUDIT_ACTION_LABEL } from "@/components/audit/audit-trail-list";
import { formatDate, formatDateTime, formatCurrency, currentFiscalYearBE, cn, employeeDisplayName, daysUntil } from "@/lib/utils";
import { timeAgo } from "@/lib/utils/time-ago";
import { formatAge } from "@/lib/age-format";
import { getUsefulLife, calcNBV } from "@/lib/utils/depreciation";
import { loadUsefulLifeConfig } from "@/lib/lifecycle/candidates";
import { RcaEntry } from "@/components/rca/rca-entry";
import { ProblemNotesCard } from "@/components/assets/problem-note-dialog";
import { CONTRACT_KIND_LABEL } from "@/lib/contract-kind";
import { getPolicy } from "@/lib/policy/policy-server";
import { ROW_CONFIG, CODE_TO_ROW_VARIANT, isExpired } from "@/components/assets/asset-row-config";
import { LoanableToggle } from "@/components/assets/loanable-toggle";
import { WIPE_METHOD_LABEL } from "@/lib/wipe-method";
import { getNameMap } from "@/lib/user-names.server";
import { resolveName } from "@/lib/user-names";
import { getAgentDevice } from "@/lib/agent-computers-query";
import { AgentHardwarePanel } from "@/components/agent-computers/agent-hardware-panel";
import { AgentSecurityPanel } from "@/components/agent-computers/agent-security-panel";
import { ChevronLeft, MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { nxFontVars } from "@/styles/nx-fonts";
import { NxFx } from "@/components/nx/nx-fx";
import { AssetDeviceMap, AssetHolder, AssetLifeline, AssetSection, AssetTodo, Kv, KvBlank, NowCell, type HolderView } from "@/components/assets/asset-item-nx";
import { deviceMap, fmtShort, lifeline, todoItems, warrantyNow, type AgentLite } from "@/components/assets/asset-item-nx.pure";
import { STATUS_TONE, statusLabel, isBlankValue } from "@/components/assets/asset-list-nx.pure";
import { COMPONENT_TYPE_LABEL } from "@/lib/asset-component-spec";
import { viewGate } from "@/components/layout/require-view";

const ACQUISITION_TH: Record<string, string> = {
  purchase: "ซื้อ (จัดซื้อ)", from_stock: "แปลงจากคลัง", donation: "รับบริจาค", transfer: "โอนย้าย",
};

const COMPONENT_LABEL = COMPONENT_TYPE_LABEL;
const MV_KIND_TH: Record<string, string> = { corrective: "ซ่อมเสีย", preventive: "บำรุงรักษา" };
const MV_STATUS_TH: Record<string, string> = { open: "กำลังดำเนินการ", completed: "เสร็จสิ้น", cancelled: "ยกเลิก" };

/** ประวัติช่างเข้าซ่อมบำรุง (on-site) ในธีม nx — เครื่องพิมพ์ (หมวด 14) วางไว้บนสุดของกอง เพราะต้องเข้าซ่อมบ่อย */
function MaintenanceHistoryCard({
  assetDbId, assetIdStr, assetLabel, visits, vendors, expenseContexts,
}: {
  assetDbId: number; assetIdStr: string; assetLabel: string;
  visits: import("@/components/maintenance/visit-detail-dialog").VisitDetailFull[];
  vendors: { id: number; name: string }[];
  expenseContexts: Map<number, import("@/components/maintenance/create-expense-from-visit-button").ExpenseCreateContext>;
}) {
  // "ล่าสุด X วันที่แล้ว" — เอาวันจริงของรอบล่าสุด (ไม่ใช่ visitDate ของหัวใบซึ่งเป็นวันของรอบแรกเสมอ)
  // ข้ามใบที่ยกเลิกไปแล้ว เพราะไม่ได้แปลว่าช่างมาจริง — ไม่คำนวณ/เตือนล่วงหน้า แค่บอกว่าผ่านมากี่วัน
  const lastVisitDates = visits
    .filter((v) => v.status !== "cancelled")
    .map((v) => v.rounds[v.rounds.length - 1]?.visitDate ?? v.visitDate);
  const lastVisitAgo = lastVisitDates.length > 0
    ? timeAgo(lastVisitDates.reduce((latest, d) => (d > latest ? d : latest)))
    : null;

  return (
    <AssetSection id="maintenance" title="ช่างเข้าหน้างาน"
      note={visits.length === 0 ? "ยังไม่มี" : `${visits.length} ครั้ง${lastVisitAgo ? ` · ล่าสุด ${lastVisitAgo}` : ""}`}>
      {visits.length === 0 ? (
        <p className="nxai-empty">ยังไม่มีประวัติช่างเข้าซ่อมหรือบำรุงที่หน้างาน</p>
      ) : (
        <ul className="nxai-items">
          {visits.map((v) => (
            <li key={v.id}>
              <div className="nxai-item-m">
                <p>
                  <span className="nxai-mono">{v.visitNo}</span>
                  <span className={cn("nxai-pill", v.status === "open" ? "warn" : v.status === "completed" ? "ok" : "")}>{MV_STATUS_TH[v.status] ?? v.status}</span>
                  <span className="nxai-dim">{MV_KIND_TH[v.kind] ?? v.kind} · {formatDate(v.visitDate)}</span>
                </p>
                <span>{[v.technicianName, v.vendorName].filter(Boolean).join(" · ") || "ไม่ระบุช่าง"}</span>
              </div>
              <div className="nxai-row">
                <VisitDetailDialog
                  visit={v} vendorNames={vendors.map((vd) => vd.name)}
                  assetDbId={assetDbId} expenseContext={expenseContexts.get(v.id)} triggerLabel="ดู"
                />
              </div>
            </li>
          ))}
        </ul>
      )}
      <div className="nxai-row">
        <CreateVisitDialog
          vendors={vendors}
          prefillAsset={{ id: assetDbId, assetId: assetIdStr, label: assetLabel }}
          triggerLabel="บันทึกการเข้าซ่อม"
          triggerVariant="outline"
        />
      </div>
    </AssetSection>
  );
}

export default async function AssetDetailPage({ params, searchParams }: { params: Promise<{ assetId: string }>; searchParams: Promise<{ repair?: string; edit?: string; recoded?: string }> }) {
  const { alertWindows: W } = await getPolicy();
  const CONTRACT_EXPIRY_WINDOW_DAYS = W.contract;
  const denied = await viewGate("asset:view");
  if (denied) return denied;
  const { assetId } = await params;
  const { repair: repairParam, edit: editParam, recoded: recodedParam } = await searchParams;
  const [canCorrect, canDelete, canViewAgent, operator] = await Promise.all([
    hasCap("asset:update"),
    hasCap("asset:delete"),
    hasCap("agent:view"),
    getOperator(),
  ]);
  // อ่านนาฬิกาครั้งเดียวแล้วส่งต่อ (หน้านี้เป็น server component เรนเดอร์รอบเดียว) —
  // ตัวรับคือ LinkedAssetCard ที่ต้องคิด "ประกันหมด / แบตครบกำหนด" โดยไม่อ่านนาฬิกาเอง
  const nowMs = Date.now();

  // query นำ 1 ตัว (แคบมาก) เพื่อรู้ "หมวด" ก่อน — ปลดล็อกให้ดึงตารางรายละเอียดเฉพาะที่หมวดนี้ใช้จริง
  // แลก 1 round-trip กับการตัดออก 6-9 ตัว (ดู src/lib/assets/category-relations.ts)
  const head = await prisma.asset.findUnique({
    where: { assetId },
    select: { siteId: true, category: { select: { code: true } } },
  });
  if (!head) {
    // ลิงก์เก่าของเครื่องที่เปลี่ยนรหัสแล้ว → หน้าของรหัสใหม่ (src/lib/actions/asset-recode.ts)
    const now = await currentCodeForPrevious(assetId);
    if (now) redirect(`/assets/item/${encodeURIComponent(now)}`);
    notFound();
  }
  const catCode = head.category.code;
  const rel = (r: CategoryRelation) => (needsRelation(r, catCode) ? true : undefined);

  const [asset, departments, vendors, componentBrandRows, componentModelRows, upsBatteryBrands, employees, repairCats, itEmployees, allRooms] = await Promise.all([
    prisma.asset.findUnique({
      where: { assetId },
      include: {
        category: { include: { customFields: { where: { active: true }, orderBy: { sortOrder: "asc" } } } },
        department: true,
        site: true,
        floorRoom: { select: { id: true, label: true, floorPlan: { select: { name: true } } } },
        assignedEmployee: { include: { department: true, _count: { select: { assignedAssets: true } } } },
        attachments: { orderBy: { createdAt: "desc" } },
        vendor: true,
        computerSpecs: rel("computerSpecs"),
        upsDetails: rel("upsDetails"),
        mobileDetails: rel("mobileDetails"),
        networkDetails: rel("networkDetails"),
        printerDetails: rel("printerDetails"),
        tvDetails: rel("tvDetails"),
        phoneDetails: rel("phoneDetails"),
        // ชุดฟิลด์เดียวกันทั้งสองทิศ — การ์ดฝั่งพ่อกับฝั่งลูกจึงบอกข้อมูลได้เท่ากัน
        parentAsset: { select: LINKED_ASSET_SELECT },
        linkedChildren: { select: LINKED_ASSET_SELECT, orderBy: { assetId: "asc" } },
        inspections: { orderBy: { fiscalYear: "desc" }, include: { inspector: { select: { fullName: true } } } },
        repairTickets: { where: { status: { not: "cancelled" } }, orderBy: { createdAt: "desc" }, include: { attachments: true } },
        maintenanceVisits: {
          where: { deletedAt: null }, orderBy: { visitDate: "desc" },
          include: { parts: true, rounds: { select: VISIT_ROUND_SELECT, orderBy: VISIT_ROUND_ORDER }, attachments: { orderBy: { createdAt: "desc" } } },
        },
        upsBatteryReplacements: {
          orderBy: { replacedDate: "desc" },
          include: { vendor: true, performer: true, repairTicket: { select: { ticketNo: true } }, batteries: { orderBy: { slot: "asc" } } },
        },
        printerTonerReplacements: {
          orderBy: { replacedDate: "desc" },
          include: { vendor: true, performer: true, repairTicket: { select: { ticketNo: true } } },
        },
        components: {
          orderBy: [{ status: "asc" }, { installedDate: "desc" }],
          include: {
            vendor: true,
            // ใบซ่อมที่ยังเปิดอยู่ = ชิ้นนี้กำลังส่งซ่อม — อนุมานจากตรงนี้ ไม่เก็บสถานะซ้ำใน DB
            // ยกเลิกใบซ่อมเมื่อไหร่ ป้ายก็หายเอง ไม่มีทาง desync
            claimTickets: {
              where: OPEN_TICKET_WHERE,
              select: { id: true, ticketNo: true, type: true, claimOutcome: true },
              take: 1,
            },
            replacedBy: { select: { serialNo: true } },
          },
        },
        // ดึงแถวที่ถูกยกเลิกมาด้วยโดยตั้งใจ — ไทม์ไลน์ซ่อนไว้แต่มีปุ่ม "แสดงรายการที่ยกเลิก"
        // (ที่อื่นทั้งหมดต้องกรอง voidedAt: null ดู DESIGN.md)
        movements: {
          include: { toEmployee: true, fromEmployee: true, toDepartment: true, fromDepartment: true, attachments: true },
          orderBy: [{ movementDate: "desc" }, { id: "desc" }],
        },
        problemNotes: { orderBy: { createdAt: "desc" } },
        disposals: { orderBy: { createdAt: "desc" } },
        // เบาๆ พอรู้ว่ามี Agent (telemetry) ผูกอยู่ไหม — ถ้ามีค่อยดึงรายละเอียดเต็มแยกอีกที
        // ผ่าน getAgentDevice() ด้านล่าง ไม่ยัด include ก้อนใหญ่เข้ามาที่นี่เพราะ asset ส่วนใหญ่ไม่มี Agent ผูกอยู่
        agentDevice: { select: { id: true } },
      },
    }),
    // ── ข้อมูล dropdown ทั้งหมดมาจาก cache กลาง (src/lib/lookups.ts) ──
    // เดิมยิง query ใหม่ทุกครั้งที่เปิดดูเครื่องหนึ่งเครื่อง ทั้งที่เปลี่ยนเดือนละไม่กี่ครั้ง
    // = 6 query ต่อการเปิดหน้า กลายเป็น 0 เมื่อ cache อุ่น
    getDepartments(),
    getVendors(),
    getComponentBrands(),
    getComponentModels(),
    getUpsBatteryBrands(),
    getActiveEmployees(),
    getAssetCategories(),
    getItEmployees(),
    // เดิมกรองตามอาคารของเครื่องนี้ (Asset.siteId === FloorPlan.siteId) แต่ตั้งแต่ 2569-08-25
    // Asset.siteId หมายถึงสาขาแล้ว ไม่ใช่อาคาร (คนละ ID space กับ FloorPlan.siteId) กรองแบบเดิม
    // จะเหลือ 0 ห้องเสมอ — ดึงห้องทั้งหมดมาแทน แล้วกรองเฉพาะสาขานี้ในตัว allRooms.filter ด้านล่าง
    // (ป้ายห้องมีชื่ออาคารกำกับอยู่แล้ว เช่น "อาคาร 115 · บัญชี" แยกจากกันได้โดยไม่ต้องกรองซ้ำ)
    getRoomsForSite(null),
  ]);

  if (!asset) notFound();

  // Sign ALL media paths in ONE batch (แทน 6 await เรียงกัน → 1 รอบ)
  const allMediaPaths = [
    ...(asset.imageUrl ? [asset.imageUrl] : []),
    ...(asset.assignedEmployee?.photoPath ? [asset.assignedEmployee.photoPath] : []),
    ...asset.attachments.map((a) => a.filePath),
    ...asset.movements.flatMap((m) => m.attachments.map((a) => a.filePath)),
    ...asset.repairTickets.flatMap((t) => t.attachments.map((a) => a.filePath)),
    ...asset.maintenanceVisits.map((v) => v.signaturePath).filter((p): p is string => !!p),
    ...asset.maintenanceVisits.flatMap((v) => roundSignaturePaths(v.rounds)),
    ...asset.maintenanceVisits.flatMap((v) => v.attachments.map((a) => a.filePath)),
  ];
  const legacyUpsAssetId = asset.computerSpecs?.upsAssetId ?? null;

  // ทุกอย่างที่เหลือพึ่งแค่ผลของ query หลักด้านบน ไม่ขึ้นต่อกันเอง → ยิงพร้อมกันรอบเดียว
  // (เดิมแยกเป็น 5 รอบเรียงกัน: สถานที่/พอร์ต/สัญญา → ผังอาคาร → รูป/ประวัติ/audit → UPS เดิม → ใบเบิกต่อรอบ PM)
  const [assetLocations, portConnection, relatedContracts, placedOnMapRow, allSigned, repairHistoryRows, nameMap, agentDevice, auditLog, legacyUpsAsset, expenseContexts, licenseKeyRows] = await Promise.all([
    // ที่ตั้ง (Asset.location — ข้อความอิสระ) ที่เคยกรอกไว้จริงในสาขาเดียวกับเครื่องนี้ — ใช้ทำ Combobox ในไดอะล็อก
    // เบิก/คืน/แก้ไขที่คีย์ผิด กันพิมพ์ "คลัง IT"/"ห้อง Server" ซ้ำมือทุกครั้ง
    listAssetLocations(asset.id),
    // ค้นย้อนกลับจาก NetworkPort.connectedAssetId (เช่น "เสียบพอร์ต 5 ของ Switch ชั้น 2")
    prisma.networkPort.findFirst({
      where: { connectedAssetId: asset.id },
      include: { switchAsset: { select: { assetId: true, deviceName: true, brand: true } } },
    }),
    // เฉพาะสัญญาที่ผูกกับเครื่องนี้จริง (ContractAsset) เท่านั้น
    // เดิมรวมสัญญาที่อยู่ "สาขาเดียวกัน" มาด้วย ทำให้สัญญาเช่าเครื่องถ่ายเอกสาร 1 ใบ
    // ไปโผล่บนอุปกรณ์ทั้ง 812 เครื่องในอาคารนั้น ทั้งที่ครอบแค่ 2 เครื่อง — สัญญาส่วนใหญ่
    // ครอบอุปกรณ์แค่บางชิ้น ถ้าใบไหนครอบทั้งสาขาจริงให้ผูกอุปกรณ์เข้าสัญญาตรง ๆ แทน
    prisma.contract.findMany({
      where: { deletedAt: null, assets: { some: { assetId: asset.id } } },
      include: { vendor: { select: { name: true } } },
      orderBy: { endDate: "asc" },
    }),
    // วางบนผังอาคารแล้วหรือยัง (ของวางที่ผูกกับเครื่องนี้) — ใช้แสดงปุ่ม "ดูตำแหน่งบนผัง"
    prisma.floorProp.findFirst({ where: { assetId: asset.id }, select: { id: true } }),
    getSignedUrls(allMediaPaths),
    // แถวดิบสำหรับทั้งการ์ดสรุป (งานซ่อมสะสม/ค่าซ่อมสะสม) และกราฟ "แนวโน้มงานซ่อมและค่าใช้จ่าย"
    // — เดิมเรียก getAssetRepairAggregate() แยกอีกตัว ยิง query ซ้ำ (ticket/visit/battery/toner ชุด
    // เดียวกัน where-clause เดียวกัน) มาคำนวณเฉพาะยอดรวม ทั้งที่ mergeRepairAggregate() คำนวณจาก
    // แถวดิบชุดนี้ได้ตรงๆ อยู่แล้ว (เทสต์ยืนยันว่าค่าเท่ากันเป๊ะ) ตัดเหลือ query เดียวจบ
    getAssetRepairHistoryRows(asset.id),
    getNameMap([...asset.repairTickets.map((t) => t.createdByEmail), ...asset.maintenanceVisits.map((v) => v.createdByEmail)]),
    // มีสิทธิ์ดูและมี Agent ผูกอยู่ไหม — ถ้าไม่เข้าเงื่อนไข ไม่ query เลย (asset ส่วนใหญ่ไม่มี Agent ผูก)
    canViewAgent && asset.agentDevice ? getAgentDevice(asset.agentDevice.id) : Promise.resolve(null),
    // ประวัติการแก้ไขข้อมูลเครื่อง — updateAsset/closeRepair เขียน diff รายฟิลด์ไว้ครบ (เช่น
    // "S/N: เก่า→ใหม่" ตอนรับคืนแบบได้ของทดแทน) แต่เดิมไม่มีที่ให้ดูนอกจาก /logs ของแอดมิน
    // entityRef = รหัสอุปกรณ์ที่คนอ่าน (updateAsset ใช้ค่านี้) — คนละตัวกับ entityId ที่เป็น id ในตาราง
    prisma.auditLog.findMany({
      where: { entity: "asset", entityRef: asset.assetId },
      orderBy: { createdAt: "desc" },
      take: 50,
      select: { id: true, action: true, summary: true, byEmail: true, createdAt: true },
    }),
    // upsAssetId/upsBatteryExp เก่าจากยุคก่อนมี Asset.parentAssetId (ผูก UPS เป็น "ลูก" ของคอมพิวเตอร์)
    // ไม่มี relation ให้ include ตรง ๆ — resolve เองเฉพาะแถวที่ยังมีค่าเก่าอยู่ (ส่วนใหญ่เป็น null)
    // แสดงเป็นข้อมูลประวัติอย่างเดียว ไม่ให้แก้ใหม่ (ผูก UPS จริงใช้ "อุปกรณ์ที่ผูกกับรายการนี้" แทน)
    legacyUpsAssetId
      ? prisma.asset.findUnique({ where: { id: legacyUpsAssetId }, select: { assetId: true, deviceName: true } })
      : Promise.resolve(null),
    // ปุ่ม "สร้างใบเบิกจ่ายจาก visit นี้" ต้องรู้ทั้งหมวดงบ/ผู้ขาย/โครงการ + ใบเบิกเดิม (ถ้ามี) ของทุกรอบ PM
    // — ดึงรวมครั้งเดียว (เดิมเรียกทีละ visit: 20 รอบ = 80 query พร้อมกัน)
    getExpenseCreateContexts(asset.maintenanceVisits.map((v) => ({ id: v.id, referenceDateIso: (v.completedDate ?? v.visitDate).toISOString() }))),
    // ลิขสิทธิ์ที่ผูกคีย์กับเครื่องนี้ (คลังคีย์ /software) — ลิงก์กลับไปหน้าใบสิทธิ์ในการ์ด "ระบบและลิขสิทธิ์"
    prisma.licenseKey.findMany({
      where: { assetDbId: asset.id, status: "assigned", license: { deletedAt: null } },
      select: { id: true, keyMasked: true, license: { select: { id: true, softwareName: true, cancelledAt: true, parent: { select: { softwareName: true } } } } },
      orderBy: { id: "asc" },
    }),
  ]);
  const placedOnMap = !!placedOnMapRow;

  // เดิมกรองเหลือเฉพาะห้องในอาคารเดียวกับ Asset.siteId แต่ตั้งแต่ 2569-08-25 siteId ของ Asset
  // หมายถึงสาขาแล้ว ไม่ใช่อาคาร (ดู getRoomsForSite ด้านบน) — เลิกกรองตามอาคาร โชว์ทุกห้องของทุกอาคาร
  // แทน ป้ายห้องมีชื่ออาคารกำกับอยู่แล้ว (เช่น "อาคาร 115 · บัญชี") แยกจากกันได้โดยไม่ต้องกรองซ้ำ
  const roomOptions = allRooms
    .map((r) => ({
      id: r.id,
      label: `${r.floorPlan.name} · ${r.label ?? "(ไม่ตั้งชื่อ)"}`,
      siteId: r.floorPlan.siteId,
      floorNo: r.floorPlan.floorNo,
    }));

  const isComputer = asset.category.code === "01";
  // ใบซ่อมที่เปิดอยู่ของเครื่องนี้ — สำหรับผูกการเปลี่ยนแบต/หมึก (ออปชัน)
  const openTicketRows = asset.repairTickets.filter((t) => isOpenRepairStatus(t.status));
  const openTickets = openTicketRows.map((t) => ({ id: t.id, ticketNo: t.ticketNo }));
  /**
   * ใบซ่อมทั้งเครื่องที่ยังเปิดอยู่ — ใช้ขึ้นแถบ "เครื่องนี้กำลังส่งซ่อม" ด้านบน
   *
   * ต้องอนุมานจากใบซ่อม **ไม่ใช่** `asset.status === "repair"` เพราะสองอย่างนั้นหลุดจากกันได้
   * (ใบซ่อมเฉพาะอะไหล่จงใจไม่แตะสถานะเครื่อง + เคยมีเคสเครื่องถูกตีกลับเป็น spare ทั้งที่ใบยังเปิด)
   * ใบเฉพาะชิ้นส่วนไม่นับ เพราะเครื่องยังอยู่กับผู้ใช้ — ป้ายชิ้นส่วนมีของตัวเองอยู่แล้ว
   */
  const openWholeMachineTicket = openTicketRows.find((t) => t.assetComponentId == null) ?? null;
  // ใบซ่อมทั้งหมดของเครื่องนี้ (ไม่กรองสถานะ) — ใช้ผูกค่าเปลี่ยนแบต UPS ได้ทั้งตอนสร้างใหม่และแก้ไขย้อนหลัง
  // (openTickets ด้านบนยังใช้กับ PrinterTonerHistory ที่ยังเป็นแบบเดิม — ผูกได้เฉพาะใบที่เปิดอยู่)
  const allRepairTickets = asset.repairTickets.map((t) => ({ id: t.id, ticketNo: t.ticketNo }));

  // ประกันรายชิ้นส่วน (คอม) — แยกจากประกันตัวเครื่อง เพราะแต่ละชิ้น (SSD/RAM/…) ประกันคนละเวลา
  // วันตามปฏิทินไทย (toDateString เดิมขึ้นกับเขตเวลาของเครื่อง — Vercel เป็น UTC)
  const daysTo = (d: Date) => daysUntil(d) ?? 0;
  const componentWarranties = asset.components
    .filter((c) => c.status === "active" && c.warrantyEnd)
    .map((c) => ({ id: c.id, label: COMPONENT_LABEL[c.componentType] ?? c.componentType, serialNo: c.serialNo, warrantyEnd: c.warrantyEnd!, daysLeft: daysTo(c.warrantyEnd!) }))
    .sort((a, b) => a.warrantyEnd.getTime() - b.warrantyEnd.getTime());

  const repairAgg = mergeRepairAggregate(
    repairHistoryRows.tickets.map((t) => t.cost),
    repairHistoryRows.visits.map((v) => ({ kind: v.kind, totalCost: v.totalCost })),
    repairHistoryRows.consumables.map((c) => c.price),
  );
  const photoUrl = asset.imageUrl ? (allSigned[asset.imageUrl] ?? null) : null;
  const empPhotoUrl = asset.assignedEmployee?.photoPath ? (allSigned[asset.assignedEmployee.photoPath] ?? null) : null;
  const signed = allSigned;
  const assetDocs = asset.attachments.map((a) => ({ id: a.id, fileName: a.fileName, contentType: a.contentType, kind: a.kind, url: allSigned[a.filePath] ?? null }));
  const movementItems: MovementItem[] = asset.movements.map((m) => ({
    ...m,
    attachments: m.attachments.map((a) => ({
      id: a.id,
      fileName: a.fileName,
      contentType: a.contentType,
      url: signed[a.filePath] ?? null,
    })),
  })) as unknown as MovementItem[];
  const spec = asset.computerSpecs;

  // ── ภาพรวมด่วน: อายุการใช้งาน / เหลือประกัน / ค่าเสื่อม (repairAgg คำนวณขนานด้านบนแล้ว) ──
  const repairCostTotal = repairAgg.totalCost; // ซ่อม (ticket) + บำรุงนอกสถานที่ (visit) + วัสดุ (หมึก/แบต)
  const tco = Number(asset.purchasePrice ?? 0) + repairCostTotal; // TCO = ทุน + ทุกต้นทุนดำเนินงาน (ไม่ใช่ค่าเสื่อม)
  const usefulLifeCfg = asset.purchasePrice != null && asset.dateAdded ? await loadUsefulLifeConfig() : {};
  const dep = asset.purchasePrice != null && asset.dateAdded
    ? calcNBV(Number(asset.purchasePrice), asset.dateAdded, getUsefulLife(asset.category.code, usefulLifeCfg))
    : null;
  const ageLabel = formatAge(asset.dateAdded); // "2 ปี 3 เดือน 15 วัน" — อ่านง่ายกว่าทศนิยม

  // ── แนวโน้มงานซ่อมและค่าใช้จ่าย (การ์ดสรุป 4 ใบ + กราฟ 12 เดือน) ──
  const repairTrendPoints = buildAssetRepairTrend(repairHistoryRows, nowMs);
  // groupKey/groupLabel เป็นค่าคงที่เดียวกันทุกแถว — หน้านี้เป็นเครื่องเดียว ไม่ต้องแยกกลุ่ม
  const mttrReport = buildMttrReport(
    repairHistoryRows.tickets.map((t) => ({
      groupKey: "asset", groupLabel: asset.assetId, createdAt: t.createdAt, returnedDate: t.returnedDate,
    })),
  );

  // ── ข้อมูลใบซ่อมแบบเต็ม (สำหรับปุ่มรับคืน/ดูรายละเอียด/ลบ ในหน้าอุปกรณ์) ──
  const repairSigned = allSigned;
  const repairFull = new Map<number, RepairTicketFull>(asset.repairTickets.map((t) => [t.id, {
    id: t.id, ticketNo: t.ticketNo, type: t.type, status: t.status,
    assetId: asset.assetId, assetName: asset.deviceName ?? asset.brand ?? asset.category.nameTh,
    assignedUser: asset.assignedEmployee?.fullName ?? null,
    serialNo: asset.serialNo, ipAddress: asset.networkDetails?.ipAddress ?? null,
    vendorName: t.vendorName, symptom: t.symptom, resolution: t.resolution,
    cost: t.cost ? Number(t.cost) : null, estimatedCost: t.estimatedCost ? Number(t.estimatedCost) : null, claimRef: t.claimRef,
    sentDate: t.sentDate?.toISOString() ?? null, expectedReturn: t.expectedReturn?.toISOString() ?? null, returnedDate: t.returnedDate?.toISOString() ?? null,
    technicianName: t.technicianName, createdByEmail: t.createdByEmail,
    createdByName: resolveName(nameMap, t.createdByEmail), createdAt: t.createdAt.toISOString(),
    attachments: t.attachments.map((a) => ({ id: a.id, fileName: a.fileName, contentType: a.contentType, url: repairSigned[a.filePath] ?? null })),
  }]));
  const receiverNames = Array.from(new Set([
    ...employees.map((e) => e.fullName),
    ...asset.repairTickets.map((t) => t.receivedBy).filter((v): v is string => !!v),
    ...asset.repairTickets.map((t) => t.technicianName).filter((v): v is string => !!v),
  ])).sort();

  // ── ประวัติช่างเข้าซ่อมบำรุง (on-site) ──
  const assetLabel = asset.deviceName ?? asset.brand ?? asset.category.nameTh;
  const maintenanceSigned = allSigned;
  const maintenanceVisits: VisitDetailFull[] = asset.maintenanceVisits.map((v) => ({
    id: v.id, visitNo: v.visitNo, assetId: asset.assetId, assetLabel,
    visitDate: v.visitDate.toISOString(), completedDate: v.completedDate ? v.completedDate.toISOString() : null,
    kind: v.kind, status: v.status,
    vendorName: v.vendorName, technicianName: v.technicianName,
    signaturePath: v.signaturePath, signatureUrl: v.signaturePath ? (maintenanceSigned[v.signaturePath] ?? null) : null,
    signedAt: v.signedAt ? v.signedAt.toISOString() : null,
    workSummary: v.workSummary, laborCost: v.laborCost != null ? Number(v.laborCost) : null,
    parts: v.parts.map((p) => ({ name: p.name, quantity: p.quantity, unitPrice: Number(p.unitPrice), remark: p.remark })),
    rounds: toVisitRounds(v.rounds, maintenanceSigned),
    attachments: v.attachments.map((a) => ({ id: a.id, fileName: a.fileName, contentType: a.contentType, url: maintenanceSigned[a.filePath] ?? null })),
    createdByEmail: v.createdByEmail, createdByName: resolveName(nameMap, v.createdByEmail), createdAt: v.createdAt.toISOString(),
  }));
  const isPrinter = asset.category.code === "14";

  // ── ผู้เคยใช้งาน (past users) — สรุปช่วงการถือครองจาก movements ──
  // movements เรียง desc อยู่แล้ว → กลับเป็น asc เพื่อไล่ timeline
  type UserSegment = { name: string; dept: string | null; start: Date; end: Date | null };
  const usageSegments: UserSegment[] = [];
  {
    let cur: UserSegment | null = null;
    // กรองแถวที่ถูกยกเลิกออกก่อน — ของเดิมวน asset.movements ดิบ ๆ ทำให้รายการที่ void แล้ว
    // ยังนับเป็นช่วงการถือครอง คนที่ถูกยกเลิกไปแล้วจึงโผล่ใน "ผู้เคยใช้งาน" (ทุก query อื่นกรอง voidedAt อยู่แล้ว)
    const liveMovements = asset.movements.filter((m) => m.voidedAt == null);
    for (let i = liveMovements.length - 1; i >= 0; i--) {
      const m = liveMovements[i];
      if (m.movementType === "assign") {
        if (cur) { cur.end = m.movementDate; usageSegments.push(cur); }
        cur = {
          name: m.toEmployee?.fullName ?? m.recipientName ?? "-",
          dept: m.toDepartment?.name ?? null,
          start: m.movementDate,
          end: null,
        };
      } else if (["return", "lost", "retire", "repair_out", "transfer"].includes(m.movementType)) {
        if (cur) { cur.end = m.movementDate; usageSegments.push(cur); cur = null; }
      }
    }
    if (cur) usageSegments.push(cur); // ยังถือครองอยู่ (end = null → ปัจจุบัน)
  }
  usageSegments.reverse(); // ล่าสุดขึ้นก่อน

  const revalidatePath = `/assets/item/${assetId}`;

  // ── ส่วนบนของหน้าในธีม nx (แบบ D) — ตรรกะอยู่ที่ components/assets/asset-item-nx.pure.ts ──
  const liveMoves = asset.movements.filter((m) => m.voidedAt == null); // เรียงใหม่→เก่า
  // ผู้เบิกที่พิมพ์ชื่อเอง (ไม่ผูกพนักงาน): รายการ เบิก/โอน/คืน ล่าสุดเป็นเบิกหรือโอนที่มีชื่อ — กติกาเดียวกับหน้ารายการ (assets-query.ts)
  const lastHold = liveMoves.find((m) => ["assign", "transfer", "return"].includes(m.movementType));
  const typedHolder = asset.status === "active" && !asset.assignedEmployee && lastHold && lastHold.movementType !== "return"
    ? lastHold.recipientName?.trim() || null : null;
  const holderName = asset.assignedEmployee ? employeeDisplayName(asset.assignedEmployee.fullName, asset.assignedEmployee.nickname) : typedHolder;
  const placeText = asset.location?.trim() || asset.tvDetails?.locationDesc?.trim() || null;
  // ชื่อที่กรอกเป็น "-" ไม่นับเป็นชื่อ (ข้อมูลเก่า) — ใช้ยี่ห้อ/รุ่น แล้วจึงเป็นรหัส
  const headName = (!isBlankValue(asset.deviceName) ? asset.deviceName!.trim() : "") || [asset.brand, asset.series].filter((v) => !isBlankValue(v)).join(" ") || asset.assetId;
  const typeText = (isComputer ? spec?.deviceType : asset.itemType) ?? null;
  const warNow = warrantyNow(asset.warrantyEnd, nowMs, W.warranty);
  // รายละเอียดการโอนออกครั้งล่าสุด — มีความหมายเฉพาะตอนสถานะเป็น transferred (รับกลับแล้วเหลือเป็นประวัติ)
  const transferOut = asset.status === "transferred" ? asset.disposals.find((d) => d.kind !== "scrap") ?? null : null;
  const agentLite: AgentLite | null = agentDevice;
  const life = lifeline({
    nowMs, dateAdded: asset.dateAdded, osInstalledAt: agentDevice?.osInstalledAt, warrantyEnd: asset.warrantyEnd,
    movements: liveMoves.map((m) => ({ type: m.movementType, date: m.movementDate, who: m.toEmployee?.fullName ?? m.recipientName ?? null })),
  });
  // ชุดเดียวกับแถวที่ขึ้น "ยังไม่ระบุ" ในการ์ดข้อมูลทะเบียน — ตัวเลขในหัวการ์ดกับรายการต้องดูต้องตรงกัน
  const missingFields = [
    [asset.brand, asset.series].every((v) => isBlankValue(v)) && "ยี่ห้อ / รุ่น", !asset.serialNo && "Serial No.", !asset.dateAdded && "วันที่รับเข้า",
    !asset.warrantyEnd && "วันหมดประกัน", asset.purchasePrice == null && "ราคาซื้อ", !asset.vendor && "ผู้ขาย",
  ]
    .filter((x): x is string => !!x);
  const todo = todoItems({
    nowMs, warrantyEnd: asset.warrantyEnd, warrantyWindowDays: W.warranty, componentWindowDays: W.component,
    openRepair: openWholeMachineTicket ? { ticketNo: openWholeMachineTicket.ticketNo, overdueDays: overdueDaysOf(openWholeMachineTicket.expectedReturn, nowMs) } : null,
    agent: agentLite, isComputer, edrManual: spec ? spec.edrInstalled : null, labelAttached: asset.labelAttached,
    componentWarranties: componentWarranties.map((c) => ({ label: c.label, daysLeft: c.daysLeft })), missing: missingFields,
  });
  const machineMap = deviceMap({
    agent: agentLite,
    spec: spec ? { cpu: spec.cpu, ram: spec.ram, vga: spec.vga, storage: spec.storage, motherboard: spec.motherboard } : null,
    components: isComputer ? asset.components.map((c) => ({ type: c.componentType, brand: c.brand, model: c.model, spec: c.spec, active: c.status === "active" })) : [],
    children: [
      // อุปกรณ์หลักที่รายการนี้ผูกอยู่ (เช่น จอ → คอมพิวเตอร์) ขึ้นในผังด้วย — ฝั่งลูกจะได้เห็นว่าตัวเองอยู่ในชุดไหน
      ...(asset.parentAsset ? [{
        assetId: asset.parentAsset.assetId, categoryCode: "parent", categoryName: `ผูกอยู่กับ ${asset.parentAsset.category.nameTh}`,
        model: asset.parentAsset.deviceName?.trim() || [asset.parentAsset.brand, asset.parentAsset.series].filter(Boolean).join(" "), detail: statusLabel(asset.parentAsset.status),
      }] : []),
      ...asset.linkedChildren.map((c) => ({
        assetId: c.assetId, categoryCode: c.category.code, categoryName: c.category.nameTh,
        model: [c.brand, c.series].filter(Boolean).join(" "), detail: [c.screenSize, statusLabel(c.status)].filter(Boolean).join(" · "),
      })),
    ],
    network: asset.networkDetails?.ipAddress ? { ip: asset.networkDetails.ipAddress, mac: asset.networkDetails.macAddress } : null,
  });
  const mapSource = agentDevice?.lastHeartbeatAt ? `ชิ้นส่วนอ่านจากเครื่องโดย Agent · ${fmtShort(agentDevice.lastHeartbeatAt)}`
    : isComputer ? "จากชิ้นส่วนและสเปคที่บันทึกไว้" : "อุปกรณ์ที่ผูกกับรายการนี้";
  const agentSeen = agentDevice?.lastHeartbeatAt ? (timeAgo(agentDevice.lastHeartbeatAt.toISOString()) ?? formatDateTime(agentDevice.lastHeartbeatAt)) : null;

  // ── แท็บ "ภาพรวม" ในธีม nx (แบบ D) — การ์ดเรียงตามคำถามของคนเปิดหน้า: ระบบ/ลิขสิทธิ์ → ทะเบียน → ของเฉพาะหมวด ──
  const mono = (v: React.ReactNode) => <span className="nxai-mono">{v}</span>;
  type Row = [label: string, value: React.ReactNode, note?: React.ReactNode];
  const rows = (list: (Row | null | undefined | false | "")[]) => list.filter((r): r is Row => !!r && r[1] != null && r[1] !== "" && r[1] !== false);
  const brandModel = [asset.brand, asset.series].filter((v) => !isBlankValue(v)).join(" ");
  // แก้ไขได้ทั้งจอ (02) และทีวี (08) (asset-form.tsx showScreen)
  const showScreen = ["02", "08"].includes(asset.category.code);
  // ช่องรองที่ยังว่าง: ไม่ตั้งแถวเปล่าให้ทุกช่อง บอกรวมเป็นบรรทัดเดียวท้ายการ์ด
  const blankExtras = [
    isBlankValue(asset.deviceName) && "ชื่ออุปกรณ์", !isComputer && !asset.itemType && "ประเภท", !asset.site && "สาขา",
    !asset.acquisitionSource && "วิธีได้มา", !asset.warrantyAdvice && "เลข Advice / เลขรับประกัน (ร้าน)",
    !asset.manufacturerBarcode && "บาร์โค้ดผู้ผลิต (บนกล่อง)", showScreen && !asset.screenSize && "ขนาดหน้าจอ", !asset.color && "สี",
  ].filter((x): x is string => !!x);
  // นับเฉพาะช่องหลักที่ขึ้น "ยังไม่ระบุ" ในการ์ด — ช่องรองอยู่ในบรรทัดท้ายการ์ด
  const blankCount = missingFields.length;
  const ageNote = asset.dateAdded
    ? `ใช้มา ${ageLabel}${dep?.status === "refresh" ? " · ครบอายุใช้งานที่กำหนดแล้ว" : dep?.status === "warn" ? " · ใกล้ครบอายุใช้งาน" : ""}`
    : null;

  // สเปคที่บันทึกไว้ (กรอกเอง) — CPU/RAM/VGA/Storage/เมนบอร์ด ไม่ตั้งแถว: ผังของเครื่องแสดงอยู่แล้ว (ผู้ใช้ตัดสิน 2569-10-07)
  // เครื่องที่ผูก Agent ผังใช้ค่าที่อ่านจากเครื่อง ค่าที่กรอกเองของ 5 ช่องนี้ดูได้ในหน้าต่าง "แก้ไข"
  // storage/motherboard/psu/caseChassis/cooler/otherSpec sync มาจาก BOM ที่ active เท่านั้น (ดู syncComponentSpec)
  const specRows = spec ? rows([
    ["Power Supply", spec.psu], ["เคส", spec.caseChassis], ["ชุดระบายความร้อน", spec.cooler], ["ชิ้นส่วนอื่น", spec.otherSpec],
    ["จอ (ข้อความ)", spec.monitorInfo],
    ["หมายเหตุอื่น ๆ", spec.etcNote],
    // ข้อมูล UPS เดิม (นำเข้าจาก Excel ก่อนมี "อุปกรณ์ที่ผูกกับรายการนี้") — ประวัติอย่างเดียว ไม่มีช่องแก้ไข
    legacyUpsAsset && ["UPS ที่ผูกไว้เดิม", <Link key="ups" className="nxai-add" href={`/assets/item/${legacyUpsAsset.assetId}`}>{legacyUpsAsset.assetId}{legacyUpsAsset.deviceName ? ` · ${legacyUpsAsset.deviceName}` : ""}</Link>],
    spec.upsBatteryExp && ["แบต UPS หมดอายุ (บันทึกเดิม)", formatDate(spec.upsBatteryExp)],
  ]) : [];

  // ของเฉพาะหมวด: เครื่องพิมพ์ · มือถือ/แท็บเล็ต · โทรศัพท์ตั้งโต๊ะ · เครือข่าย/access control
  const net = asset.networkDetails, mob = asset.mobileDetails;
  // ปุ่มเปิดหน้าเว็บตั้งค่าของอุปกรณ์ (AP/NVR/สวิตช์/เครื่องพิมพ์) จาก IP + พอร์ตหน้าจัดการ — ใช้คู่กับรหัสล็อกอินด้านล่าง
  const webAdmin = adminUrl(asset.category.code, net?.ipAddress, net?.port);
  const catRows = rows([
    ["รุ่นตลับหมึกที่ใช้อยู่", asset.printerDetails?.tonerCartridges],
    mob && ["NO", mob.numberLabel],
    mob && ["เบอร์โทรศัพท์", mob.phoneNumber ?? <span className="nxai-dim">ยังไม่ระบุ</span>],
    mob && ["IMEI", mob.imei ? mono(mob.imei) : <span className="nxai-dim">ยังไม่ระบุ</span>],
    mob?.simPackage && ["แพ็คเกจซิม", mob.simPackage,
      mob.simPackagePrice ? `${formatCurrency(Number(mob.simPackagePrice))}${mob.simBillingCycle === "monthly" ? "/เดือน" : mob.simBillingCycle === "yearly" ? "/ปี" : ""}` : null],
    ["เบอร์โทรศัพท์", asset.phoneDetails?.phoneNumber],
    net && ["Label", net.label], net?.ipAddress && ["IP Address", webAdmin ? (
      <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {mono(net.ipAddress)}
        <a href={webAdmin} target="_blank" rel="noopener noreferrer" className="nxai-btn sm">เปิดหน้าจัดการ ↗</a>
      </span>
    ) : mono(net.ipAddress)], net?.publicIp && ["Public IP", mono(net.publicIp)],
    net?.dhcpRange && ["DHCP Range", mono(net.dhcpRange)], net?.macAddress && ["MAC", mono(net.macAddress)],
    net && ["Firmware", net.firmwareVersion], net?.port != null && ["Port", String(net.port)],
    net && ["เบอร์ซิม", net.simNumber], net?.simRenewalDate && ["วันต่ออายุซิม", formatDate(net.simRenewalDate)],
  ]);
  const hasLogin = !!net && (!!net.loginUser || !!net.loginPassEnc);
  const ispRows = net?.ispProvider ? rows([
    ["ผู้ให้บริการ", net.ispProvider], ["แพ็คเกจ", net.ispPackage],
    net.ispMonthlyPrice != null && ["ราคา/เดือน", formatCurrency(Number(net.ispMonthlyPrice))],
    (net.ispSpeedDown || net.ispSpeedUp) && ["ความเร็ว (DL/UL)", `${net.ispSpeedDown ?? "-"} / ${net.ispSpeedUp ?? "-"}`],
    net.ispContractMonths != null && ["ระยะสัญญา", `${net.ispContractMonths} เดือน`],
    net.ispContractEnd && ["หมดสัญญา", formatDate(net.ispContractEnd)],
  ]) : [];

  const emp = asset.assignedEmployee;
  const holderView: HolderView | null = emp ? {
    name: employeeDisplayName(emp.fullName, emp.nickname),
    sub: [emp.jobTitle, emp.department?.name].filter(Boolean).join(" · "),
    photoUrl: empPhotoUrl, active: emp.isActive,
    facts: [
      emp.employeeCode && { label: "รหัสพนักงาน", value: emp.employeeCode },
      emp.phone && { label: "โทร", value: emp.phone },
      emp.email && { label: "อีเมล", value: emp.email },
      { label: "อุปกรณ์ที่ถือ", value: `${emp._count.assignedAssets} ชิ้น` },
    ].filter((f): f is { label: string; value: string } => !!f),
  } : null;
  const customData = (asset.customData as Record<string, unknown> | null) ?? {};

  const registryCard = (
                            <AssetSection id="info" title="ข้อมูลทะเบียน" note={blankCount > 0 ? `ยังไม่ระบุ ${blankCount} ช่อง` : "กรอกครบทุกช่อง"}>
                              <dl className="nxai-kv">
                                {!isBlankValue(asset.deviceName) && <Kv label="ชื่ออุปกรณ์">{asset.deviceName}</Kv>}
                                {brandModel ? <Kv label="ยี่ห้อ / รุ่น">{brandModel}</Kv> : <KvBlank label="ยี่ห้อ / รุ่น" />}
                                {asset.serialNo ? <Kv label="Serial No.">{mono(asset.serialNo)}</Kv> : <KvBlank label="Serial No." />}
                                {!isComputer && asset.itemType && <Kv label="ประเภท">{asset.itemType}</Kv>}
                                {showScreen && asset.screenSize && <Kv label="ขนาดหน้าจอ">{asset.screenSize}</Kv>}
                                {asset.color && <Kv label="สี">{asset.color}</Kv>}
                                {asset.site && <Kv label="สาขา">{asset.site.name}</Kv>}
                                {asset.department && <Kv label="แผนก">{asset.department.name}</Kv>}
                                {asset.dateAdded
                                  ? <Kv label="วันที่รับเข้า" note={ageNote}>{formatDate(asset.dateAdded)}</Kv>
                                  : <KvBlank label="วันที่รับเข้า" note="ไม่มีวันที่ จึงยังคิดอายุเครื่องไม่ได้" />}
                                {asset.purchaseYear != null && <Kv label="ปีที่ซื้อ">{asset.purchaseYear + 543}</Kv>}
                                {asset.warrantyEnd
                                  ? <Kv label={isComputer ? "ประกันตัวเครื่อง" : "ประกันหมด"} note={warNow.head}>{formatDate(asset.warrantyEnd)}</Kv>
                                  : <KvBlank label={isComputer ? "ประกันตัวเครื่อง" : "ประกันหมด"} />}
                                {asset.purchasePrice != null
                                  ? <Kv label="ราคาซื้อ" note={dep ? `มูลค่าคงเหลือ ${formatCurrency(dep.nbv)}` : null}>{formatCurrency(Number(asset.purchasePrice))}</Kv>
                                  : <KvBlank label="ราคาซื้อ" note="ไม่มีราคา จึงยังคิดต้นทุนรวมและมูลค่าคงเหลือไม่ได้" />}
                                {asset.vendor ? <Kv label="ผู้ขาย">{asset.vendor.name}</Kv> : <KvBlank label="ผู้ขาย" />}
                                {asset.acquisitionSource && <Kv label="วิธีได้มา">{ACQUISITION_TH[asset.acquisitionSource] ?? asset.acquisitionSource}</Kv>}
                                {asset.warrantyAdvice && <Kv label="เลข Advice / เลขรับประกัน (ร้าน)">{asset.warrantyAdvice}</Kv>}
                                {asset.manufacturerBarcode && <Kv label="บาร์โค้ดผู้ผลิต (บนกล่อง)">{mono(asset.manufacturerBarcode)}</Kv>}
                                <Kv label="Label">{asset.labelAttached ? "ติดแล้ว" : "ยังไม่ติด"}</Kv>
                                <Kv label="แผน PM ประจำปี">{asset.pmRequired ? "อยู่ในแผน" : "ไม่อยู่ในแผน"}</Kv>
                                {asset.remark && <Kv label="หมายเหตุ">{asset.remark}</Kv>}
                              </dl>
                              {blankExtras.length > 0 && <p className="nxai-rest">ยังไม่ได้กรอก: {blankExtras.join(" · ")}</p>}
                            </AssetSection>

  );

  return (
    <PageShell title={`${asset.assetId} · ${asset.category.nameTh}`} subtitle={asset.deviceName ?? asset.brand ?? undefined}
      // ระยะห่างเดิมของหน้านี้ต่างจากมาตรฐาน (space-y-4) — คงไว้ก่อนเพื่อไม่ให้หน้าตาเปลี่ยนพร้อมการกวาด
      className="space-y-5 p-4 md:p-6">
        {/* ── ส่วนบนในธีม nx (แบบ D: docs/mockups/asset-item-nx-minimal-d.html) ──
            หัวหน้า + ปุ่มจัดการ → แถบ "ตอนนี้" → แถบส่งซ่อม → เส้นเวลา → แถบแท็บ (AssetItemTabs)
            ปุ่มจัดการเป็นชุดเดิมทั้งหมด (ไดอะล็อกเดิม) · แท็บ "ภาพรวม" อยู่ในธีม nx แล้ว แท็บที่เหลือยังเป็นธีมเดิมและอยู่นอก .nasx */}
        <div className={nxFontVars}>
          <div className="nasx nxai-top">
            <NxFx />
            <div className="nxr nxai">
              <div className="nxr-wrap nx-enter">
                <div>
                  <Link className="nxai-back" href={assetCategoryHref(asset.category.code) ?? "/assets/computers"}>
                    <ChevronLeft aria-hidden="true" />{asset.category.nameTh}
                  </Link>
                  {/* เพิ่งเปลี่ยนรหัส (recode-asset-button.tsx พามาที่นี่พร้อม ?recoded=รหัสเดิม) — ชี้ไปพิมพ์ป้ายใหม่ทันที */}
                  {recodedParam && asset.previousAssetIds.includes(recodedParam) && (
                    <div role="status" className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-primary/40 bg-primary/[0.07] px-4 py-3 text-sm text-muted-foreground">
                      <span className="min-w-0 flex-1"><b className="font-medium text-foreground">เปลี่ยนรหัสแล้ว {recodedParam} → {asset.assetId}</b> · พิมพ์ป้ายใหม่ไปติดเครื่อง ป้ายเก่ายังสแกนเจอเครื่องนี้</span>
                      <Link href={`/assets/labels?preselect=${encodeURIComponent(asset.assetId)}`} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-border-strong px-4 font-medium text-foreground hover:bg-foreground/[0.06]">
                        พิมพ์ป้ายใหม่
                      </Link>
                    </div>
                  )}
                  <header className="nxai-head">
                    <div className="nxai-id">
                      <h2 className="nxai-name">{headName}</h2>
                      {/* แบบ B (docs/mockups/asset-item-id-label.html, ผู้ใช้เลือก 2569-10-17): เดิมเป็นแถวตัว 14px สีจาง
                          ไม่มีชื่อกำกับ — ผู้ใช้แจ้งว่ารหัสเล็กดูยากและไม่รู้ว่าเป็น Asset ID */}
                      <dl className="nxai-facts">
                        <div>
                          <dt>รหัสอุปกรณ์ (Asset ID)</dt>
                          <dd className="id">{asset.assetId}<CopyAssetIdButton assetId={asset.assetId} /></dd>
                        </div>
                        {/* เปลี่ยนรหัสแล้ว — ป้ายเก่าที่ติดเครื่อง/เอกสารเก่ายังอ้างเลขนี้ (asset-recode.ts) */}
                        {asset.previousAssetIds.length > 0 && (
                          <div>
                            <dt>รหัสเดิม</dt>
                            <dd className="font-mono tabular-nums text-muted-foreground">{[...asset.previousAssetIds].reverse().join(" · ")}</dd>
                          </div>
                        )}
                        <div>
                          <dt>สถานะ</dt>
                          <dd><span className={cn("nxai-pill", STATUS_TONE[asset.status])}>{statusLabel(asset.status)}</span></dd>
                        </div>
                        <div>
                          <dt>หมวด</dt>
                          <dd>{asset.category.nameTh}{typeText ? ` · ${typeText}` : ""}</dd>
                        </div>
                      </dl>
                    </div>
                    {/* ลำดับความสำคัญของปุ่มบนมือถือ (<640px): ปุ่มหลักตาม planAssetActions + เมนู "…" · "แก้ไข" ท้ายแถว
                        "คัดลอก" กับ "ลบ" ซ่อนที่จอเล็ก (งานแก้ทะเบียนที่โต๊ะ ไม่ใช่งานหน้าเครื่อง) */}
                    <div className="nxai-acts">
            <div className="hidden sm:contents">
            <CopyAssetButton categoryCode={asset.category.code} data={{
              itemType: asset.itemType ?? "", brand: asset.brand ?? "", series: asset.series ?? "",
              manufacturerBarcode: asset.manufacturerBarcode ?? "",
              location: asset.location ?? "", departmentId: asset.departmentId ? String(asset.departmentId) : "",
              siteId: asset.siteId != null ? String(asset.siteId) : "",
              vendorName: asset.vendor?.name ?? "", status: asset.status,
              acquisitionSource: asset.acquisitionSource ?? "purchase", screenSize: asset.screenSize ?? "",
              // ซื้อล็อตเดียวกันมักราคา/วันที่/ประกัน/สีเดียวกันหมด — carry over ให้ ผู้ใช้แก้เฉพาะช่องที่ต่างเองได้
              // (ผู้ใช้แจ้ง 2569-09-03 ว่าปุ่ม "คัดลอก" ไม่ดึง 5 ช่องนี้มาด้วย ทั้งที่ควรจะดึง)
              dateAdded: asset.dateAdded ? asset.dateAdded.toISOString().slice(0, 10) : "",
              warrantyEnd: asset.warrantyEnd ? asset.warrantyEnd.toISOString().slice(0, 10) : "",
              purchasePrice: asset.purchasePrice != null ? String(Number(asset.purchasePrice)) : "",
              color: asset.color ?? "",
              deviceType: spec?.deviceType ?? "", cpu: spec?.cpu ?? "", ram: spec?.ram ?? "", vga: spec?.vga ?? "",
              storage: spec?.storage ?? "", motherboard: spec?.motherboard ?? "", psu: spec?.psu ?? "",
              caseChassis: spec?.caseChassis ?? "", cooler: spec?.cooler ?? "", otherSpec: spec?.otherSpec ?? "",
              monitorInfo: spec?.monitorInfo ?? "", osLicenseType: spec?.osLicenseType ?? "",
              edrInstalled: spec?.edrInstalled ?? false,
            }} />
            </div>
            <AssetEditDialog triggerClassName="order-1 nxai-pri" defaultOpen={editParam === "1"} init={{
              id: asset.id, categoryCode: asset.category.code,
              deviceName: asset.deviceName, brand: asset.brand, series: asset.series, serialNo: asset.serialNo,
              manufacturerBarcode: asset.manufacturerBarcode,
              itemType: asset.itemType, location: asset.location,
              floorRoomId: asset.floorRoomId,
              dateAdded: asset.dateAdded ? asset.dateAdded.toISOString() : null,
              warrantyEnd: asset.warrantyEnd ? asset.warrantyEnd.toISOString() : null,
              purchasePrice: asset.purchasePrice ? Number(asset.purchasePrice) : null,
              purchaseYear: asset.purchaseYear,
              vendorName: asset.vendor?.name ?? null, status: asset.status, remark: asset.remark,
              acquisitionSource: asset.acquisitionSource ?? null,
              siteId: asset.siteId ?? null,
              warrantyAdvice: asset.warrantyAdvice ?? null,
              screenSize: asset.screenSize ?? null,
              color: asset.color ?? null,
              labelAttached: asset.labelAttached,
              pmRequired: asset.pmRequired,
              cpu: spec?.cpu, ram: spec?.ram, vga: spec?.vga, deviceType: spec?.deviceType, edrInstalled: spec?.edrInstalled,
              storage: spec?.storage, motherboard: spec?.motherboard, psu: spec?.psu,
              caseChassis: spec?.caseChassis, cooler: spec?.cooler, otherSpec: spec?.otherSpec,
              monitorInfo: spec?.monitorInfo ?? null, osLicenseType: spec?.osLicenseType ?? null,
              anyDeskId: spec?.anyDeskId ?? null, ubuntuId: spec?.ubuntuId ?? null,
              inspection2567: spec?.inspection2567 ?? null, inspection2568: spec?.inspection2568 ?? null, etcNote: spec?.etcNote ?? null,
              hasOsProductKey: !!spec?.osProductKey, hasMsProductKey: !!spec?.msProductKey,
              hasAnyDeskPass: !!spec?.anyDeskPass, hasUbuntuPass: !!spec?.ubuntuPass,
              hasOmId: !!spec?.omId, hasOmPass: !!spec?.omPass,
              phoneNumber: asset.mobileDetails?.phoneNumber, imei: asset.mobileDetails?.imei,
              simPackage: asset.mobileDetails?.simPackage,
              simPackagePrice: asset.mobileDetails?.simPackagePrice ? Number(asset.mobileDetails.simPackagePrice) : null,
              simBillingCycle: asset.mobileDetails?.simBillingCycle,
              numberLabel: asset.mobileDetails?.numberLabel ?? null,
              registerOrg: asset.mobileDetails?.registerOrg ?? null,
              softwareVersion: asset.mobileDetails?.softwareVersion ?? null,
              mdmEnrolled: asset.mobileDetails?.mdmEnrolled ?? false,
              simExpiry: asset.mobileDetails?.simExpiry ? asset.mobileDetails.simExpiry.toISOString() : null,
              companyOwned: asset.mobileDetails?.companyOwned ?? true,
              ipAddress: asset.networkDetails?.ipAddress, port: asset.networkDetails?.port, deviceNumber: asset.networkDetails?.deviceNumber,
              label: asset.networkDetails?.label ?? null,
              publicIp: asset.networkDetails?.publicIp, dhcpRange: asset.networkDetails?.dhcpRange,
              macAddress: asset.networkDetails?.macAddress, firmwareVersion: asset.networkDetails?.firmwareVersion,
              loginUser: asset.networkDetails?.loginUser, hasLoginPass: !!asset.networkDetails?.loginPassEnc, hasHikconnectPass: !!asset.networkDetails?.hikconnectPassEnc,
              ispProvider: asset.networkDetails?.ispProvider, ispPackage: asset.networkDetails?.ispPackage,
              ispMonthlyPrice: asset.networkDetails?.ispMonthlyPrice ? Number(asset.networkDetails.ispMonthlyPrice) : null,
              ispContractMonths: asset.networkDetails?.ispContractMonths,
              ispContractEnd: asset.networkDetails?.ispContractEnd ? asset.networkDetails.ispContractEnd.toISOString() : null,
              ispSpeedDown: asset.networkDetails?.ispSpeedDown, ispSpeedUp: asset.networkDetails?.ispSpeedUp,
              simNumber: asset.networkDetails?.simNumber ?? null,
              simRenewalDate: asset.networkDetails?.simRenewalDate ? asset.networkDetails.simRenewalDate.toISOString() : null,
              deskPhoneNumber: asset.phoneDetails?.phoneNumber ?? null,
              printerType: asset.printerDetails?.printerType ?? null,
              tonerCartridges: asset.printerDetails?.tonerCartridges ?? null,
              locationDesc: asset.tvDetails?.locationDesc ?? null,
              customData: (asset.customData as Record<string, string> | null) ?? {},
            }} />
            <AssetActions
              assetId={asset.id}
              assetIdStr={asset.assetId}
              assetLabel={asset.deviceName ?? asset.brand ?? asset.category.nameTh}
              status={asset.status}
              hasUser={!!asset.assignedEmployee}
              departments={departments}
              revalidatePaths={[revalidatePath]}
              receiverNames={receiverNames}
              locations={assetLocations}
              needsDisposal={isComputer}
              openRepair={openWholeMachineTicket ? { ticketNo: openWholeMachineTicket.ticketNo, type: openWholeMachineTicket.type } : null}
              autoRepair={repairParam === "1"}
              compact="mobile"
            />
            {placedOnMap && (
              // เครื่องที่วางบนผังอาคารแล้ว (อุปกรณ์บนผัง — CONTEXT.md): เปิดผังที่ชั้นนั้นและเลือกเครื่องให้
              <Button asChild variant="outline" size="sm" className="gap-1 text-xs"><Link href={`/network/floorplan?asset=${encodeURIComponent(asset.assetId)}`}><MapPin className="h-3.5 w-3.5" aria-hidden="true" /> ดูตำแหน่งบนผัง</Link></Button>
            )}
            {operator.isSystemAdmin && (
              <div className="hidden sm:contents">
                <RecodeAssetButton
                  asset={{
                    id: asset.id, assetId: asset.assetId, deviceName: asset.deviceName,
                    model: [asset.brand, asset.series].filter(Boolean).join(" ") || null, serialNo: asset.serialNo,
                    place: asset.location, holder: asset.assignedEmployee?.fullName ?? null, departmentId: asset.departmentId,
                  }}
                  departments={departments.map((d) => ({ id: d.id, name: d.name }))}
                />
              </div>
            )}
            {canDelete && (
              <div className="hidden sm:contents">
                <DeleteAssetButton assetId={asset.id} assetIdCode={asset.assetId} categoryHref={assetCategoryHref(asset.category.code)} />
              </div>
            )}
                    </div>
                  </header>
                </div>

                <section className="nx-card nxai-now" aria-label="สถานะตอนนี้">
                  {transferOut || asset.status === "transferred" ? (
                    // เครื่องโอนออกแล้ว — ที่อยู่ในทะเบียนคือที่เดิมก่อนส่งมอบ ไม่ใช่ที่อยู่ตอนนี้
                    <NowCell
                      title="ออกไปอยู่กับ"
                      head={transferOut?.destination ?? "หน่วยงานนอกองค์กร"}
                      lines={[
                        transferOut ? `${transferOut.kind === "sell" ? "ขาย" : "ยกให้"} · ส่งมอบ ${formatDate(transferOut.handoverDate ?? transferOut.createdAt)}` : null,
                        placeText ? `เดิมอยู่ที่ ${placeText}` : null,
                      ]}
                    />
                  ) : (
                    <NowCell
                      title={holderName ? "อยู่กับ" : "อยู่ที่"}
                      head={holderName ?? placeText ?? asset.department?.name ?? "ยังไม่ระบุที่อยู่"}
                      lines={[
                        [holderName ? placeText : null, holderName || placeText ? asset.department?.name : null].filter(Boolean).join(" · "),
                        asset.site?.name,
                      ]}
                    />
                  )}
                  <NowCell
                    title={isComputer ? "ประกันตัวเครื่อง" : "ประกัน"} head={warNow.head}
                    tone={asset.status === "transferred" ? undefined : warNow.tone}
                    lines={asset.status === "transferred" ? [...warNow.lines, "เครื่องอยู่กับผู้รับแล้ว"] : warNow.lines}
                  />
                  {agentDevice ? (
                    <NowCell
                      title="สภาพจาก Agent"
                      head={agentSeen ? `รายงานล่าสุด ${agentSeen}` : "ยังไม่เคยรายงาน"}
                      lines={[
                        [agentDevice.osName?.replace(/^Microsoft /, ""), agentDevice.osRelease].filter(Boolean).join(" "),
                        [agentDevice.lastBootAt ? `เปิดเครื่องล่าสุด ${formatDateTime(agentDevice.lastBootAt)}` : null, agentDevice.agentVersion ? `Agent ${agentDevice.agentVersion}` : null].filter(Boolean).join(" · "),
                      ]}
                    />
                  ) : (
                    <NowCell
                      title="การใช้งาน"
                      head={asset.dateAdded ? `ใช้มา ${ageLabel}` : "ยังไม่ระบุวันที่รับเข้า"}
                      lines={[
                        repairAgg.repairCount > 0 ? `ซ่อมมาแล้ว ${repairAgg.repairCount} ครั้ง · ${formatCurrency(repairAgg.totalCost)}` : "ยังไม่เคยซ่อม",
                        asset.dateAdded ? `รับเข้า ${formatDate(asset.dateAdded)}` : "ไม่มีวันที่ จึงยังคิดอายุเครื่องไม่ได้",
                      ]}
                    />
                  )}
                </section>

                {/* แถบ "กำลังส่งซ่อม" — อนุมานจากใบซ่อมที่เปิดอยู่ ไม่ใช่ asset.status
                    (มีเคสจริงที่เครื่องถูกตีกลับเป็น spare ทั้งที่ใบยังเปิด แล้วไม่มีที่ไหนบอกว่าเครื่องอยู่ที่ร้าน) */}
                {openWholeMachineTicket && (() => {
                  const overdue = overdueDaysOf(openWholeMachineTicket.expectedReturn, nowMs);
                  return (
                    <div className={cn("nxai-ban", overdue > 0 && "crit")} role="status">
                      <b>เครื่องนี้กำลังส่งซ่อม</b>
                      <span className="nxai-mono">{openWholeMachineTicket.ticketNo}</span>
                      {openWholeMachineTicket.sentDate && <span>ส่ง {formatDate(openWholeMachineTicket.sentDate)}</span>}
                      {openWholeMachineTicket.expectedReturn && (
                        <span>คาดคืน {formatDate(openWholeMachineTicket.expectedReturn)}{overdue > 0 && <b> · เกินกำหนด {overdue} วัน</b>}</span>
                      )}
                      <Link href={`/repairs/${openWholeMachineTicket.ticketNo}`}>ดูใบซ่อม</Link>
                    </div>
                  );
                })()}

                {/* แถบ "ออกจากองค์กรแล้ว" — เครื่องที่โอนออก (ยกให้/ขาย) บอกว่าไปอยู่กับใคร เมื่อไร จากแถว disposal ล่าสุดที่เป็นการโอน */}
                {asset.status === "transferred" && (() => {
                  const t = transferOut;
                  return (
                    <div className="nxai-ban" role="status">
                      <b>ออกจากองค์กรแล้ว</b>
                      {t ? (
                        <>
                          <span>{t.kind === "sell" ? "ขายให้" : "ยกให้"} {t.destination ?? "-"}</span>
                          <span>ส่งมอบ {formatDate(t.handoverDate ?? t.createdAt)}</span>
                          {t.recipientPerson && <span>ผู้รับมอบ {t.recipientPerson}</span>}
                          {t.documentNo && <span>เอกสาร <span className="nxai-mono">{t.documentNo}</span></span>}
                          {t.kind === "sell" && t.salePrice != null && <span>ราคาขาย {Number(t.salePrice).toLocaleString("th-TH")} บาท</span>}
                        </>
                      ) : <span>ไม่มีรายละเอียดการส่งมอบ</span>}
                      <Link href={`/assets/item/${asset.assetId}?tab=history#movements`}>ดูประวัติ</Link>
                    </div>
                  );
                })()}

                {life && <AssetLifeline events={life.events} okTo={life.okTo} outFrom={life.outFrom} />}
              </div>
            </div>
          </div>
        </div>

        {/* แท็บหัวข้อ — เดิมหน้านี้เป็นการ์ดเรียงยาว 16 ส่วน (เดสก์ท็อป ~3.7 จอ / มือถือ ~8 จอ) ต้องเลื่อนอ่านทั้งหน้า
            หัวอุปกรณ์ + ปุ่มดำเนินการ + การ์ดสรุป + แบนเนอร์ส่งซ่อม อยู่เหนือแท็บเสมอ · แท็บอยู่ใน URL (?tab=)
            ทุกแท็บเรนเดอร์พร้อมกันแล้วสลับ hidden — พิมพ์ (Ctrl+P) ได้เฉพาะแท็บที่เปิด · กราฟในแท็บซ่อนต้องครอบ <VisibleOnce> */}
        <AssetItemTabs label="หัวข้อข้อมูลอุปกรณ์" tabs={[
          {
            key: "overview", label: "ภาพรวม",
            content: (
              <div className={nxFontVars}>
                <div className="nasx nxai-pane">
                  <div className="nxr nxai">
                    <div className="nxr-wrap">
                      <div className="nxai-cols">
                        <div className="nxai-col">
                          {machineMap && (
                            <AssetDeviceMap map={machineMap} selfName={headName} source={mapSource}
                              actions={<LinkDeviceDialog parentAssetId={asset.id} revalidatePath={revalidatePath} />} />
                          )}

                          <div className="nxai-pair">
                            {/* สองกองอิสระ ไม่ยืดการ์ดให้สูงเท่ากัน: คอมพิวเตอร์ = ระบบ/สเปค | ทะเบียน/ของเฉพาะหมวด · หมวดอื่น = ทะเบียน | ของเฉพาะหมวด
                                กองขวาว่าง (ไม่มีของเฉพาะหมวด) → กองซ้ายกว้างเต็ม (กฎ :empty ใน nx-asset-item.css) */}
                            <div className="nxai-col">
                              {isComputer ? (
                                <>
                            {/* ระบบและลิขสิทธิ์ — ค่าจาก Agent (ถ้าผูกอยู่และมีสิทธิ์ดู) คู่กับค่าที่กรอกเองในทะเบียน
                                EDR มีสองแถวโดยตั้งใจ: Agent ตรวจจับเอง กับที่บันทึกมือ อาจไม่ตรงกัน */}
                            {isComputer && (spec || agentDevice) && (
                              <AssetSection id="spec" title="ระบบและลิขสิทธิ์"
                                note={agentDevice?.lastPatchAt ? `แพตช์ล่าสุด ${[agentDevice.lastPatchKb, fmtShort(agentDevice.lastPatchAt)].filter(Boolean).join(" · ")}` : agentDevice ? "จาก Agent และทะเบียน" : "ตามที่บันทึกไว้ในทะเบียน"}>
                                <dl className="nxai-kv">
                                  {agentDevice?.osName && (
                                    <Kv label="Windows" note={[
                                      agentDevice.osBuild ? `build ${agentDevice.osBuild}${agentDevice.osUbr != null ? `.${agentDevice.osUbr}` : ""}` : null,
                                      agentDevice.osGenuine === true ? "ลิขสิทธิ์แท้" : agentDevice.osGenuine === false ? "ไม่ผ่านการตรวจลิขสิทธิ์" : null,
                                      agentDevice.osLicenseChannel,
                                    ].filter(Boolean).join(" · ")}>
                                      {[agentDevice.osName.replace(/^Microsoft /, ""), agentDevice.osRelease].filter(Boolean).join(" ")}
                                    </Kv>
                                  )}
                                  {spec?.osLicenseType && <Kv label="OS License (ทะเบียน)">{spec.osLicenseType}</Kv>}
                                  {spec?.osProductKey && <Kv label="Windows Key"><RevealField assetId={asset.id} field="osProductKey" hasValue /></Kv>}
                                  {licenseKeyRows.map((k) => (
                                    <Kv key={`lk${k.id}`} label="ใช้สิทธิ์" note={[`คีย์ ${k.keyMasked}`, k.license.cancelledAt ? "ใบสิทธิ์ยกเลิกแล้ว" : null].filter(Boolean).join(" · ")}>
                                      <Link href={`/software/${k.license.id}`} className="underline underline-offset-4">
                                        {[k.license.parent?.softwareName, k.license.softwareName].filter(Boolean).join(" · ") || "ลิขสิทธิ์ซอฟต์แวร์"}
                                      </Link>
                                    </Kv>
                                  ))}
                                  {agentDevice?.officeName && (
                                    <Kv label="Office" note={[agentDevice.officeGenuine === false ? "ไม่ผ่านการตรวจลิขสิทธิ์" : null, agentDevice.officeChannel].filter(Boolean).join(" · ")}>
                                      {agentDevice.officeName}
                                    </Kv>
                                  )}
                                  {spec?.msProductKey && <Kv label="MS Product Key"><RevealField assetId={asset.id} field="msProductKey" hasValue /></Kv>}
                                  {agentDevice && (
                                    <Kv label="ป้องกันไวรัส" note={agentDevice.firewallEnabled == null ? null : agentDevice.firewallEnabled ? "ไฟร์วอลล์เปิด" : "ไฟร์วอลล์ปิด"}>
                                      <span className={cn("nxai-pill", agentDevice.edrInstalled ? "ok" : "warn")}>
                                        {agentDevice.edrInstalled ? `${agentDevice.edrProductName ?? "EDR"} ติดตั้งแล้ว` : "Agent ไม่พบ EDR"}
                                      </span>
                                    </Kv>
                                  )}
                                  {spec && <Kv label="EDR (บันทึกเอง)">{spec.edrInstalled ? "ติดตั้งแล้ว" : "ยังไม่ติดตั้ง"}</Kv>}
                                  {agentDevice?.bitlockerStatus && (
                                    <Kv label="เข้ารหัสดิสก์" note={agentDevice.tpmPresent === false ? "เครื่องไม่มี TPM" : agentDevice.tpmVersion ? `TPM ${agentDevice.tpmVersion}` : null}>
                                      {agentDevice.bitlockerStatus === "FullyEncrypted" ? <span className="nxai-pill ok">BitLocker เปิดอยู่</span>
                                        : agentDevice.bitlockerStatus === "FullyDecrypted" ? <span className="nxai-pill warn">BitLocker ยังไม่เปิด</span>
                                        : <span>{agentDevice.bitlockerStatus}</span>}
                                    </Kv>
                                  )}
                                  {spec?.anyDeskId && <Kv label="AnyDesk ID">{mono(spec.anyDeskId)}</Kv>}
                                  {spec?.anyDeskPass && <Kv label="AnyDesk Pass"><RevealField assetId={asset.id} field="anyDeskPass" hasValue /></Kv>}
                                  {spec?.ubuntuId && <Kv label="Ubuntu ID">{mono(spec.ubuntuId)}</Kv>}
                                  {spec?.ubuntuPass && <Kv label="Ubuntu Pass"><RevealField assetId={asset.id} field="ubuntuPass" hasValue /></Kv>}
                                  {spec?.omId && <Kv label="OM ID"><RevealField assetId={asset.id} field="omId" hasValue /></Kv>}
                                  {spec?.omPass && <Kv label="OM Pass"><RevealField assetId={asset.id} field="omPass" hasValue /></Kv>}
                                </dl>
                              </AssetSection>
                            )}
                            {/* คอมพิวเตอร์ที่ยังไม่มีสเปค */}
                            {isComputer && !spec && !agentDevice && (
                              <AssetSection id="spec" title="ระบบและลิขสิทธิ์" note="ยังไม่มีข้อมูล">
                                <p className="nxai-empty">ยังไม่มีข้อมูลสเปคเครื่อง (CPU / RAM / VGA / OS) กด “แก้ไข” ด้านบนเพื่อเพิ่ม ช่วยให้รายงานอัปเกรดและการตรวจสอบครบถ้วน</p>
                              </AssetSection>
                            )}

                            {specRows.length > 0 && (
                              <AssetSection title="สเปคที่บันทึกไว้เพิ่มเติม" note="ค่าที่กรอกเอง">
                                <dl className="nxai-kv">{specRows.map(([l, v], i) => <Kv key={i} label={l}>{v}</Kv>)}</dl>
                              </AssetSection>
                            )}

                            {/* ประกันรายชิ้นส่วน — เมื่อมีชิ้นส่วนที่ประกันคนละเวลา (กันสับสนกับประกันตัวเครื่อง) */}
                            {isComputer && componentWarranties.length > 0 && (
                              <AssetSection title="ประกันรายชิ้นส่วน" note="แยกจากประกันตัวเครื่อง">
                                <dl className="nxai-kv">
                                  {componentWarranties.map((c) => (
                                    <Kv key={c.id} label={c.label}>
                                      <span>{formatDate(c.warrantyEnd)}{c.serialNo && <span className="nxai-mono nxai-dim"> · {c.serialNo}</span>}</span>
                                      <span className={cn("nxai-pill", c.daysLeft < 0 ? "crit" : c.daysLeft <= W.component ? "warn" : "ok")}>{c.daysLeft >= 0 ? `เหลือ ${c.daysLeft} วัน` : "หมดแล้ว"}</span>
                                    </Kv>
                                  ))}
                                </dl>
                              </AssetSection>
                            )}
                                </>
                              ) : registryCard}
                            </div>
                            <div className="nxai-col">
                              {isComputer && registryCard}
                            {(catRows.length > 0 || hasLogin || !!net?.hikconnectPassEnc || ispRows.length > 0) && (
                              <AssetSection title={`ข้อมูลเฉพาะของ${asset.category.nameTh}`}>
                                {catRows.length > 0 && <dl className="nxai-kv">{catRows.map(([l, v, n], i) => <Kv key={i} label={l} note={n}>{v}</Kv>)}</dl>}
                                {/* รหัสล็อกอิน + ISP (คลินิก/เครือข่าย) */}
                                {hasLogin && net && (
                                  <>
                                    <h3 className="nxai-sub">รหัสล็อกอินอุปกรณ์</h3>
                                    <dl className="nxai-kv">
                                      {net.loginUser && <Kv label="ผู้ใช้">{mono(net.loginUser)}</Kv>}
                                      <Kv label="รหัสผ่าน"><RevealField assetId={asset.id} source="network" hasValue={!!net.loginPassEnc} /></Kv>
                                    </dl>
                                  </>
                                )}
                                {net?.hikconnectPassEnc && (
                                  <>
                                    <h3 className="nxai-sub">Hikconnect</h3>
                                    <dl className="nxai-kv"><Kv label="รหัสผ่าน"><RevealField assetId={asset.id} source="hikconnect" hasValue /></Kv></dl>
                                  </>
                                )}
                                {ispRows.length > 0 && (
                                  <>
                                    <h3 className="nxai-sub">อินเทอร์เน็ต / ISP</h3>
                                    <dl className="nxai-kv">{ispRows.map(([l, v], i) => <Kv key={i} label={l}>{v}</Kv>)}</dl>
                                  </>
                                )}
                              </AssetSection>
                            )}

                            {/* Custom fields (category-specific) */}
                            {asset.category.customFields.length > 0 && (
                              <AssetSection title="ข้อมูลเพิ่มเติม">
                                <dl className="nxai-kv">
                                  {asset.category.customFields.map((def) => {
                                    const v = customData[def.key];
                                    return v == null || v === "" ? <KvBlank key={def.key} label={def.label} /> : <Kv key={def.key} label={def.label}>{String(v)}</Kv>;
                                  })}
                                </dl>
                              </AssetSection>
                            )}

                            </div>
                          </div>
                        </div>

                        <aside className="nxai-col">
                          {/* รูปอยู่บนสุดของแถบข้าง (จอแคบแถบข้างขึ้นก่อนเนื้อหา) — เปิดหน้ามาเห็นทันที ผู้ใช้สั่ง 2569-10-08 */}
                          <AssetSection title="รูปประจำเครื่อง">
                            <AssetPhoto assetId={asset.id} imageUrl={photoUrl} />
                          </AssetSection>
                          <AssetTodo items={todo} />
                          <AssetHolder holder={holderView} typedName={typedHolder} />
                          {/* ห้อง + ยืม-คืน: ค่าที่คนเดินตรวจแก้บ่อย อยู่แถบข้างให้เห็นตั้งแต่จอแรก */}
                          <AssetSection id="location" title="ที่ตั้งและการยืม">
                            <dl className="nxai-kv">
                              {placeText ? <Kv label="สถานที่">{placeText}</Kv> : <KvBlank label="สถานที่" />}
                              <Kv label="ห้องในผังชั้น">
                                <RoomSelector
                                  assetId={asset.id}
                                  currentRoomId={asset.floorRoom?.id ?? null}
                                  currentRoomLabel={asset.floorRoom ? `${asset.floorRoom.floorPlan.name} · ${asset.floorRoom.label ?? "(ไม่ตั้งชื่อ)"}` : null}
                                  rooms={roomOptions}
                                />
                              </Kv>
                              {portConnection && (
                                <Kv label="พอร์ตเครือข่าย" note={[portConnection.roomLabel, portConnection.wallJack].filter(Boolean).join(" · ")}>
                                  <span>
                                    พอร์ต {portConnection.portNumber} ของ{" "}
                                    <Link className="nxai-add" href={`/assets/item/${portConnection.switchAsset.assetId}`}>
                                      {[portConnection.switchAsset.assetId, portConnection.switchAsset.deviceName ?? portConnection.switchAsset.brand].filter(Boolean).join(" · ")}
                                    </Link>
                                  </span>
                                </Kv>
                              )}
                            </dl>
                            <LoanableToggle assetId={asset.id} isLoanable={asset.isLoanable} loanAccessories={asset.loanAccessories} />
                          </AssetSection>
                        </aside>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            ),
          },
          {
            key: "maintenance", label: "ซ่อม & บำรุง", count: asset.repairTickets.length + asset.maintenanceVisits.length,
            content: (
              <div className={nxFontVars}>
                <div className="nasx nxai-pane">
                  <div className="nxr nxai">
                    <div className="nxr-wrap">
                      {/* ตัวเลขสรุป — งานซ่อมสะสม / ค่าซ่อมสะสม / MTTR / TCO
                          ขึ้นเฉพาะเมื่อมีอะไรให้ดูจริง: เครื่องส่วนใหญ่ไม่มีประวัติซ่อมและไม่มีราคา ตัวเลขจะเป็น 0 / ฿0 / — เกือบทุกเครื่อง */}
                      {(repairAgg.repairCount > 0 || Number(asset.purchasePrice ?? 0) > 0) && (
                        <section className="nx-card nxai-now four" aria-label="สรุปงานซ่อมและต้นทุน">
                          <NowCell title="งานซ่อมสะสม" head={`${repairAgg.repairCount} ครั้ง`} lines={["ตลอดอายุการใช้งาน"]} />
                          <NowCell title="ค่าซ่อมสะสม" head={formatCurrency(repairAgg.totalCost)} lines={[
                            asset.purchasePrice && Number(asset.purchasePrice) > 0
                              ? `${((repairAgg.totalCost / Number(asset.purchasePrice)) * 100).toFixed(0)}% ของราคาซื้อ`
                              : "รวมใบซ่อม ช่างนอก และวัสดุสิ้นเปลือง",
                          ]} />
                          <NowCell title="เวลาซ่อมเฉลี่ย (MTTR)"
                            head={mttrReport.overall.count > 0 ? `${mttrReport.overall.mean!.toFixed(1)} วัน` : "ยังไม่มี"}
                            lines={[mttrReport.overall.count > 0 ? `จากใบที่ปิดแล้ว ${mttrReport.overall.count} ใบ` : "ยังไม่มีใบซ่อมที่ปิดงาน"]} />
                          <NowCell title="ต้นทุนรวม (TCO)" head={formatCurrency(tco)}
                            lines={[dep ? `มูลค่าคงเหลือ (NBV) ${formatCurrency(dep.nbv)}` : "ราคาซื้อ + ค่าซ่อมสะสม"]} />
                        </section>
                      )}

                      {/* สองกองอิสระ: งานที่เกิดขึ้นกับเครื่อง (ใบซ่อม · ช่างเข้าหน้างาน) | การตรวจและสาเหตุ (ตรวจประจำปี · สาเหตุที่แท้จริง) */}
                      <div className="nxai-pair wide">
                        <div className="nxai-col">
                          {/* เครื่องพิมพ์ต้องการช่างเข้าซ่อมบำรุงบ่อย — ขึ้นก่อนใบซ่อม */}
                          {isPrinter && (
                            <MaintenanceHistoryCard assetDbId={asset.id} assetIdStr={asset.assetId} assetLabel={assetLabel}
                              visits={maintenanceVisits} vendors={vendors} expenseContexts={expenseContexts} />
                          )}
                          {/* ตัวเลขในหัวการ์ดเป็นตัวเดียวกับคอลัมน์ "ซ่อม" ในตารางรายการ + dashboard เครื่องเสียเยอะ (getAssetRepairAggregates) —
                              นับทุกใบที่ไม่ยกเลิก (รวมที่กำลังซ่อมอยู่) + visit corrective ไม่กรองด้วยค่าใช้จ่าย */}
                          <AssetSection id="repairs" title="งานซ่อม / เคลม"
                            note={repairAgg.repairCount > 0 ? `ซ่อม ${repairAgg.repairCount} ครั้ง${repairAgg.repairCost > 0 ? ` · ${formatCurrency(repairAgg.repairCost)}` : ""}` : "ยังไม่เคยซ่อม"}>
                            {asset.repairTickets.length === 0 ? (
                              <p className="nxai-empty">เครื่องนี้ยังไม่มีใบซ่อมหรือใบเคลม</p>
                            ) : (
                              <ul className="nxai-items">
                                {asset.repairTickets.map((t) => {
                                  const active = isOpenRepairStatus(t.status);
                                  // ใบซ่อมเฉพาะชิ้นส่วน — ต้องส่งข้อมูลชิ้นให้ครบ ไม่งั้นปุ่ม "รับคืน" เปิดหน้าต่างของทั้งเครื่อง
                                  // แล้ว closeRepair ปฏิเสธใบชิ้นส่วน (ทางตัน) — ส่งชุดเดียวกับหน้าใบซ่อม /repairs/[ticketNo]
                                  const comp = t.assetComponentId != null ? asset.components.find((c) => c.id === t.assetComponentId) ?? null : null;
                                  return (
                                    <li key={t.id}>
                                      <div className="nxai-item-m">
                                        <p>
                                          <Link className="nxai-add nxai-mono" href={`/repairs/${t.ticketNo}`}>{t.ticketNo}</Link>
                                          <span className={cn("nxai-pill", active ? "warn" : t.status === "returned" ? "ok" : "")}>{active ? "รอรับคืน" : REPAIR_STATUS_LABEL[t.status] ?? t.status}</span>
                                          <span className="nxai-dim">
                                            {[REPAIR_TYPE_LABEL_SHORT[t.type] ?? t.type, t.type === "claim" && t.claimOutcome ? CLAIM_OUTCOME_LABEL[t.claimOutcome] : null, formatDate(t.sentDate ?? t.createdAt)].filter(Boolean).join(" · ")}
                                          </span>
                                        </p>
                                        <span>{[t.symptom, t.vendorName].filter(Boolean).join(" · ") || "ไม่ได้ระบุอาการ"}</span>
                                        {/* ตั๋วปิดแล้วโชว์ค่าจริง — ยังเปิดอยู่โชว์ค่าประมาณการ (คนละฟิลด์ ดู CONTEXT.md "Estimated Cost vs Actual Cost") */}
                                        {t.status === "returned"
                                          ? t.cost != null && <b>{formatCurrency(Number(t.cost))}</b>
                                          : t.estimatedCost != null && <span>ประมาณ {formatCurrency(Number(t.estimatedCost))}</span>}
                                      </div>
                                      <div className="nxai-row">
                                        <RepairDetailDialog ticket={repairFull.get(t.id)!} />
                                        {active && (
                                          <RepairActions id={t.id} estimatedCost={t.estimatedCost != null ? Number(t.estimatedCost) : null} receiverNames={receiverNames} departments={departments.map((d) => ({ id: d.id, name: d.name }))} repairType={t.type} initialClaimOutcome={t.claimOutcome} assetDbId={asset.id} categoryCode={asset.category.code}
                                            status={t.status === "open" || t.status === "in_progress" || t.status === "waiting_parts" ? t.status : undefined}
                                            isComponentTicket={t.assetComponentId != null}
                                            componentLabel={comp ? [COMPONENT_LABEL[comp.componentType] ?? comp.componentType, comp.brand, comp.model].filter(Boolean).join(" ") : null}
                                            componentSerialNo={comp?.serialNo ?? null}
                                            componentType={comp?.componentType ?? null}
                                            componentAlreadyOut={comp != null && comp.status !== "active"}
                                            operatorEmail={operator.email} />
                                        )}
                                      </div>
                                    </li>
                                  );
                                })}
                              </ul>
                            )}
                            <div className="nxai-row">
                              <OpenRepairDialog
                                categories={repairCats}
                                prefillAsset={{ id: asset.id, assetId: asset.assetId, label: asset.deviceName ?? asset.brand ?? asset.category.nameTh }}
                                defaultType="claim"
                                triggerLabel="เปิดเคลมประกัน"
                                triggerVariant="ghost"
                                vendorNames={vendors.map((v) => v.name)}
                                vendors={vendors}
                                departments={departments.map((d) => ({ id: d.id, name: d.name }))}
                              />
                              {asset.repairTickets.length > 0 && <DeleteRepairHistoryButton assetId={asset.id} label={asset.assetId} />}
                            </div>
                          </AssetSection>
                          {!isPrinter && (
                            <MaintenanceHistoryCard assetDbId={asset.id} assetIdStr={asset.assetId} assetLabel={assetLabel}
                              visits={maintenanceVisits} vendors={vendors} expenseContexts={expenseContexts} />
                          )}
                        </div>

                        <div className="nxai-col">
                          <AssetSection id="inspection" title="การตรวจเช็คประจำปี"
                            note={asset.inspections.length > 0 ? `ตรวจแล้ว ${asset.inspections.length} ปีงบประมาณ` : "ยังไม่มีผลตรวจ"}>
                            <InspectionPanel
                              assetId={asset.id}
                              inspections={asset.inspections.map((i) => ({ fiscalYear: i.fiscalYear, result: i.result, inspectionDate: i.inspectionDate ? i.inspectionDate.toISOString() : null, notes: i.notes, inspectedByName: i.inspector?.fullName ?? null }))}
                              currentBEYear={currentFiscalYearBE()}
                            />
                          </AssetSection>
                          {/* สาเหตุที่แท้จริง — เอาไว้ใช้กับเครื่องที่ซ่อมซ้ำๆ · แผงนี้ยังเป็นคอมโพเนนต์ธีมเดิม วางในการ์ดของธีม */}
                          <section id="problem-notes" className="nx-card nxai-sec" aria-label="ปัญหาและวิธีแก้">
                            <ProblemNotesCard
                              assetId={asset.id}
                              assetIdStr={asset.assetId}
                              notes={asset.problemNotes.map((n) => ({
                                id: n.id, kind: n.kind, rootCause: n.rootCause, permanentFix: n.permanentFix, resolved: n.resolved,
                                recordedByEmail: n.recordedByEmail, createdAt: n.createdAt.toISOString(),
                              }))}
                            />
                            <RcaEntry
                              className="nxai-legacy flex flex-wrap items-center gap-2 border-t border-border pt-4 text-xs"
                              where={{ assetId: asset.id }}
                              prefill={{ title: `${asset.assetId} เสียซ้ำ`, assetId: asset.id, assetLabel: `${asset.assetId} · ${asset.deviceName ?? asset.brand ?? ""}`.trim() }}
                            />
                          </section>
                        </div>
                      </div>

                      {/* แนวโน้มงานซ่อมและค่าใช้จ่าย — กราฟ 12 เดือน (จอ) + ตารางเดียวกัน (สั่งพิมพ์หน้านี้)
                          ⚠️ กราฟต้องเป็น .screen-only เสมอ — Recharts ที่ไม่มีความกว้างจริงตอนพิมพ์จะวาดว่าง/ผิดสัดส่วน
                          ไม่มีงานและไม่มีค่าใช้จ่ายทั้ง 12 เดือน = ไม่ตั้งการ์ด (กราฟเส้นแบนที่ศูนย์ไม่ได้บอกอะไร) */}
                      {repairTrendPoints.some((pt) => pt.count > 0 || pt.cost > 0) && (
                        <AssetSection id="repair-trend" title="แนวโน้มงานซ่อมและค่าใช้จ่าย" note="12 เดือนล่าสุด">
                          <VisibleOnce className="screen-only">
                            <AssetRepairTrendChart points={repairTrendPoints} />
                          </VisibleOnce>
                          <div className="print-only">
                            <AssetRepairTrendTable points={repairTrendPoints} />
                          </div>
                        </AssetSection>
                      )}

        {/* UPS Battery Replacement History */}
        {asset.upsDetails && (
          <section id="ups-battery" className="nx-card nxai-sec" aria-label="ชุดแบตเตอรี่">
            <UpsBatteryHistory
              assetId={asset.id}
              assetIdStr={asset.assetId}
              knownBrands={upsBatteryBrands}
              currentDetail={{
                batterySerialNo: asset.upsDetails.batterySerialNo,
                batteryReplacementCount: asset.upsDetails.batteryReplacementCount,
                lastBatteryChangeDate: asset.upsDetails.lastBatteryChangeDate ? asset.upsDetails.lastBatteryChangeDate.toISOString() : null,
                nextBatteryChangeDate: asset.upsDetails.nextBatteryChangeDate ? asset.upsDetails.nextBatteryChangeDate.toISOString() : null,
                upsType: asset.upsDetails.upsType,
              }}
              history={asset.upsBatteryReplacements.map((h) => ({
                id: h.id,
                replacedDate: h.replacedDate.toISOString(),
                batteryBrand: h.batteryBrand,
                batterySerialNo: h.batterySerialNo,
                price: h.price ? Number(h.price) : null,
                vendorName: h.vendor?.name ?? null,
                performerName: h.performer?.fullName ?? null,
                nextDueDate: h.nextDueDate ? h.nextDueDate.toISOString() : null,
                notes: h.notes,
                repairTicketId: h.repairTicketId,
                repairTicketNo: h.repairTicket?.ticketNo ?? null,
                batteries: h.batteries.map((b) => ({
                  id: b.id,
                  serialNo: b.serialNo,
                  warrantyNo: b.warrantyNo,
                  warrantyEnd: b.warrantyEnd ? b.warrantyEnd.toISOString() : null,
                  price: b.price ? Number(b.price) : null,
                })),
              }))}
              vendors={vendors}
              employees={(itEmployees.length ? itEmployees : employees).map((e) => ({ id: e.id, name: e.fullName }))}
              allTickets={allRepairTickets}
            />
          </section>
        )}
        {/* Printer Toner Replacement History */}
        {asset.category.code === "14" && (
          <section id="toner" className="nx-card nxai-sec" aria-label="ตลับหมึก">
            <PrinterTonerHistory
              assetId={asset.id}
              history={asset.printerTonerReplacements.map((h) => ({
                id: h.id,
                replacedDate: h.replacedDate.toISOString(),
                cartridgeModel: h.cartridgeModel,
                color: h.color,
                quantity: h.quantity,
                serialNo: h.serialNo,
                price: h.price ? Number(h.price) : null,
                pageCount: h.pageCount,
                vendorName: h.vendor?.name ?? null,
                performerName: h.performer?.fullName ?? null,
                repairTicketNo: h.repairTicket?.ticketNo ?? null,
                notes: h.notes,
              }))}
              vendors={vendors}
              openTickets={openTickets}
            />
          </section>
        )}
                    </div>
                  </div>
                </div>
              </div>
            ),
          },
          {
            key: "parts", label: "ชิ้นส่วน", count: (isComputer ? asset.components.length : 0) + asset.linkedChildren.length,
            content: (
              <div className={nxFontVars}>
                <div className="nasx nxai-pane">
                  <div className="nxr nxai">
                    <div className="nxr-wrap">
                      {/* ชิ้นส่วนในเครื่อง (BOM: ประกันและ S/N รายชิ้น) — ตารางและฟอร์มยังเป็นคอมโพเนนต์ธีมเดิม วางในการ์ดของธีม */}
                      {isComputer && (
                        <section id="bom" className="nx-card nxai-sec" aria-label="ภายในเครื่อง">
            <ComponentBom
              assetId={asset.id}
              assetIdStr={asset.assetId}
              knownBrands={componentBrandRows.reduce<Record<string, string[]>>((acc, r) => {
                if (r.brand) (acc[r.componentType] ??= []).push(r.brand);
                return acc;
              }, {})}
              knownModels={componentModelRows.reduce<Record<string, string[]>>((acc, r) => {
                if (r.model) (acc[r.componentType] ??= []).push(r.model);
                return acc;
              }, {})}
              components={asset.components.map((c) => ({
                id: c.id,
                componentType: c.componentType,
                brand: c.brand,
                model: c.model,
                serialNo: c.serialNo,
                spec: c.spec,
                purchaseDate: c.purchaseDate ? c.purchaseDate.toISOString() : null,
                warrantyEnd: c.warrantyEnd ? c.warrantyEnd.toISOString() : null,
                warrantyAdvice: c.warrantyAdvice,
                price: c.price ? Number(c.price) : null,
                vendorName: c.vendor?.name ?? null,
                status: c.status,
                installedDate: c.installedDate.toISOString(),
                removedDate: c.removedDate ? c.removedDate.toISOString() : null,
                notes: c.notes,
                openTicketId: c.claimTickets[0]?.id ?? null,
                openTicketNo: c.claimTickets[0]?.ticketNo ?? null,
                openTicketType: c.claimTickets[0]?.type ?? null,
                openTicketClaimOutcome: c.claimTickets[0]?.claimOutcome ?? null,
                replacedBySerial: c.replacedBy?.serialNo ?? null,
              })) satisfies ComponentRow[]}
              vendors={vendors}
              ramSlotsTotal={agentDevice?.ramSlotsTotal ?? null}
              operatorEmail={operator.email}
              // BOM Reconciliation Gate (ดู docs/adr/0007-bom-owns-spec-once-tracked.md) — ต้องรู้ค่า
              // สเปคเครื่องปัจจุบันตอนเพิ่ม component ตัวแรกของประเภทนั้น เพื่อเตือนก่อนที่ค่านี้จะถูก
              // sync ทับแบบไม่รู้ตัว
              computerSpec={{
                cpu: spec?.cpu ?? null, ram: spec?.ram ?? null, vga: spec?.vga ?? null,
                storage: spec?.storage ?? null, motherboard: spec?.motherboard ?? null, psu: spec?.psu ?? null,
                caseChassis: spec?.caseChassis ?? null, cooler: spec?.cooler ?? null, otherSpec: spec?.otherSpec ?? null,
              }}
            />
                        </section>
                      )}
                      {/* อุปกรณ์ที่ผูกกับรายการนี้ — ผูกได้ทุกหมวด (เช่น บาร์โค้ดสแกนเนอร์ ↔ แท็บเล็ต)
                          ชิปเฉพาะหมวดดึงจาก ROW_CONFIG ชุดเดียวกับหน้ารายการ เพิ่มชิปที่นั่นแล้วที่นี่ได้ตามเอง */}
                      <AssetSection id="linked-devices" title="อุปกรณ์ที่ผูกกับรายการนี้" note={asset.linkedChildren.length === 0 ? "ยังไม่มี" : `${asset.linkedChildren.length} ชิ้น`}>
                        {asset.linkedChildren.length === 0 ? (
                          <p className="nxai-empty">ยังไม่มีอุปกรณ์ที่ผูก เช่น จอ เครื่องสำรองไฟ หรืออุปกรณ์ที่ใช้คู่กัน</p>
                        ) : (
                          <ul className="nxai-items">
                            {asset.linkedChildren.map((raw) => {
                              const l = toLinkedAssetSummary(raw);
                              const chips = ROW_CONFIG[CODE_TO_ROW_VARIANT[l.categoryCode] ?? "generic"]?.chips(l, nowMs) ?? [];
                              const owner = l.assignedEmployee ? employeeDisplayName(l.assignedEmployee.fullName, l.assignedEmployee.nickname) : null;
                              const warExpired = isExpired(l.warrantyEnd, nowMs);
                              return (
                                <li key={raw.id}>
                                  <div className="nxai-item-m">
                                    <p>
                                      <Link className="nxai-add nxai-mono" href={`/assets/item/${l.assetId}`}>{l.assetId}</Link>
                                      <span className={cn("nxai-pill", STATUS_TONE[l.status])}>{statusLabel(l.status)}</span>
                                      <span className="nxai-dim">{l.categoryName}</span>
                                    </p>
                                    <b>{[l.brand, l.series].filter(Boolean).join(" ") || l.deviceName || "ไม่ระบุรุ่น"}</b>
                                    {(chips.length > 0 || l.serialNo) && (
                                      <span className="nxai-chips">
                                        {chips.map((ch, i) => <span key={i} className={ch.tone === "bad" ? "bad" : undefined}>{ch.label}</span>)}
                                        {l.serialNo && <span className="nxai-mono">S/N {l.serialNo}</span>}
                                      </span>
                                    )}
                                    <span>
                                      {[owner, l.department?.name, l.placeText].filter(Boolean).join(" · ")}
                                      {(owner || l.department || l.placeText) ? " · " : ""}
                                      <span className={warExpired ? "nxai-crit" : undefined}>
                                        {l.warrantyEnd ? `ประกัน${warExpired ? "หมดอายุ" : "ถึง"} ${formatDate(l.warrantyEnd)}` : "ไม่มีข้อมูลประกัน"}
                                      </span>
                                    </span>
                                  </div>
                                  <div className="nxai-row"><UnlinkButton childAssetId={raw.id} revalidatePath={revalidatePath} /></div>
                                </li>
                              );
                            })}
                          </ul>
                        )}
                        <div className="nxai-row"><LinkDeviceDialog parentAssetId={asset.id} revalidatePath={revalidatePath} /></div>
                      </AssetSection>
                    </div>
                  </div>
                </div>
              </div>
            ),
          },
          // ข้อมูลจาก Agent ฉบับเต็ม (ฮาร์ดแวร์ + ความปลอดภัย ชุดเดียวกับหน้า /agent-computers/[id]) — แท็บของตัวเอง เพราะยาวมาก
          // ขึ้นเฉพาะเครื่องที่ผูก Agent และผู้ใช้มีสิทธิ์ agent:view · แผงสองตัวนี้ยังเป็นคอมโพเนนต์ธีมเดิม
          ...(agentDevice ? [{
            key: "agent", label: "ข้อมูลจาก Agent",
            content: (
              <div className={nxFontVars}>
                <div className="nasx nxai-pane">
                  <div className="nxr nxai">
                    <div className="nxr-wrap">
                      <div className={cn("nxai-ban", "plain")} role="status">
                        <span className={cn("nxai-pill", agentDevice.online ? "ok" : "")}>{agentDevice.online ? "ออนไลน์" : "ออฟไลน์"}</span>
                        <span>Heartbeat ล่าสุด {formatDateTime(agentDevice.lastHeartbeatAt)}</span>
                        <Link href={`/agent-computers/${agentDevice.id}`}>เปิดหน้า Agent ของเครื่องนี้</Link>
                      </div>
                      {/* แผงฮาร์ดแวร์และความปลอดภัยชุดเดียวกับหน้า /agent-computers/[id] — ยังเป็นคอมโพเนนต์ธีมเดิม (ย้ายพร้อมหมวดเครื่องมือ IT) */}
                      <div className="nxai-legacy nxai-col">
                        <AgentHardwarePanel device={agentDevice} canWrite={false} />
                        <AgentSecurityPanel device={agentDevice} />
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            ),
          }] : []),
          {
            key: "docs", label: "เอกสาร & สัญญา", count: assetDocs.length + relatedContracts.length,
            content: (
              <div className={nxFontVars}>
                <div className="nasx nxai-pane">
                  <div className="nxr nxai">
                    <div className="nxr-wrap">
                      <div className="nxai-pair wide">
                        <div className="nxai-col"><AssetDocuments assetId={asset.id} docs={assetDocs} /></div>
                        <div className="nxai-col">
                          {/* เฉพาะสัญญาที่ผูกกับเครื่องนี้จริง (ContractAsset) — ดูคอมเมนต์ที่ query ด้านบน */}
                          <AssetSection id="contracts" title="สัญญาที่เกี่ยวข้อง" note={relatedContracts.length === 0 ? "ยังไม่มี" : `${relatedContracts.length} ฉบับ`}>
                            {relatedContracts.length === 0 ? (
                              <p className="nxai-empty">ยังไม่มีสัญญาที่ผูกกับเครื่องนี้ ผูกได้จากหน้าสัญญา</p>
                            ) : (
                              <ul className="nxai-items">
                                {relatedContracts.map((ct) => {
                                  const left = daysTo(ct.endDate);
                                  const vendorLabel = ct.vendor?.name ?? ct.vendorName ?? "";
                                  return (
                                    <li key={ct.id}>
                                      <div className="nxai-item-m">
                                        <p>
                                          <Link className="nxai-add nxai-mono" href={`/contracts/${ct.contractNo}`}>{ct.contractNo}</Link>
                                          <span className={cn("nxai-pill", left < 0 ? "crit" : left <= CONTRACT_EXPIRY_WINDOW_DAYS ? "warn" : "ok")}>
                                            {left < 0 ? `หมดแล้ว ${Math.abs(left)} วัน` : `หมด ${formatDate(ct.endDate)}`}
                                          </span>
                                        </p>
                                        <b>{ct.title}</b>
                                        <span>{[CONTRACT_KIND_LABEL[ct.kind], vendorLabel].filter(Boolean).join(" · ")}</span>
                                        {(ct.contactName || ct.contactPhone || ct.contactEmail) && (
                                          <span>
                                            {ct.contactName}{ct.contactName && (ct.contactPhone || ct.contactEmail) ? " · " : ""}
                                            {ct.contactPhone && <a className="nxai-add" href={`tel:${ct.contactPhone}`}>{ct.contactPhone}</a>}
                                            {ct.contactPhone && ct.contactEmail ? " · " : ""}
                                            {ct.contactEmail && <a className="nxai-add" href={`mailto:${ct.contactEmail}`}>{ct.contactEmail}</a>}
                                          </span>
                                        )}
                                      </div>
                                    </li>
                                  );
                                })}
                              </ul>
                            )}
                          </AssetSection>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            ),
          },
          {
            key: "history", label: "ประวัติ", count: movementItems.length + usageSegments.length,
            content: (
              <div className={nxFontVars}>
                <div className="nasx nxai-pane">
                  <div className="nxr nxai">
                    <div className="nxr-wrap">
                      <div className="nxai-pair wide">
                        <div className="nxai-col">
                          <div id="movements">
                            <MovementHistoryCard nowMs={nowMs} movements={movementItems} canCorrect={canCorrect} canDelete={canDelete} assetId={asset.assetId} departments={departments.map((d) => ({ id: d.id, name: d.name }))} locations={assetLocations} />
                          </div>
                          {/* ประวัติการปลดระวาง — โชว์เฉพาะเครื่องที่เคยปลดระวางมาก่อน (retire) */}
                          {asset.disposals.length > 0 && (
                            <AssetSection title="ประวัติการปลดระวาง / โอนออก" note={`${asset.disposals.length} ครั้ง`}>
                              <ul className="nxai-items">
                                {asset.disposals.map((d) => (
                                  <li key={d.id}>
                                    <div className="nxai-item-m">
                                      <p><span>{WIPE_METHOD_LABEL[d.wipeMethod] ?? d.wipeMethod}</span><span className="nxai-dim">{formatDateTime(d.createdAt)}</span></p>
                                      {d.kind !== "scrap" && <span>{d.kind === "sell" ? "ขาย" : "ยกให้"}หน่วยงานนอกองค์กร{d.handoverDate ? ` · ส่งมอบ ${formatDate(d.handoverDate)}` : ""}{d.documentNo ? ` · เอกสาร ${d.documentNo}` : ""}{d.salePrice != null ? ` · ${Number(d.salePrice).toLocaleString("th-TH")} บาท` : ""}</span>}
                                      {d.destination && <span>{d.kind !== "scrap" ? "ผู้รับ" : "ปลายทาง"}: {d.destination}{d.recipientPerson ? ` (${d.recipientPerson})` : ""}</span>}
                                      <span>ผู้ทำ {d.performedByEmail ?? "-"}{d.verifiedByEmail ? ` · ผู้ตรวจสอบ ${d.verifiedByEmail}` : ""}</span>
                                      {d.notes && <span>{d.notes}</span>}
                                    </div>
                                    <div className="nxai-row">
                                      <DisposalRowActions id={d.id} wipeMethod={d.wipeMethod} destination={d.destination} verifiedByEmail={d.verifiedByEmail} notes={d.notes} />
                                    </div>
                                  </li>
                                ))}
                              </ul>
                            </AssetSection>
                          )}
                        </div>
                        <div className="nxai-col">
                          {/* ผู้เคยใช้งาน — สรุปช่วงการถือครองจากรายการเบิก/คืน (ไม่นับรายการที่ถูกยกเลิก) */}
                          <AssetSection id="usage" title="ผู้เคยใช้งาน" note={usageSegments.length === 0 ? "ยังไม่มี" : `${usageSegments.length} ช่วง`}>
                            {usageSegments.length === 0 ? (
                              <p className="nxai-empty">ยังไม่มีรายการเบิกให้ผู้ใช้ในระบบ เครื่องที่นำเข้าจากทะเบียนเดิมพร้อมผู้ถือครองจะเริ่มนับจากการเบิกครั้งถัดไป</p>
                            ) : (
                              <ul className="nxai-items">
                                {usageSegments.map((seg, i) => (
                                  <li key={i}>
                                    <div className="nxai-item-m">
                                      <p><span>{seg.name}</span>{seg.end == null && <span className="nxai-pill ok">ปัจจุบัน</span>}</p>
                                      <span>{seg.dept ? `${seg.dept} · ` : ""}{formatDate(seg.start)} ถึง {seg.end ? formatDate(seg.end) : "ปัจจุบัน"}</span>
                                    </div>
                                  </li>
                                ))}
                              </ul>
                            )}
                          </AssetSection>
                          {/* ประวัติการแก้ไขข้อมูล — คนละเรื่องกับประวัติเคลื่อนไหว (ของย้ายมือ) อันนี้คือใครแก้ค่าอะไรในทะเบียนเมื่อไร
                              เช่นเปลี่ยน S/N ตอนเคลมได้เครื่องใหม่ */}
                          <AssetSection id="audit" title="ประวัติการแก้ไขข้อมูล" note={auditLog.length === 0 ? "ยังไม่มี" : auditLog.length >= 50 ? "50 รายการล่าสุด" : `${auditLog.length} รายการ`}>
                            {auditLog.length === 0 ? (
                              <p className="nxai-empty">ยังไม่มีการแก้ไขข้อมูลของเครื่องนี้</p>
                            ) : (
                              <ul className="nxai-items">
                                {auditLog.map((l) => (
                                  <li key={l.id}>
                                    <div className="nxai-item-m">
                                      <p>{AUDIT_ACTION_LABEL[l.action] ?? l.action} · {l.summary ?? "-"}</p>
                                      <span>{l.byEmail ?? "ระบบ"} · {formatDateTime(l.createdAt)}</span>
                                    </div>
                                  </li>
                                ))}
                              </ul>
                            )}
                          </AssetSection>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            ),
          },
        ]} />
    </PageShell>
  );
}
