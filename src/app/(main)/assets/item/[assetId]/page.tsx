import { VISIT_ROUND_SELECT, VISIT_ROUND_ORDER, toVisitRounds, roundSignaturePaths } from "@/lib/queries/visit-rounds";
import { getExpenseCreateContext } from "@/lib/queries/expense-context";
import { assetCategoryHref } from "@/lib/asset-category-routes";
import { notFound } from "next/navigation";
import Link from "next/link";
import { Cpu, Monitor, Package, Zap, Link2, KeyRound, Globe, History, UserRound, HardHat, Wrench, Trash2 as Trash2Icon, Network as NetworkIcon } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { getDepartments, getVendors, getComponentBrands, getComponentModels, getActiveEmployees, getAssetCategories, getItEmployees, getRoomsForSite, getUpsBatteryBrands } from "@/lib/lookups";
import { needsRelation, type CategoryRelation } from "@/lib/assets/category-relations";
import { PageShell } from "@/components/layout/page-shell";
import { UrlTabs } from "@/components/ui/url-tabs";
import { VisibleOnce } from "@/components/ui/visible-once";
import { Card } from "@/components/ui/card";
import { AssetActions } from "@/components/assets/asset-actions";
import { RepairCountBadge } from "@/components/assets/repair-count-badge";
import { REPAIR_TYPE_LABEL_SHORT, REPAIR_TYPE_BADGE_CLASS } from "@/lib/repair-type";
import { CLAIM_OUTCOME_LABEL } from "@/lib/claim-outcome";
import { REPAIR_STATUS_LABEL, isOpenRepairStatus, OPEN_TICKET_WHERE } from "@/lib/repair-status";
import { LinkDeviceDialog } from "@/components/assets/link-device-dialog";
import { UnlinkButton } from "@/components/assets/unlink-button";
import { LinkedAssetCard } from "@/components/assets/linked-asset-card";
import { overdueDaysOf } from "@/components/assets/open-repair-chip";
import { LINKED_ASSET_SELECT, toLinkedAssetSummary } from "@/lib/assets/linked-asset-summary";
import { RevealField } from "@/components/assets/reveal-field";
import { DisposalRowActions } from "@/components/assets/disposal-row-actions";
import { type MovementItem } from "@/components/assets/movement-timeline";
import { MovementHistoryCard } from "@/components/assets/movement-history-card";
import { hasCap, getOperator } from "@/lib/actions/_session";
import { getAssetFieldOptions } from "@/lib/actions/assets";
import { AssetPhoto } from "@/components/assets/asset-photo";
import { AssetInfoFields, type InfoFieldItem } from "@/components/assets/asset-info-fields";
import { AssignedEmployeeCard } from "@/components/assets/assigned-employee-card";
import { AssetDocuments } from "@/components/assets/asset-documents";
import { AssetEditDialog } from "@/components/assets/asset-edit-dialog";
import { CopyAssetButton } from "@/components/assets/copy-asset-button";
import { DeleteAssetButton } from "@/components/assets/delete-asset-button";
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
import { SectionCard } from "@/components/ui/section-card";
import { AuditTrailList } from "@/components/audit/audit-trail-list";
import { StatTile, STAT_TILE_ACCENTS } from "@/components/ui/stat-tile";
import { Receipt, Timer, TrendingUp } from "lucide-react";
import { formatDate, formatDateTime, formatCurrency, currentFiscalYearBE, cn, employeeDisplayName } from "@/lib/utils";
import { timeAgo } from "@/lib/utils/time-ago";
import { formatAge } from "@/lib/age-format";
import { getUsefulLife, calcNBV } from "@/lib/utils/depreciation";
import { RcaEntry } from "@/components/rca/rca-entry";
import { ProblemNotesCard } from "@/components/assets/problem-note-dialog";
import { RelatedContractsCard } from "@/components/contracts/related-contracts-card";
import { LoanableToggle } from "@/components/assets/loanable-toggle";
import { WIPE_METHOD_LABEL, WIPE_METHOD_BADGE } from "@/lib/wipe-method";
import { getNameMap } from "@/lib/user-names.server";
import { resolveName } from "@/lib/user-names";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { getAgentDevice } from "@/lib/agent-computers-query";
import { AgentHardwarePanel } from "@/components/agent-computers/agent-hardware-panel";
import { AgentSecurityPanel } from "@/components/agent-computers/agent-security-panel";
import { ChevronLeft } from "lucide-react";
import { nxFontVars } from "@/styles/nx-fonts";
import { NxFx } from "@/components/nx/nx-fx";
import { AssetDeviceMap, AssetLifeline, AssetTodo, NowCell } from "@/components/assets/asset-item-nx";
import { deviceMap, fmtShort, lifeline, todoItems, warrantyNow, type AgentLite } from "@/components/assets/asset-item-nx.pure";
import { STATUS_TONE, statusLabel, isBlankValue } from "@/components/assets/asset-list-nx.pure";
import { COMPONENT_TYPE_LABEL } from "@/lib/asset-component-spec";

const CAT_ICON: Record<string, typeof Cpu> = {
  "01": Cpu, "02": Monitor, "05": Zap,
};

const ACQUISITION_TH: Record<string, string> = {
  purchase: "ซื้อ (จัดซื้อ)", from_stock: "แปลงจากคลัง", donation: "รับบริจาค", transfer: "โอนย้าย",
};

/** ป้ายภาพรวมด่วน — สี tone: neutral/good/warn/bad */
function Chip({ label, value, tone = "neutral" }: { label: string; value: React.ReactNode; tone?: "neutral" | "good" | "warn" | "bad" }) {
  const cls = {
    neutral: "border-border bg-foreground/[0.03] text-foreground",
    good: "border-primary/25 bg-primary/10 text-primary",
    warn: "border-warm/25 bg-warm/10 text-warm",
    bad: "border-destructive/25 bg-destructive/10 text-destructive",
  }[tone];
  return (
    <div className={`rounded-xl border px-3 py-2 ${cls}`}>
      <p className="text-2xs uppercase tracking-wider opacity-70">{label}</p>
      <p className="mt-0.5 font-manrope text-sm font-bold tabular-nums">{value}</p>
    </div>
  );
}

/** Fact — คู่ "ป้าย: ค่า" แบบอ่านอย่างเดียว คนละเรื่องกับ <Field> ของฟอร์ม (ui/field.tsx) ที่ใช้ครอบ
 *  control ให้กรอกได้ — เดิมชื่อ Field เหมือนกันจนอ่านเผินๆ แยกไม่ออก (เปลี่ยนชื่อ 2569-09-16) */
function Fact({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <p className="text-xs uppercase tracking-wider text-muted-foreground">{label}</p>
      <p className="text-sm text-foreground">{value ?? "-"}</p>
    </div>
  );
}

const COMPONENT_LABEL = COMPONENT_TYPE_LABEL;
const MV_KIND_TH: Record<string, string> = { corrective: "ซ่อมเสีย", preventive: "บำรุงรักษา" };
const MV_STATUS_TH: Record<string, string> = { open: "กำลังดำเนินการ", completed: "เสร็จสิ้น", cancelled: "ยกเลิก" };

/** ประวัติช่างเข้าซ่อมบำรุง (on-site) — เด่นเป็นพิเศษสำหรับเครื่องพิมพ์ (หมวด 14) ที่ต้องเข้าซ่อมบ่อย */
function MaintenanceHistoryCard({
  assetDbId, assetIdStr, assetLabel, visits, vendors, expenseContexts, prominent,
}: {
  assetDbId: number; assetIdStr: string; assetLabel: string;
  visits: import("@/components/maintenance/visit-detail-dialog").VisitDetailFull[];
  vendors: { id: number; name: string }[];
  expenseContexts: Map<number, import("@/components/maintenance/create-expense-from-visit-button").ExpenseCreateContext>;
  prominent: boolean;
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
    <Card className={prominent ? "space-y-3 border-warm/30 bg-gradient-to-br from-warm/[0.08] via-card to-card p-5" : "space-y-3 p-5"}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-manrope text-sm font-semibold">
          <HardHat className={prominent ? "h-4 w-4 text-warm" : "h-4 w-4 text-muted-foreground"} aria-hidden="true" />
          ประวัติช่างเข้าซ่อม
          {prominent && <span className="rounded-full bg-warm/15 px-2 py-0.5 text-2xs font-semibold text-warm">เครื่องพิมพ์ — ดูแลบ่อย</span>}
          <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-normal text-muted-foreground">{visits.length}</span>
          {lastVisitAgo && (
            <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-normal text-muted-foreground">ล่าสุด {lastVisitAgo}</span>
          )}
        </h2>
        <CreateVisitDialog
          vendors={vendors}
          prefillAsset={{ id: assetDbId, assetId: assetIdStr, label: assetLabel }}
          triggerLabel="บันทึกการเข้าซ่อม"
          triggerVariant={prominent ? "primary" : "outline"}
        />
      </div>
      {visits.length === 0 ? (
        <p className="text-sm text-muted-foreground">ยังไม่มีประวัติช่างเข้าซ่อม</p>
      ) : (
        <div className="space-y-2">
          {visits.map((v) => (
            <div key={v.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border px-3 py-2 text-sm">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className="font-mono text-primary">{v.visitNo}</span>
                  <span className="rounded bg-muted px-1.5 py-0.5 text-2xs text-muted-foreground">{MV_KIND_TH[v.kind] ?? v.kind}</span>
                  <span className="text-muted-foreground">{formatDate(v.visitDate)}</span>
                  {v.status === "open" && <span className="rounded px-1.5 py-0.5 text-2xs bg-warm/15 text-warm">กำลังดำเนินการ</span>}
                </div>
                <p className="mt-0.5 truncate text-muted-foreground">{[v.technicianName, v.vendorName].filter(Boolean).join(" · ") || "-"}</p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <div className="text-right">
                  <p className="text-muted-foreground">{MV_STATUS_TH[v.status] ?? v.status}</p>
                </div>
                <VisitDetailDialog
                  visit={v} vendorNames={vendors.map((vd) => vd.name)}
                  assetDbId={assetDbId} expenseContext={expenseContexts.get(v.id)} triggerLabel="ดู"
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

export default async function AssetDetailPage({ params }: { params: Promise<{ assetId: string }> }) {
  const { assetId } = await params;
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
  if (!head) notFound();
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

  // สถานที่ (locations) / จุดเสียบพอร์ตเครือข่าย / สัญญาที่เกี่ยวข้อง — ไม่ขึ้นต่อกันเลยทั้งสามตัว
  // เดิมยิง getAssetFieldOptions รอเดี่ยวๆ ก่อน แล้วค่อยยิง 2 ตัวหลังเป็นคู่ขนานอีกรอบ = 2 round-trip
  // ทั้งที่ยิงคู่ขนานทั้งหมดพร้อมกันได้เลย (asset.category.code / asset.id มีอยู่แล้วตั้งแต่ query ก่อนหน้า)
  const [assetLocationsResult, portConnection, relatedContracts] = await Promise.all([
    // ที่ตั้ง (Asset.location — ข้อความอิสระ) ที่เคยกรอกไว้จริงทั้งระบบ — ใช้ทำ Combobox ในไดอะล็อก
    // เบิก/คืน/แก้ไขที่คีย์ผิด กันพิมพ์ "คลัง IT"/"ห้อง Server" ซ้ำมือทุกครั้ง (เดียวกับที่ asset-form.tsx ใช้)
    getAssetFieldOptions(asset.category.code),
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
  ]);
  const assetLocations = assetLocationsResult.locations;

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
  const daysTo = (d: Date) => Math.round((new Date(new Date(d).toDateString()).getTime() - new Date(new Date().toDateString()).getTime()) / 86400000);
  const componentWarranties = asset.components
    .filter((c) => c.status === "active" && c.warrantyEnd)
    .map((c) => ({ id: c.id, label: COMPONENT_LABEL[c.componentType] ?? c.componentType, serialNo: c.serialNo, warrantyEnd: c.warrantyEnd!, daysLeft: daysTo(c.warrantyEnd!) }))
    .sort((a, b) => a.warrantyEnd.getTime() - b.warrantyEnd.getTime());

  // Sign ALL media paths in ONE batch + fetch cost aggregate concurrently (แทน 6 await เรียงกัน → 1 รอบ)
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
  const [allSigned, repairHistoryRows, nameMap, agentDevice, auditLog] = await Promise.all([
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
  ]);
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
  // upsAssetId/upsBatteryExp เก่าจากยุคก่อนมี Asset.parentAssetId (ผูก UPS เป็น "ลูก" ของคอมพิวเตอร์)
  // ไม่มี relation ให้ include ตรง ๆ — resolve เองเฉพาะแถวที่ยังมีค่าเก่าอยู่ (ส่วนใหญ่เป็น null)
  // แสดงเป็นข้อมูลประวัติอย่างเดียว ไม่ให้แก้ใหม่ (ผูก UPS จริงใช้ "อุปกรณ์ที่ผูกกับรายการนี้" แทน)
  const legacyUpsAsset = spec?.upsAssetId
    ? await prisma.asset.findUnique({ where: { id: spec.upsAssetId }, select: { assetId: true, deviceName: true } })
    : null;

  // ── ภาพรวมด่วน: อายุการใช้งาน / เหลือประกัน / ค่าเสื่อม (repairAgg คำนวณขนานด้านบนแล้ว) ──
  const repairCostTotal = repairAgg.totalCost; // ซ่อม (ticket) + บำรุงนอกสถานที่ (visit) + วัสดุ (หมึก/แบต)
  const tco = Number(asset.purchasePrice ?? 0) + repairCostTotal; // TCO = ทุน + ทุกต้นทุนดำเนินงาน (ไม่ใช่ค่าเสื่อม)
  const dep = asset.purchasePrice != null && asset.dateAdded
    ? calcNBV(Number(asset.purchasePrice), asset.dateAdded, getUsefulLife(asset.category.code, asset.itemType))
    : null;
  const ageLabel = formatAge(asset.dateAdded); // "2 ปี 3 เดือน 15 วัน" — อ่านง่ายกว่าทศนิยม
  const warrantyDays = asset.warrantyEnd
    ? Math.round((new Date(new Date(asset.warrantyEnd).toDateString()).getTime() - new Date(new Date().toDateString()).getTime()) / 86400000)
    : null;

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
  // ปุ่ม "สร้างใบเบิกจ่ายจาก visit นี้" ต้องรู้ทั้งหมวดงบ/ผู้ขาย/โครงการ + ใบเบิกเดิม (ถ้ามี) — ต่อ 1 visit
  // จำนวน visit ต่อเครื่องน้อยอยู่แล้ว (ไม่กี่รอบ) ยอมแลก N คิวรีเล็กๆ เอาความง่าย ไม่ต้อง batch เอง
  const expenseContextEntries = await Promise.all(
    maintenanceVisits.map(async (v) => [v.id, await getExpenseCreateContext(v.id, v.completedDate ?? v.visitDate)] as const),
  );
  const expenseContexts = new Map(expenseContextEntries);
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

  // เนื้อหาสเปคที่กรอกเอง — แยกเป็นตัวแปรเพื่อใช้ซ้ำได้ทั้งตอนไม่มี Agent ผูก (แสดงตรงๆ) และตอนมี Agent ผูก
  // (แสดงในแท็บ "สเปคที่บันทึกไว้" คู่กับแท็บ "ข้อมูลจาก Agent") กันไม่ให้ต้องเขียน JSX ก้อนนี้ซ้ำสองที่
  const manualSpecContent = spec && (
    <>
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <Fact label="ประเภท" value={spec.deviceType} />
        <Fact label="CPU" value={spec.cpu} />
        <Fact label="RAM" value={spec.ram} />
        <Fact label="VGA" value={spec.vga} />
        {/* storage/motherboard/psu/caseChassis/cooler/otherSpec sync มาจาก BOM ที่ active เท่านั้น
            (ดู syncComponentSpec) — ซ่อนไว้ถ้าไม่มีค่า กันหน้ารกสำหรับเครื่องที่ไม่ได้ track BOM */}
        {spec.storage && <Fact label="Storage/SSD" value={spec.storage} />}
        {spec.motherboard && <Fact label="เมนบอร์ด" value={spec.motherboard} />}
        {spec.psu && <Fact label="Power Supply" value={spec.psu} />}
        {spec.caseChassis && <Fact label="เคส" value={spec.caseChassis} />}
        {spec.cooler && <Fact label="ชุดระบายความร้อน" value={spec.cooler} />}
        {spec.otherSpec && <Fact label="ชิ้นส่วนอื่น" value={spec.otherSpec} />}
        <Fact label="จอ (ข้อความ)" value={spec.monitorInfo} />
        <Fact label="OS License" value={spec.osLicenseType} />
        {spec.inspection2567 && <Fact label="ผลตรวจสอบปีงบ 2567" value={spec.inspection2567} />}
        {spec.inspection2568 && <Fact label="ผลตรวจสอบปีงบ 2568" value={spec.inspection2568} />}
        {spec.etcNote && <Fact label="หมายเหตุอื่น ๆ" value={spec.etcNote} />}
        {/* ข้อมูล UPS เดิม (นำเข้าจาก Excel ตอนแรก, ก่อนมี "อุปกรณ์ที่ผูกกับรายการนี้") — ประวัติ
            อย่างเดียว ไม่มีช่องแก้ไข ผูก UPS จริงใช้บล็อก "อุปกรณ์ที่ผูกกับรายการนี้" ด้านล่างแทน */}
        {legacyUpsAsset && (
          <Fact label="UPS ที่ผูกไว้เดิม" value={
            <Link href={`/assets/item/${legacyUpsAsset.assetId}`} className="text-primary hover:underline">
              {legacyUpsAsset.assetId}{legacyUpsAsset.deviceName ? ` — ${legacyUpsAsset.deviceName}` : ""}
            </Link>
          } />
        )}
        {spec.upsBatteryExp && <Fact label="แบต UPS หมดอายุ (บันทึกเดิม)" value={formatDate(spec.upsBatteryExp)} />}
        {/* กรอกเองแยกต่างหากจาก EDR ที่ Agent ตรวจจับอัตโนมัติ (แท็บ "ข้อมูลจาก Agent" ถ้ามีผูกไว้) —
            อาจไม่ตรงกัน ระบุ "(บันทึกเอง)" กันสับสนว่าเป็นค่าเดียวกัน */}
        <Fact label="EDR (บันทึกเอง)" value={spec.edrInstalled ? "ติดตั้งแล้ว" : "ยังไม่ติดตั้ง"} />
        <Fact label="AnyDesk ID" value={spec.anyDeskId} />
      </div>
      <div className="rounded-xl border border-border bg-foreground/[0.02] p-4">
        <p className="mb-3 text-xs uppercase tracking-wider text-muted-foreground">ข้อมูลลับ (เข้ารหัส)</p>
        {/* แสดงเฉพาะช่องที่มีค่า — เดิมโชว์ "-" ครบ 6 ช่องแม้ไม่มีอะไรบันทึกเลย กินจอมือถือเปล่า ๆ (audit 2569-09-28)
            แก้/เพิ่มค่ายังทำได้ที่ปุ่ม "แก้ไข" เหมือนเดิม */}
        {(() => {
          const secrets = ([
            ["Windows Key", "osProductKey", spec.osProductKey], ["MS Product Key", "msProductKey", spec.msProductKey],
            ["AnyDesk Pass", "anyDeskPass", spec.anyDeskPass], ["Ubuntu Pass", "ubuntuPass", spec.ubuntuPass],
            ["OM ID", "omId", spec.omId], ["OM Pass", "omPass", spec.omPass],
          ] as const).filter(([, , v]) => !!v);
          return secrets.length === 0 ? (
            <p className="text-sm text-muted-foreground">ยังไม่มีข้อมูลลับบันทึกไว้</p>
          ) : (
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
              {secrets.map(([label, field]) => (
                <Fact key={field} label={label} value={<RevealField assetId={asset.id} field={field} hasValue />} />
              ))}
            </div>
          );
        })()}
      </div>
    </>
  );

  const revalidatePath = `/assets/item/${assetId}`;
  const Icon = CAT_ICON[asset.category.code] ?? Package;

  // ── ฟิลด์ข้อมูลอุปกรณ์ 2 ชั้น: primary แสดงเสมอ (ถึงว่างก็โชว์ "+ ยังไม่ระบุ") · secondary ซ่อนเมื่อว่าง ──
  const primaryFields: InfoFieldItem[] = [
    { key: "assetId", label: "Asset ID", value: <span className="font-mono text-primary">{asset.assetId}</span>, empty: false },
    { key: "deviceName", label: "ชื่ออุปกรณ์", value: asset.deviceName, empty: !asset.deviceName },
    { key: "brand", label: "ยี่ห้อ", value: asset.brand, empty: !asset.brand },
    { key: "series", label: "รุ่น / Series", value: asset.series, empty: !asset.series },
    { key: "serialNo", label: "Serial No.", value: asset.serialNo, empty: !asset.serialNo },
    { key: "assignedEmployee", label: "ผู้ใช้งาน / ผู้เบิก", value: asset.assignedEmployee ? employeeDisplayName(asset.assignedEmployee.fullName, asset.assignedEmployee.nickname) : null, empty: !asset.assignedEmployee },
    { key: "department", label: "แผนก", value: asset.department?.name, empty: !asset.department },
    { key: "location", label: "สถานที่", value: asset.location, empty: !asset.location },
    { key: "dateAdded", label: "วันที่รับเข้า", value: asset.dateAdded ? formatDate(asset.dateAdded) : null, empty: !asset.dateAdded },
    { key: "warrantyEnd", label: isComputer ? "ประกันตัวเครื่อง" : "ประกันหมด", value: asset.warrantyEnd ? formatDate(asset.warrantyEnd) : null, empty: !asset.warrantyEnd },
  ];
  const secondaryFields: InfoFieldItem[] = [
    { key: "itemType", label: "ประเภท", value: asset.itemType, empty: !asset.itemType },
    { key: "site", label: "สาขา", value: asset.site?.name, empty: !asset.site },
    { key: "price", label: "ราคา", value: asset.purchasePrice ? formatCurrency(Number(asset.purchasePrice)) : null, empty: !asset.purchasePrice },
    { key: "vendor", label: "ผู้ขาย", value: asset.vendor?.name, empty: !asset.vendor },
    { key: "acquisition", label: "วิธีได้มา", value: asset.acquisitionSource ? ACQUISITION_TH[asset.acquisitionSource] : null, empty: !asset.acquisitionSource },
    { key: "warrantyAdvice", label: "เลข Advice / เลขรับประกัน (ร้าน)", value: asset.warrantyAdvice, empty: !asset.warrantyAdvice },
    { key: "manufacturerBarcode", label: "บาร์โค้ดผู้ผลิต (บนกล่อง)", value: asset.manufacturerBarcode, empty: !asset.manufacturerBarcode },
    // แก้ไขได้ทั้งจอ (02) และทีวี (08) มาแต่เดิม (asset-form.tsx showScreen) แต่หน้านี้เคยล็อกโชว์แค่จอ — ทีวีเลยกรอกได้แต่ไม่เห็นค่า
    ...(["02", "08"].includes(asset.category.code) ? [{ key: "screenSize", label: "ขนาดหน้าจอ", value: asset.screenSize as React.ReactNode, empty: !asset.screenSize }] : []),
    { key: "color", label: "สี", value: asset.color, empty: !asset.color },
    { key: "labelAttached", label: "ติด Label แล้ว", value: asset.labelAttached ? "ติดแล้ว" : "ยังไม่ติด", empty: false },
    { key: "pmRequired", label: "แผน PM ประจำปี", value: asset.pmRequired ? "อยู่ในแผน" : "ไม่อยู่ในแผน", empty: false },
  ];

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
  const warNow = warrantyNow(asset.warrantyEnd, nowMs);
  const agentLite: AgentLite | null = agentDevice;
  const life = lifeline({
    nowMs, dateAdded: asset.dateAdded, osInstalledAt: agentDevice?.osInstalledAt, warrantyEnd: asset.warrantyEnd,
    movements: liveMoves.map((m) => ({ type: m.movementType, date: m.movementDate, who: m.toEmployee?.fullName ?? m.recipientName ?? null })),
  });
  const missingFields = [!asset.serialNo && "Serial No.", !asset.dateAdded && "วันที่รับเข้า", asset.purchasePrice == null && "ราคาซื้อ", !asset.vendor && "ผู้ขาย"]
    .filter((x): x is string => !!x);
  const todo = todoItems({
    nowMs, warrantyEnd: asset.warrantyEnd,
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

  return (
    <PageShell title={`${asset.assetId} · ${asset.category.nameTh}`} subtitle={asset.deviceName ?? asset.brand ?? undefined}
      // ระยะห่างเดิมของหน้านี้ต่างจากมาตรฐาน (space-y-4) — คงไว้ก่อนเพื่อไม่ให้หน้าตาเปลี่ยนพร้อมการกวาด
      className="space-y-5 p-4 md:p-6">
        {/* ── ส่วนบนในธีม nx (แบบ D: docs/mockups/asset-item-nx-minimal-d.html) ──
            หัวหน้า + ปุ่มจัดการ → แถบ "ตอนนี้" → แถบส่งซ่อม → เส้นเวลา → ผังของเครื่อง + รายการต้องดู
            ปุ่มจัดการเป็นชุดเดิมทั้งหมด (ไดอะล็อกเดิม) · แท็บด้านล่างยังเป็นธีมเดิม จึงอยู่นอก .nasx */}
        <div className={nxFontVars}>
          <div className="nasx">
            <NxFx />
            <div className="nxr nxai">
              <div className="nxr-wrap nx-enter">
                <div>
                  <Link className="nxai-back" href={assetCategoryHref(asset.category.code) ?? "/assets/computers"}>
                    <ChevronLeft aria-hidden="true" />{asset.category.nameTh}
                  </Link>
                  <header className="nxai-head">
                    <div className="nxai-id">
                      <h2 className="nxai-name">{headName}</h2>
                      <p>
                        <span className={cn("nxai-pill", STATUS_TONE[asset.status])}>{statusLabel(asset.status)}</span>
                        <span className="nxai-mono">{asset.assetId}</span>
                        <span>{asset.category.nameTh}{typeText ? ` · ${typeText}` : ""}</span>
                      </p>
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
            <AssetEditDialog triggerClassName="order-1 sm:order-none" init={{
              id: asset.id, categoryCode: asset.category.code,
              deviceName: asset.deviceName, brand: asset.brand, series: asset.series, serialNo: asset.serialNo,
              manufacturerBarcode: asset.manufacturerBarcode,
              itemType: asset.itemType, location: asset.location,
              floorRoomId: asset.floorRoomId,
              dateAdded: asset.dateAdded ? asset.dateAdded.toISOString() : null,
              warrantyEnd: asset.warrantyEnd ? asset.warrantyEnd.toISOString() : null,
              purchasePrice: asset.purchasePrice ? Number(asset.purchasePrice) : null,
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
              compact="mobile"
            />
            {canDelete && (
              <div className="hidden sm:contents">
                <DeleteAssetButton assetId={asset.id} assetIdCode={asset.assetId} categoryHref={assetCategoryHref(asset.category.code)} />
              </div>
            )}
                    </div>
                  </header>
                </div>

                <section className="nx-card nxai-now" aria-label="สถานะตอนนี้">
                  <NowCell
                    title={holderName ? "อยู่กับ" : "อยู่ที่"}
                    head={holderName ?? placeText ?? asset.department?.name ?? "ยังไม่ระบุที่อยู่"}
                    lines={[
                      [holderName ? placeText : null, holderName || placeText ? asset.department?.name : null].filter(Boolean).join(" · "),
                      asset.site?.name,
                    ]}
                  />
                  <NowCell title={isComputer ? "ประกันตัวเครื่อง" : "ประกัน"} head={warNow.head} tone={warNow.tone} lines={warNow.lines} />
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

                {life && <AssetLifeline events={life.events} okTo={life.okTo} outFrom={life.outFrom} />}

                {machineMap ? (
                  <div className="nxai-cols">
                    <div className="nxai-col"><AssetDeviceMap map={machineMap} selfName={headName} source={mapSource} /></div>
                    <aside className="nxai-col"><AssetTodo items={todo} /></aside>
                  </div>
                ) : (
                  <div className="nxai-solo"><AssetTodo items={todo} /></div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* แท็บหัวข้อ — เดิมหน้านี้เป็นการ์ดเรียงยาว 16 ส่วน (เดสก์ท็อป ~3.7 จอ / มือถือ ~8 จอ) ต้องเลื่อนอ่านทั้งหน้า
            หัวอุปกรณ์ + ปุ่มดำเนินการ + การ์ดสรุป + แบนเนอร์ส่งซ่อม อยู่เหนือแท็บเสมอ · แท็บอยู่ใน URL (?tab=)
            ทุกแท็บเรนเดอร์พร้อมกันแล้วสลับ hidden — พิมพ์ (Ctrl+P) ได้เฉพาะแท็บที่เปิด · กราฟในแท็บซ่อนต้องครอบ <VisibleOnce> */}
        <UrlTabs label="หัวข้อข้อมูลอุปกรณ์" tabs={[
          {
            key: "overview", label: "ภาพรวม",
            content: (
              <div className="space-y-5">
                <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-5">
                  <div className="space-y-5 lg:col-span-3">
          {/* Main info */}
          <Card id="info" className="scroll-mt-28 space-y-4 p-5">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-muted">
                <Icon className="h-4 w-4 text-muted-foreground" />
              </div>
              <h2 className="font-manrope text-sm font-semibold">ข้อมูลอุปกรณ์</h2>
            </div>
            <AssetInfoFields primary={primaryFields} secondary={secondaryFields} />
            {(asset.mobileDetails || asset.phoneDetails?.phoneNumber || asset.networkDetails || asset.printerDetails?.tonerCartridges) && (
            <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
              {/* เครื่องพิมพ์ */}
              {asset.printerDetails?.tonerCartridges && <Fact label="รุ่นตลับหมึกที่ใช้อยู่" value={asset.printerDetails.tonerCartridges} />}
              {/* มือถือ / แท็บเล็ต */}
              {asset.mobileDetails && (
                <>
                  {asset.mobileDetails.numberLabel && <Fact label="NO" value={asset.mobileDetails.numberLabel} />}
                  <Fact label="เบอร์โทรศัพท์" value={asset.mobileDetails.phoneNumber} />
                  <Fact label="IMEI" value={<span className="font-mono text-sm">{asset.mobileDetails.imei ?? "-"}</span>} />
                  {asset.mobileDetails.simPackage && (
                    <Fact label="แพ็คเกจซิม" value={`${asset.mobileDetails.simPackage}${asset.mobileDetails.simPackagePrice ? ` · ${formatCurrency(Number(asset.mobileDetails.simPackagePrice))}` : ""}${asset.mobileDetails.simBillingCycle === "monthly" ? "/เดือน" : asset.mobileDetails.simBillingCycle === "yearly" ? "/ปี" : ""}`} />
                  )}
                </>
              )}
              {/* โทรศัพท์ตั้งโต๊ะ */}
              {asset.phoneDetails?.phoneNumber && <Fact label="เบอร์โทรศัพท์" value={asset.phoneDetails.phoneNumber} />}
              {/* เครือข่าย / access control */}
              {asset.networkDetails && (
                <>
                  {asset.networkDetails.label && <Fact label="Label" value={asset.networkDetails.label} />}
                  {asset.networkDetails.ipAddress && <Fact label="IP Address" value={<span className="font-mono text-sm">{asset.networkDetails.ipAddress}</span>} />}
                  {asset.networkDetails.publicIp && <Fact label="Public IP" value={<span className="font-mono text-sm">{asset.networkDetails.publicIp}</span>} />}
                  {asset.networkDetails.dhcpRange && <Fact label="DHCP Range" value={<span className="font-mono text-sm">{asset.networkDetails.dhcpRange}</span>} />}
                  {asset.networkDetails.macAddress && <Fact label="MAC" value={<span className="font-mono text-sm">{asset.networkDetails.macAddress}</span>} />}
                  {asset.networkDetails.firmwareVersion && <Fact label="Firmware" value={asset.networkDetails.firmwareVersion} />}
                  {asset.networkDetails.port != null && <Fact label="Port" value={asset.networkDetails.port} />}
                  {asset.networkDetails.simNumber && <Fact label="เบอร์ซิม" value={asset.networkDetails.simNumber} />}
                  {asset.networkDetails.simRenewalDate && <Fact label="วันต่ออายุซิม" value={formatDate(asset.networkDetails.simRenewalDate)} />}
                </>
              )}
            </div>
            )}

            {/* ภาพรวมด่วน — อายุ / ประกัน (NBV/TCO ย้ายไปการ์ดสรุปด้านบนแล้ว ดูแถว StatTile ก่อน jump-nav) */}
            {(ageLabel != null || warrantyDays != null) && (
              <div className="grid grid-cols-2 gap-2">
                {ageLabel != null && (
                  <Chip label="อายุใช้งาน" value={ageLabel} tone={dep?.status === "refresh" ? "bad" : dep?.status === "warn" ? "warn" : "neutral"} />
                )}
                {warrantyDays != null && (
                  <Chip label="เหลือประกัน" value={warrantyDays < 0 ? "หมดแล้ว" : `${warrantyDays} วัน`} tone={warrantyDays < 0 ? "bad" : warrantyDays < 90 ? "warn" : "good"} />
                )}
              </div>
            )}

            {/* ประกันรายชิ้นส่วน — เมื่อมีชิ้นส่วนที่ประกันคนละเวลา (กันสับสนกับประกันตัวเครื่อง) */}
            {isComputer && componentWarranties.length > 0 && (
              <div className="rounded-xl border border-border bg-foreground/[0.02] p-3">
                <p className="mb-1.5 text-xs font-medium text-muted-foreground">ประกันรายชิ้นส่วน</p>
                <div className="grid grid-cols-1 gap-x-4 gap-y-1.5 sm:grid-cols-2">
                  {componentWarranties.map((c) => (
                    <div key={c.id} className="flex items-center justify-between gap-2 text-sm">
                      <span className="min-w-0 truncate text-foreground">
                        {c.label}
                        {c.serialNo && <span className="ml-1.5 font-mono text-xs text-muted-foreground">{c.serialNo}</span>}
                      </span>
                      <span className={cn("shrink-0 tabular-nums", c.daysLeft < 0 ? "text-destructive" : c.daysLeft < 90 ? "text-warm" : "text-muted-foreground")}>
                        {formatDate(c.warrantyEnd)} {c.daysLeft >= 0 ? `· เหลือ ${c.daysLeft} วัน` : "· หมดแล้ว"}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* คอมพิวเตอร์ที่ยังไม่มีสเปค */}
            {isComputer && !spec && (
              <div className="rounded-xl border border-dashed border-border bg-foreground/[0.02] p-3 text-center">
                <p className="text-sm text-muted-foreground">ยังไม่มีข้อมูลสเปคเครื่อง (CPU / RAM / VGA / OS)</p>
                <p className="mt-0.5 text-sm text-muted-foreground">กด “แก้ไข” ด้านบนเพื่อเพิ่มสเปค — ช่วยให้รายงานอัปเกรด/ตรวจสอบครบถ้วน</p>
              </div>
            )}

            {/* รหัสล็อกอิน + ISP (คลินิก/เครือข่าย) */}
            {asset.networkDetails && (asset.networkDetails.loginUser || asset.networkDetails.loginPassEnc || asset.networkDetails.hikconnectPassEnc || asset.networkDetails.ispProvider) && (
              <div className="grid grid-cols-2 gap-4 rounded-xl border border-border bg-foreground/[0.02] p-4 md:grid-cols-3">
                {(asset.networkDetails.loginUser || asset.networkDetails.loginPassEnc) && (
                  <>
                    <p className="col-span-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground md:col-span-3">
                      <KeyRound className="h-3 w-3" /> รหัสล็อกอินอุปกรณ์
                    </p>
                    {asset.networkDetails.loginUser && <Fact label="ผู้ใช้" value={<span className="font-mono text-sm">{asset.networkDetails.loginUser}</span>} />}
                    <Fact label="รหัสผ่าน" value={<RevealField assetId={asset.id} source="network" hasValue={!!asset.networkDetails.loginPassEnc} />} />
                  </>
                )}
                {asset.networkDetails.hikconnectPassEnc && (
                  <>
                    <p className="col-span-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground md:col-span-3">
                      <KeyRound className="h-3 w-3" /> Hikconnect
                    </p>
                    <Fact label="รหัสผ่าน" value={<RevealField assetId={asset.id} source="hikconnect" hasValue={!!asset.networkDetails.hikconnectPassEnc} />} />
                  </>
                )}
                {asset.networkDetails.ispProvider && (
                  <>
                    <p className="col-span-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground md:col-span-3">
                      <Globe className="h-3 w-3" /> อินเทอร์เน็ต / ISP
                    </p>
                    <Fact label="ผู้ให้บริการ" value={asset.networkDetails.ispProvider} />
                    {asset.networkDetails.ispPackage && <Fact label="แพ็คเกจ" value={asset.networkDetails.ispPackage} />}
                    {asset.networkDetails.ispMonthlyPrice != null && <Fact label="ราคา/เดือน" value={formatCurrency(Number(asset.networkDetails.ispMonthlyPrice))} />}
                    {(asset.networkDetails.ispSpeedDown || asset.networkDetails.ispSpeedUp) && (
                      <Fact label="ความเร็ว (DL/UL)" value={`${asset.networkDetails.ispSpeedDown ?? "-"} / ${asset.networkDetails.ispSpeedUp ?? "-"}`} />
                    )}
                    {asset.networkDetails.ispContractMonths != null && <Fact label="ระยะสัญญา" value={`${asset.networkDetails.ispContractMonths} เดือน`} />}
                    {asset.networkDetails.ispContractEnd && <Fact label="หมดสัญญา" value={formatDate(asset.networkDetails.ispContractEnd)} />}
                  </>
                )}
              </div>
            )}

            {/* อุปกรณ์หลักที่ผูกอยู่ (ผูกได้ทุกหมวด — เดิมจำกัดแค่คอมพิวเตอร์) */}
            {asset.parentAsset && (
              <div className="rounded-xl border border-border bg-foreground/[0.02] p-1 pt-3">
                <p className="mb-1 flex items-center gap-1.5 px-2 text-xs uppercase tracking-wider text-muted-foreground">
                  <Link2 className="h-3 w-3" /> ผูกกับอุปกรณ์หลัก
                </p>
                <LinkedAssetCard asset={toLinkedAssetSummary(asset.parentAsset)} nowMs={nowMs} />
              </div>
            )}

            {asset.remark && (
              <div>
                <p className="text-xs uppercase tracking-wider text-muted-foreground">หมายเหตุ</p>
                <p className="text-sm text-foreground">{asset.remark}</p>
              </div>
            )}
          </Card>

          {/* Custom fields (category-specific) */}
          {asset.category.customFields.length > 0 && (
            <Card className="p-5">
              <h2 className="mb-3 text-sm font-semibold">ข้อมูลเพิ่มเติม</h2>
              <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
                {asset.category.customFields.map((def) => (
                  <Fact key={def.key} label={def.label} value={(asset.customData as Record<string, unknown> | null)?.[def.key] as React.ReactNode ?? "-"} />
                ))}
              </div>
            </Card>
          )}

          {/* Computer spec + secrets — ย้ายมาไว้คอลัมน์ซ้ายเพื่อความสมดุล
              มี Agent (telemetry) ผูกอยู่และมีสิทธิ์ agent:read ด้วย → ห่อด้วย Tabs โชว์ "ข้อมูลจาก Agent"
              (ฮาร์ดแวร์+ความปลอดภัยแบบเต็ม เหมือนหน้า /agent-computers/[id] เป๊ะ) คู่กับสเปคที่กรอกเอง
              ไม่มี Agent ผูก → โชว์แค่สเปคที่กรอกเองตรงๆ เหมือนเดิม ไม่มี Tabs ให้เห็นเปล่าๆ */}
          {isComputer && spec && (
            <Card id="spec" className="scroll-mt-28 space-y-4 p-5">
              <h2 className="font-manrope text-sm font-semibold">สเปคเครื่อง</h2>
              {agentDevice ? (
                <Tabs defaultValue="manual">
                  <TabsList>
                    <TabsTrigger value="manual">สเปคที่บันทึกไว้</TabsTrigger>
                    <TabsTrigger value="agent">ข้อมูลจาก Agent</TabsTrigger>
                  </TabsList>
                  <TabsContent value="manual" className="space-y-4">
                    {manualSpecContent}
                  </TabsContent>
                  <TabsContent value="agent" className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-foreground/[0.02] px-3 py-2 text-xs text-muted-foreground">
                      <span>
                        {agentDevice.online ? "ออนไลน์" : "ออฟไลน์"} · Heartbeat ล่าสุด {formatDateTime(agentDevice.lastHeartbeatAt)}
                      </span>
                      <Link href={`/agent-computers/${agentDevice.id}`} className="font-medium text-primary hover:underline">
                        ดูเต็ม →
                      </Link>
                    </div>
                    <AgentHardwarePanel device={agentDevice} canWrite={false} />
                    <AgentSecurityPanel device={agentDevice} />
                  </TabsContent>
                </Tabs>
              ) : (
                manualSpecContent
              )}
            </Card>
          )}
                  </div>
                  <div className="space-y-5 lg:col-span-2">
            <Card className="space-y-3 p-5">
              <h2 className="font-manrope text-sm font-semibold">รูปประจำเครื่อง</h2>
              <AssetPhoto assetId={asset.id} imageUrl={photoUrl} />
            </Card>

            {/* ห้อง + ยืม-คืน รวมเป็นการ์ดเดียว (2569-08-28) — เดิมสองคอนโทรลเดี่ยวๆ นี้เป็นการ์ดเต็มความกว้าง
                แยกกันคนละใบอยู่เกือบท้ายหน้า ทั้งที่เป็นค่าที่คนเดินตรวจแก้บ่อย ย้ายขึ้นมาไว้ในคอลัมน์ข้าง
                ให้เห็นทันทีตั้งแต่จอแรกเหมือนรูปเครื่อง (ผู้ใช้แจ้ง 2569-08-28) */}
            <Card id="location" className="scroll-mt-28 divide-y divide-border p-0">
              <div className="p-4">
                <RoomSelector
                  assetId={asset.id}
                  currentRoomId={asset.floorRoom?.id ?? null}
                  currentRoomLabel={asset.floorRoom ? `${asset.floorRoom.floorPlan.name} · ${asset.floorRoom.label ?? "(ไม่ตั้งชื่อ)"}` : null}
                  rooms={roomOptions}
                />
              </div>
              <div className="p-4">
                <LoanableToggle assetId={asset.id} isLoanable={asset.isLoanable} loanAccessories={asset.loanAccessories} />
              </div>
            </Card>

            {asset.assignedEmployee && (
              <AssignedEmployeeCard
                emp={{
                  fullName: asset.assignedEmployee.fullName,
                  nickname: asset.assignedEmployee.nickname,
                  jobTitle: asset.assignedEmployee.jobTitle,
                  department: asset.assignedEmployee.department?.name ?? null,
                  employeeCode: asset.assignedEmployee.employeeCode,
                  phone: asset.assignedEmployee.phone,
                  email: asset.assignedEmployee.email,
                  deviceCount: asset.assignedEmployee._count.assignedAssets,
                  isActive: asset.assignedEmployee.isActive,
                  photoUrl: empPhotoUrl,
                }}
              />
            )}
                  </div>
                </div>
        {portConnection && (
          <Card className="flex items-center gap-3 p-4">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-violet/25 bg-violet/10">
              <NetworkIcon className="h-4 w-4 text-violet" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1 text-sm">
              <p className="font-semibold text-foreground">จุดเชื่อมต่อเครือข่าย</p>
              <p className="text-muted-foreground">
                เสียบพอร์ต {portConnection.portNumber} ของ{" "}
                <Link href={`/assets/item/${portConnection.switchAsset.assetId}`} className="text-primary hover:underline">
                  {portConnection.switchAsset.assetId} · {portConnection.switchAsset.deviceName ?? portConnection.switchAsset.brand ?? ""}
                </Link>
                {portConnection.roomLabel ? ` · ${portConnection.roomLabel}` : ""}
                {portConnection.wallJack ? ` (${portConnection.wallJack})` : ""}
              </p>
            </div>
          </Card>
        )}
              </div>
            ),
          },
          {
            key: "maintenance", label: "ซ่อม & บำรุง", count: asset.repairTickets.length + asset.maintenanceVisits.length,
            content: (
              <div className="space-y-5">
        {/* การ์ดสรุป 4 ใบ — งานซ่อมสะสม / ค่าซ่อมสะสม / MTTR / TCO
            ย้ายมาจากบนสุดของหน้า (2569-10-07): เครื่องส่วนใหญ่ไม่มีประวัติซ่อมและไม่มีราคา การ์ดจึงเป็น 0 / ฿0 / — เกือบทุกเครื่อง
            ขึ้นเฉพาะเมื่อมีอะไรให้ดูจริง */}
        {(repairAgg.repairCount > 0 || Number(asset.purchasePrice ?? 0) > 0) && (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatTile
            label="งานซ่อมสะสม" value={String(repairAgg.repairCount)}
            sub="ตลอดอายุการใช้งาน" icon={Wrench} accent={STAT_TILE_ACCENTS.primary}
          />
          <StatTile
            label="ค่าซ่อมสะสม" value={formatCurrency(repairAgg.totalCost)}
            sub={asset.purchasePrice && Number(asset.purchasePrice) > 0
              ? `${((repairAgg.totalCost / Number(asset.purchasePrice)) * 100).toFixed(0)}% ของราคาซื้อ`
              : "รวมใบซ่อม + ช่างนอก + วัสดุสิ้นเปลือง"}
            icon={Receipt} accent={STAT_TILE_ACCENTS.violet}
          />
          <StatTile
            label="MTTR (เวลาซ่อมเฉลี่ย)"
            value={mttrReport.overall.count > 0 ? `${mttrReport.overall.mean!.toFixed(1)} วัน` : "—"}
            sub={mttrReport.overall.count > 0 ? `จากใบที่ปิดแล้ว ${mttrReport.overall.count} ใบ` : "ยังไม่มีใบซ่อมที่ปิดงาน"}
            icon={Timer} accent={STAT_TILE_ACCENTS.amber}
          />
          <StatTile
            label="ต้นทุนรวม (TCO)" value={formatCurrency(tco)}
            sub={dep ? `มูลค่าคงเหลือ (NBV) ${formatCurrency(dep.nbv)}` : "ราคาซื้อ + ค่าซ่อมสะสม"}
            icon={TrendingUp} accent={STAT_TILE_ACCENTS.emerald}
          />
        </div>
        )}
        {/* เครื่องพิมพ์ต้องการช่างเข้าซ่อมบำรุงบ่อย — เด่นไว้บนสุด */}
        {isPrinter && (
          <div id="maintenance" className="scroll-mt-28">
          <MaintenanceHistoryCard
            assetDbId={asset.id} assetIdStr={asset.assetId} assetLabel={assetLabel}
            visits={maintenanceVisits} vendors={vendors} expenseContexts={expenseContexts} prominent
          />
          </div>
        )}
        {/* แนวโน้มงานซ่อมและค่าใช้จ่าย — กราฟ 12 เดือน (จอ) + ตารางเดียวกัน (สั่งพิมพ์หน้านี้)
            ⚠️ กราฟต้องเป็น .screen-only เสมอ (ไม่ว่าหน้านี้จะมีปุ่ม "พิมพ์" เองหรือไม่ ผู้ใช้ยังกด
            Ctrl+P เบราว์เซอร์ได้อยู่ดี) — Recharts ที่ไม่มีความกว้างจริงตอนพิมพ์จะวาดว่าง/ผิดสัดส่วน
            (แบบอย่างเดียวกันที่ /reports/executive) */}
        <div id="repair-trend" className="scroll-mt-28">
          <SectionCard title="แนวโน้มงานซ่อมและค่าใช้จ่าย" contentClassName="space-y-3">
            <VisibleOnce className="screen-only">
              <AssetRepairTrendChart points={repairTrendPoints} />
            </VisibleOnce>
            <div className="print-only">
              <AssetRepairTrendTable points={repairTrendPoints} />
            </div>
          </SectionCard>
        </div>
        {/* ตรวจเช็คประจำปี + งานซ่อม */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <Card id="inspection" className="scroll-mt-28 space-y-3 p-5">
            <h2 className="font-manrope text-sm font-semibold">การตรวจเช็คประจำปี</h2>
            <p className="text-sm text-muted-foreground">คลิกปีเพื่อบันทึกว่าตรวจแล้ว/ยกเลิก</p>
            <InspectionPanel
              assetId={asset.id}
              inspections={asset.inspections.map((i) => ({ fiscalYear: i.fiscalYear, result: i.result, inspectionDate: i.inspectionDate ? i.inspectionDate.toISOString() : null, notes: i.notes, inspectedByName: i.inspector?.fullName ?? null }))}
              currentBEYear={currentFiscalYearBE()}
            />
          </Card>
          <Card id="repairs" className="scroll-mt-28 space-y-3 p-5">
            {/* ต้อง flex-wrap ทั้งแถวแม่และกลุ่มปุ่ม: ชิปนับซ่อม + ปุ่มเปิดเคลม + ปุ่มลบประวัติ
                เป็น whitespace-nowrap ทุกตัว รวมกันแล้วกว้างเกินจอ 375px แล้วทะลุการ์ดออกไป
                (แบบเดียวกับแถว breadcrumb ด้านบนที่แก้ไปแล้ว) */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-manrope text-sm font-semibold">งานซ่อม / เคลม</h2>
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                {/* ตัวเลขเดียวกับคอลัมน์ "ซ่อม" ในตารางรายการ + dashboard เครื่องเสียเยอะ (getAssetRepairAggregates) —
                    นับทุกใบที่ไม่ยกเลิก (รวมที่กำลังซ่อมอยู่) + visit corrective ไม่กรองด้วยค่าใช้จ่าย */}
                <RepairCountBadge n={repairAgg.repairCount} cost={repairAgg.repairCost} />
                <OpenRepairDialog
                  categories={repairCats}
                  prefillAsset={{ id: asset.id, assetId: asset.assetId, label: asset.deviceName ?? asset.brand ?? asset.category.nameTh }}
                  defaultType="claim"
                  triggerLabel="เปิดเคลมประกัน"
                  vendorNames={vendors.map((v) => v.name)}
                  vendors={vendors}
                  departments={departments.map((d) => ({ id: d.id, name: d.name }))}
                />
                {asset.repairTickets.length > 0 && <DeleteRepairHistoryButton assetId={asset.id} label={asset.assetId} />}
              </div>
            </div>
            {asset.repairTickets.length === 0 ? (
              <p className="text-sm text-muted-foreground">ยังไม่มีประวัติซ่อม</p>
            ) : (
              <div className="space-y-2">
                {asset.repairTickets.map((t) => {
                  const active = isOpenRepairStatus(t.status);
                  return (
                  <div key={t.id} className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-border px-3 py-2 text-sm">
                    {/* flex-1 ต้องมาคู่ min-w-0 ไม่งั้น truncate ของบรรทัดอาการ/ร้านด้านล่างไม่ทำงาน */}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <Link href={`/repairs/${t.ticketNo}`} className="font-mono text-primary hover:underline">{t.ticketNo}</Link>
                        <span className={`rounded px-1.5 py-0.5 text-2xs ${REPAIR_TYPE_BADGE_CLASS[t.type] ?? "bg-muted text-muted-foreground"}`}>{REPAIR_TYPE_LABEL_SHORT[t.type] ?? t.type}</span>
                        {t.type === "claim" && t.claimOutcome && (
                          <span className="rounded bg-violet/10 px-1.5 py-0.5 text-2xs text-violet">{CLAIM_OUTCOME_LABEL[t.claimOutcome]}</span>
                        )}
                        <span className="text-muted-foreground">{t.sentDate ? formatDate(t.sentDate) : formatDate(t.createdAt)}</span>
                        {active && <span className="rounded px-1.5 py-0.5 text-2xs bg-warm/15 text-warm">รอรับคืน</span>}
                      </div>
                      <p className="mt-0.5 truncate text-muted-foreground">{[t.symptom, t.vendorName].filter(Boolean).join(" · ") || "-"}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <div className="text-right">
                        <p className="text-muted-foreground">{REPAIR_STATUS_LABEL[t.status] ?? t.status}</p>
                        {/* ตั๋วปิดแล้วโชว์ค่าจริง — ยังเปิดอยู่โชว์ค่าประมาณการ (คนละฟิลด์ ดู CONTEXT.md "Estimated Cost vs Actual Cost") */}
                        {t.status === "returned"
                          ? t.cost != null && <p className="tabular-nums text-foreground">{formatCurrency(Number(t.cost))}</p>
                          : t.estimatedCost != null && <p className="tabular-nums text-muted-foreground">~{formatCurrency(Number(t.estimatedCost))}</p>}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <RepairDetailDialog ticket={repairFull.get(t.id)!} />
                        {active && (() => {
                          // ใบซ่อมเฉพาะชิ้นส่วน — ต้องส่งข้อมูลชิ้นให้ครบ ไม่งั้นปุ่ม "รับคืน" เปิดหน้าต่างของทั้งเครื่อง
                          // แล้ว closeRepair ปฏิเสธใบชิ้นส่วน (ทางตัน) — ส่งชุดเดียวกับหน้าใบซ่อม /repairs/[ticketNo]
                          const comp = t.assetComponentId != null ? asset.components.find((c) => c.id === t.assetComponentId) ?? null : null;
                          return (
                            <RepairActions id={t.id} estimatedCost={t.estimatedCost != null ? Number(t.estimatedCost) : null} receiverNames={receiverNames} departments={departments.map((d) => ({ id: d.id, name: d.name }))} repairType={t.type} initialClaimOutcome={t.claimOutcome} assetDbId={asset.id} categoryCode={asset.category.code}
                              status={t.status === "open" || t.status === "in_progress" || t.status === "waiting_parts" ? t.status : undefined}
                              isComponentTicket={t.assetComponentId != null}
                              componentLabel={comp ? [COMPONENT_LABEL[comp.componentType] ?? comp.componentType, comp.brand, comp.model].filter(Boolean).join(" ") : null}
                              componentSerialNo={comp?.serialNo ?? null}
                              componentType={comp?.componentType ?? null}
                              componentAlreadyOut={comp != null && comp.status !== "active"}
                              operatorEmail={operator.email} />
                          );
                        })()}
                      </div>
                    </div>
                  </div>
                  );
                })}
              </div>
            )}
          </Card>
        </div>
        {/* สาเหตุที่แท้จริง — เอาไว้ใช้กับเครื่องที่ซ่อมซ้ำๆ (ดูเลข "ซ่อม N ครั้ง" ด้านบนประกอบ) */}
        <Card id="problem-notes" className="scroll-mt-28 p-5">
          <ProblemNotesCard
            assetId={asset.id}
            assetIdStr={asset.assetId}
            notes={asset.problemNotes.map((n) => ({
              id: n.id, kind: n.kind, rootCause: n.rootCause, permanentFix: n.permanentFix, resolved: n.resolved,
              recordedByEmail: n.recordedByEmail, createdAt: n.createdAt.toISOString(),
            }))}
          />
          <RcaEntry
            className="mt-4 flex flex-wrap items-center gap-2 border-t border-border pt-4 text-xs"
            where={{ assetId: asset.id }}
            prefill={{ title: `${asset.assetId} เสียซ้ำ`, assetId: asset.id, assetLabel: `${asset.assetId} · ${asset.deviceName ?? asset.brand ?? ""}`.trim() }}
          />
        </Card>
        {/* ประวัติช่างเข้าซ่อม — เครื่องพิมพ์แสดงเด่นด้านบนแล้ว ที่นี่แสดงแบบปกติสำหรับอุปกรณ์อื่น */}
        {!isPrinter && (
          <div id="maintenance" className="scroll-mt-28">
          <MaintenanceHistoryCard
            assetDbId={asset.id} assetIdStr={asset.assetId} assetLabel={assetLabel}
            visits={maintenanceVisits} vendors={vendors} expenseContexts={expenseContexts} prominent={false}
          />
          </div>
        )}
        {/* UPS Battery Replacement History */}
        {asset.upsDetails && (
          <Card id="ups-battery" className="scroll-mt-28 p-5">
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
          </Card>
        )}
        {/* Printer Toner Replacement History */}
        {asset.category.code === "14" && (
          <Card id="toner" className="scroll-mt-28 p-5">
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
          </Card>
        )}
              </div>
            ),
          },
          {
            key: "parts", label: "ชิ้นส่วน", count: (isComputer ? asset.components.length : 0) + asset.linkedChildren.length,
            content: (
              <div className="space-y-5">
        {/* Computer components / BOM (custom-build parts with per-part warranty & serial) */}
        {isComputer && (
          <Card id="bom" className="scroll-mt-28 space-y-4 p-5">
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
          </Card>
        )}
        {/* อุปกรณ์ที่ผูกกับรายการนี้ — ผูกได้ทุกหมวด ไม่จำกัดแค่คอมพิวเตอร์แล้ว
            (เช่น บาร์โค้ดสแกนเนอร์ ↔ แท็บเล็ต ที่จับคู่กันเองโดยธรรมชาติ) */}
        <Card id="linked-devices" className="scroll-mt-28 space-y-4 p-5">
          <div className="flex items-center justify-between">
            <h2 className="font-manrope text-sm font-semibold">อุปกรณ์ที่ผูกกับรายการนี้ ({asset.linkedChildren.length})</h2>
            <LinkDeviceDialog parentAssetId={asset.id} revalidatePath={revalidatePath} />
          </div>
          {asset.linkedChildren.length === 0 ? (
            <p className="text-sm text-muted-foreground">ยังไม่มีอุปกรณ์ที่ผูก — กด “ผูกอุปกรณ์” เพื่อเพิ่ม</p>
          ) : (
            <div className="divide-y divide-border rounded-xl border border-border">
              {asset.linkedChildren.map((c) => (
                <LinkedAssetCard
                  key={c.id}
                  asset={toLinkedAssetSummary(c)}
                  nowMs={nowMs}
                  action={<UnlinkButton childAssetId={c.id} revalidatePath={revalidatePath} />}
                />
              ))}
            </div>
          )}
        </Card>
              </div>
            ),
          },
          {
            key: "docs", label: "เอกสาร & สัญญา", count: assetDocs.length + relatedContracts.length,
            content: (
              <div className="space-y-5">
            <AssetDocuments assetId={asset.id} docs={assetDocs} />
        <div id="contracts" className="scroll-mt-28">
        <RelatedContractsCard
          contracts={relatedContracts.map((c) => ({
            id: c.id, contractNo: c.contractNo, title: c.title, kind: c.kind,
            vendorId: c.vendorId, vendorLabel: c.vendor?.name ?? c.vendorName ?? "",
            endDate: c.endDate.toISOString(), daysLeft: daysTo(c.endDate),
            contactName: c.contactName, contactPhone: c.contactPhone, contactEmail: c.contactEmail,
          }))}
        />
        </div>
              </div>
            ),
          },
          {
            key: "history", label: "ประวัติ", count: movementItems.length + usageSegments.length,
            content: (
              <div className="space-y-5">
          {/* ผู้เคยใช้งาน — ไทม์ไลน์ว่าเครื่องนี้ผ่านใครมาบ้าง
              (ย้ายมาคอลัมน์ซ้าย (กว้างกว่า) พร้อมประวัติเคลื่อนไหว — เดิมอยู่คอลัมน์ขวาแคบๆ ทำให้รายการ
              ที่ยาวอยู่แล้วอ่านอึดอัด และคอลัมน์ขวา (รูป+ผู้ใช้+เอกสาร สั้นๆ) จบเร็วกว่าจนเหลือช่องว่างลอยด้านล่าง) */}
          <Card id="usage" className="scroll-mt-28 space-y-3 p-5">
            <h2 className="flex items-center gap-2 font-manrope text-sm font-semibold">
              <History className="h-4 w-4 text-muted-foreground" aria-hidden="true" /> ผู้เคยใช้งาน
              <span className="ml-auto rounded-full bg-muted px-2 py-0.5 text-xs font-normal text-muted-foreground">
                {usageSegments.length}
              </span>
            </h2>
            {usageSegments.length === 0 ? (
              <p className="text-sm text-muted-foreground">ยังไม่มีประวัติการเบิกจ่ายให้ผู้ใช้</p>
            ) : (
              <ol className="space-y-2">
                {usageSegments.map((s, i) => (
                  <li key={i} className="flex items-start gap-2.5">
                    <div className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${s.end == null ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground"}`}>
                      <UserRound className="h-3.5 w-3.5" aria-hidden="true" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm text-foreground">
                        {s.name}
                        {s.end == null && <span className="ml-1.5 rounded-full bg-primary/15 px-1.5 py-0.5 text-2xs font-medium text-primary">ปัจจุบัน</span>}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        {s.dept ? `${s.dept} · ` : ""}
                        {formatDate(s.start)} – {s.end ? formatDate(s.end) : "ปัจจุบัน"}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </Card>

          <div id="movements" className="scroll-mt-28">
          <MovementHistoryCard movements={movementItems} canCorrect={canCorrect} canDelete={canDelete} assetId={asset.assetId} departments={departments.map((d) => ({ id: d.id, name: d.name }))} locations={assetLocations} />
          </div>

          {/* ประวัติการแก้ไขข้อมูล — คนละเรื่องกับ "ประวัติเคลื่อนไหว" ด้านบน (อันนั้นคือของย้ายมือ
              เปลี่ยนเจ้าของ/สถานะ) อันนี้คือใครแก้ค่าอะไรในทะเบียนเมื่อไหร่ เช่นเปลี่ยน S/N ตอนเคลม
              ได้เครื่องใหม่ — เดิมดูได้เฉพาะแอดมินที่ /logs เท่านั้น */}
          <div id="audit" className="scroll-mt-28">
            <SectionCard title="ประวัติการแก้ไข" contentClassName="space-y-2">
              <p className="text-xs text-muted-foreground">การเปลี่ยนแปลงข้อมูลในทะเบียน (50 รายการล่าสุด)</p>
              <AuditTrailList rows={auditLog} emptyText="ยังไม่มีการแก้ไขข้อมูลเครื่องนี้" />
            </SectionCard>
          </div>
        {/* ประวัติการปลดระวาง — โชว์เฉพาะเครื่องที่เคยปลดระวางมาก่อน (retire) */}
        {asset.disposals.length > 0 && (
          <Card className="space-y-3 p-5">
            <h2 className="flex items-center gap-2 font-manrope text-sm font-semibold">
              <Trash2Icon className="h-4 w-4 text-muted-foreground" aria-hidden="true" /> ประวัติการปลดระวาง
            </h2>
            <ol className="space-y-2">
              {asset.disposals.map((d) => (
                <li key={d.id} className="group rounded-lg border border-border px-3 py-2 text-sm">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className={`rounded px-1.5 py-0.5 text-2xs font-medium ${WIPE_METHOD_BADGE[d.wipeMethod] ?? "bg-muted text-muted-foreground"}`}>
                      {WIPE_METHOD_LABEL[d.wipeMethod] ?? d.wipeMethod}
                    </span>
                    <span className="text-muted-foreground">{formatDateTime(d.createdAt)}</span>
                    <DisposalRowActions
                      id={d.id} wipeMethod={d.wipeMethod} destination={d.destination}
                      verifiedByEmail={d.verifiedByEmail} notes={d.notes}
                    />
                  </div>
                  {d.destination && <p className="mt-0.5 text-foreground">ปลายทาง: {d.destination}</p>}
                  <p className="mt-0.5 text-muted-foreground">
                    ผู้ทำ {d.performedByEmail ?? "-"}{d.verifiedByEmail ? ` · ผู้ตรวจสอบ ${d.verifiedByEmail}` : ""}
                  </p>
                  {d.notes && <p className="mt-0.5 text-muted-foreground">{d.notes}</p>}
                </li>
              ))}
            </ol>
          </Card>
        )}
              </div>
            ),
          },
        ]} />
    </PageShell>
  );
}
