"use client";

import { Select } from "@/components/ui/select";
import { useState, useTransition, type CSSProperties, type ReactNode } from "react";
import Link from "@/components/ui/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useUrlTab } from "@/hooks/use-url-tab";
import { useConfirm } from "@/components/ui/use-confirm";
import { AUDIT_ACTION_LABEL, type AuditTrailRow } from "@/components/audit/audit-trail-list";
import { usePolicy } from "@/components/policy-provider";
import { daysUntil, formatDate, formatDateTime } from "@/lib/utils";
import { ASSET_STATUS_LABEL } from "@/lib/asset-status";
import { CONTRACT_KIND_LABEL } from "@/lib/contract-kind";
import { CLAIM_OUTCOME_LABEL } from "@/lib/claim-outcome";
import { VENDOR_STATUSES, VENDOR_STATUS_LABEL, isVendorStatus, type VendorStatus } from "@/lib/vendor-status";
import { contractDaysLabel, contractTone, vendorInitials } from "@/lib/vendors/vendor-view.pure";
import { renameVendor, setVendorStatus } from "@/lib/actions/vendor";
import { ContractDialog, type AssetOption, type VendorOption, type SiteOption, type ContractDetail } from "@/components/contracts/contract-dialog";
import { VendorContactsCard, type VendorContactRow } from "./vendor-contacts-card";
import type { PurchasedAsset } from "./vendor-purchased-assets-card";
import type { VendorSpend, VendorProcurement } from "./vendor-spend-card";
import type { VendorClaim } from "./vendor-claims-card";
import { VendorEditDialog } from "./vendor-edit-dialog";
import type { VendorScorecardRow } from "@/lib/utils/vendor-scorecard";
import "@/styles/nx-theme.css";
import "./nx-vendors.css";
import "./nx-vendor-detail.css";

/**
 * หน้าร้าน แบบ A "แฟ้มร้าน" (docs/mockups/vendor-detail-nx-minimal.html)
 * ซ้าย: นามบัตรของร้าน (สถานะ คะแนน แก้ไข ผู้ติดต่อ ข้อมูลบริษัท) อยู่กับที่ทุกแท็บ · ขวา: แถบแท็บที่มีตัวเลขสรุปในตัว แล้วเนื้อหาของแท็บ
 * แท็บที่เปิดอยู่เก็บใน URL (?tab=) · ตัวเลขคะแนนร้านซ่อมมาจาก buildVendorScorecard() ตัวเดียวกับ /reports/vendors (คำนวณที่ page.tsx)
 */

// ผู้ติดต่อของร้าน (ชื่อ/เบอร์/อีเมล) ย้ายไปตาราง VendorContact แหล่งเดียวแล้ว (2569-09-23) —
// Vendor.contact/phone/email เดิม @deprecated ใน schema ตัดออกจากที่นี่ ห้ามอ่าน/เขียนอีก
export type VendorProfile = {
  id: number; name: string; /** signed URL — เซ็นมาจากหน้า server แล้ว */ logoUrl: string | null;
  website: string | null; remark: string | null;
  rating: number | null; taxId: string | null; address: string | null; serviceType: string | null;
  status: string;
};

const TABS = ["contracts", "assets", "repairs", "spend", "log"] as const;
type Tab = (typeof TABS)[number];
const PAGE_SIZE = 20;

const PROCUREMENT_STATUS_LABEL: Record<string, string> = {
  requested: "ขอมา", verified: "ตรวจแล้ว", approved: "อนุมัติแล้ว",
  ordered: "สั่งซื้อแล้ว", received: "ของถึงแล้ว", issued: "จ่ายแล้ว",
  rejected: "ไม่อนุมัติ", cancelled: "ยกเลิก", closed: "ปิดงาน",
};
const ASSET_STATUS_CLASS: Record<string, string> = { active: "", spare: "off", repair: "off", retired: "bad", lost: "bad", transferred: "off" };
const CLAIM_OUTCOME_CLASS: Record<string, string> = { pending: "off", approved: "", rejected: "bad", replaced: "", repaired: "" };

const baht = (n: number) => `฿${Math.round(n).toLocaleString("th-TH")}`;
const toneVar = (tone: string) => ({ "--c": `var(--nx-${tone})` }) as CSSProperties;

type KFilter = "all" | "expiring" | "expired" | "active";
type KSort = "days" | "value" | "no";

function Pager({ total, page, onPage }: { total: number; page: number; onPage: (p: number) => void }) {
  if (total <= PAGE_SIZE) return null;
  const pages = Math.ceil(total / PAGE_SIZE);
  return (
    <div className="nxvd-pg">
      <span>{page * PAGE_SIZE + 1}–{Math.min(total, page * PAGE_SIZE + PAGE_SIZE)} จาก {total}</span>
      <div>
        <button type="button" className="nxvd-btn sm" disabled={page === 0} onClick={() => onPage(page - 1)}>ก่อนหน้า</button>
        <button type="button" className="nxvd-btn sm" disabled={page >= pages - 1} onClick={() => onPage(page + 1)}>ถัดไป</button>
      </div>
    </div>
  );
}

function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="nxvp-empty"><b>{title}</b>{children}</div>;
}

export function VendorDetailView({
  vendor, contacts, contracts, vendorAssets, purchasedAssets, purchaseSummary, procurements, scorecard, claims,
  allAssets, vendorOptions, allVendorNames, sites, nowMs, avgTurnaroundAllVendors, incidentWaitStats, auditLog,
}: {
  vendor: VendorProfile;
  contacts: VendorContactRow[];
  contracts: ContractDetail[];
  vendorAssets: { id: number; assetId: string; label: string; status: keyof typeof ASSET_STATUS_LABEL; warrantyEnd: string | null }[];
  purchasedAssets: PurchasedAsset[];
  purchaseSummary: VendorSpend;
  procurements: VendorProcurement[];
  scorecard: VendorScorecardRow | null;
  claims: VendorClaim[];
  allAssets: AssetOption[]; vendorOptions: VendorOption[]; allVendorNames: VendorOption[]; sites: SiteOption[];
  /** เวลาปัจจุบันจาก server — ห้ามเรียก Date.now() ตอน render ฝั่ง client (hydration mismatch) */
  nowMs: number;
  avgTurnaroundAllVendors: number | null;
  /** เวลารอผู้ให้บริการเฉลี่ยตอนเกิดเหตุขัดข้องระบบ — count = จำนวนเหตุที่ผูกกับร้านนี้ */
  incidentWaitStats?: { count: number; avgMinutes: number | null; totalMinutes?: number };
  auditLog: AuditTrailRow[];
}) {
  // เกณฑ์ "ใกล้หมดอายุ" ของสัญญาและประกัน — /settings/policies (เดียวกับศูนย์แจ้งเตือน)
  const { contract: CONTRACT_EXPIRY_WINDOW_DAYS, warranty: WARRANTY_SOON_DAYS } = usePolicy().alertWindows;
  const router = useRouter();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const [pending, start] = useTransition();
  const [tab, selectTab] = useUrlTab(TABS, "contracts");

  const [kQuery, setKQuery] = useState("");
  const [kFilter, setKFilter] = useState<KFilter>("all");
  const [kSort, setKSort] = useState<KSort>("days");
  const [kOpen, setKOpen] = useState<number | null>(null);
  const [aList, setAList] = useState<"bought" | "kept">("bought");
  const [aQuery, setAQuery] = useState("");
  const [aFilter, setAFilter] = useState<string | null>(null);
  const [aPage, setAPage] = useState(0);
  const [keptPage, setKeptPage] = useState(0);

  const now = new Date(nowMs);
  const daysTo = (iso: string | null) => daysUntil(iso, now);
  const status: VendorStatus = isVendorStatus(vendor.status) ? vendor.status : "active";

  // บันทึกคะแนนทันทีที่แตะ (ไม่มีปุ่มยืนยัน) จึงต้องมี "เลิกทำ" ใน toast — คะแนนนี้ใช้ตัดสินใจต่อสัญญา
  function saveRating(next: number | null, prev: number | null, undoable: boolean) {
    start(async () => {
      const r = await renameVendor({ id: vendor.id, name: vendor.name, rating: next });
      if (!r.ok) { toast.error(r.error ?? "บันทึกไม่สำเร็จ"); return; }
      const msg = next ? `ให้คะแนน ${next} ดาวแล้ว` : "ล้างคะแนนแล้ว";
      if (undoable) toast.success(msg, { action: { label: "เลิกทำ", onClick: () => saveRating(prev, next, false) } });
      else toast.success(msg);
      router.refresh();
    });
  }

  async function changeStatus(next: string) {
    if (!isVendorStatus(next) || next === status) return;
    // ตั้ง "บัญชีดำ" กระทบการตัดสินใจจัดซื้อ/ส่งซ่อมทั้งระบบ — ถามยืนยันให้เสร็จก่อนเปิด transition (ห้าม await confirm ใน startTransition)
    if (next === "blacklist") {
      const ok = await confirm({
        title: "ตั้งเป็นบัญชีดำ?",
        description: "ผู้ให้บริการรายนี้จะถูกทำเครื่องหมายว่าไม่ควรใช้งานต่อ มีผลกับการตัดสินใจจัดซื้อและส่งซ่อมในอนาคต เปลี่ยนสถานะกลับได้ภายหลัง",
        confirmLabel: "ตั้งเป็นบัญชีดำ",
        tone: "destructive",
      });
      if (!ok) return;
    }
    start(async () => {
      const r = await setVendorStatus({ id: vendor.id, status: next });
      if (!r.ok) { toast.error(r.error ?? "เปลี่ยนสถานะไม่สำเร็จ"); return; }
      toast.success(`เปลี่ยนสถานะเป็น “${VENDOR_STATUS_LABEL[next]}” แล้ว`);
      router.refresh();
    });
  }

  /* ── สัญญา ── */
  const withDays = contracts.map((c) => ({ c, d: daysTo(c.endDate) ?? 0 }));
  const kKind = (d: number): Exclude<KFilter, "all"> => (d < 0 ? "expired" : d <= CONTRACT_EXPIRY_WINDOW_DAYS ? "expiring" : "active");
  const live = withDays.filter((x) => x.d >= 0);
  const hot = withDays.filter((x) => x.d <= CONTRACT_EXPIRY_WINDOW_DAYS).length;
  const nextDays = live.length ? Math.min(...live.map((x) => x.d)) : null;
  const kNeedle = kQuery.trim().toLowerCase();
  const kRows = withDays
    .filter((x) => (!kNeedle || `${x.c.contractNo} ${x.c.title} ${x.c.slaTerms ?? ""}`.toLowerCase().includes(kNeedle)) && (kFilter === "all" || kKind(x.d) === kFilter))
    .sort((a, b) => (kSort === "value" ? (b.c.value ?? 0) - (a.c.value ?? 0) : kSort === "no" ? a.c.contractNo.localeCompare(b.c.contractNo) : a.d - b.d));
  const kCount = (k: Exclude<KFilter, "all">) => withDays.filter((x) => kKind(x.d) === k).length;

  /* ── ทรัพย์สิน ── */
  const warranty = (iso: string | null) => daysTo(iso);
  const isOut = (a: PurchasedAsset) => { const d = warranty(a.warrantyEnd); return d != null && d < 0; };
  const isSoon = (a: PurchasedAsset) => { const d = warranty(a.warrantyEnd); return d != null && d >= 0 && d <= WARRANTY_SOON_DAYS; };
  const categories = Array.from(purchasedAssets.reduce((m, a) => m.set(a.categoryName, (m.get(a.categoryName) ?? 0) + 1), new Map<string, number>()))
    .sort((a, b) => b[1] - a[1]);
  const aNeedle = aQuery.trim().toLowerCase();
  const aRows = purchasedAssets.filter((a) =>
    (!aNeedle || `${a.assetId} ${a.label} ${a.categoryName}`.toLowerCase().includes(aNeedle))
    && (!aFilter || (aFilter === "#out" ? isOut(a) : aFilter === "#soon" ? isSoon(a) : a.categoryName === aFilter)));
  const aCur = Math.min(aPage, Math.max(0, Math.ceil(aRows.length / PAGE_SIZE) - 1));
  const keptCur = Math.min(keptPage, Math.max(0, Math.ceil(vendorAssets.length / PAGE_SIZE) - 1));
  const uniqueAssets = new Set([...purchasedAssets.map((a) => a.id), ...vendorAssets.map((a) => a.id)]).size;

  /* ── ยอดซื้อ ── */
  const spendRows: { key: string; label: string; count: string; amount: number }[] = [];
  if (purchaseSummary.assetCount > 0) spendRows.push({ key: "asset", label: "ซื้ออุปกรณ์", count: `${purchaseSummary.assetCount.toLocaleString("th-TH")} เครื่อง`, amount: purchaseSummary.assetTotal });
  if (purchaseSummary.stockReceiptCount > 0) spendRows.push({ key: "stock", label: "รับของเข้าคลัง (50 ครั้งล่าสุด)", count: `${purchaseSummary.stockReceiptCount.toLocaleString("th-TH")} ครั้ง`, amount: purchaseSummary.stockTotal });
  for (const y of purchaseSummary.spendByYear) {
    spendRows.push({ key: `fy${y.fiscalYearBE}`, label: `เบิกจ่ายตามงบ ปีงบ ${y.fiscalYearBE}`, count: `${y.count.toLocaleString("th-TH")} รายการ`, amount: y.net });
  }
  const repairCount = scorecard?.ticketCount ?? 0;

  const chip = (label: string, count: number, pressed: boolean, onClick: () => void) => (
    <button type="button" className="nxvd-fc" aria-pressed={pressed} onClick={onClick}>{label} <b>{count}</b></button>
  );
  const addContract = (
    <ContractDialog assets={allAssets} vendors={vendorOptions} sites={sites} defaultVendorId={vendor.id}
      trigger={(open) => <button type="button" className="nxvd-btn sm solid" onClick={open}>เพิ่มสัญญา</button>} />
  );

  const tabCells: Array<{ key: Tab; label: string; value: ReactNode; unit?: string; sub: string; tone?: string }> = [
    {
      key: "contracts", label: "สัญญา", value: live.length, unit: "ฉบับ",
      sub: hot ? `ต้องต่ออายุ ${hot} ฉบับ` : live.length ? `${baht(live.reduce((s, x) => s + (x.c.value ?? 0), 0))} · หมดเร็วสุดอีก ${nextDays} วัน` : contracts.length ? "หมดอายุแล้วทุกฉบับ" : "ไม่มีสัญญา",
      tone: hot ? "warn" : live.length ? "ok" : undefined,
    },
    { key: "assets", label: "ทรัพย์สิน", value: uniqueAssets, unit: "เครื่อง", sub: `ซื้อ ${purchasedAssets.length} · ดูแลตามสัญญา ${vendorAssets.length}` },
    {
      key: "repairs", label: "งานซ่อมและเคลม", value: repairCount, unit: "ใบ",
      sub: repairCount ? `ค่าซ่อม ${baht(scorecard?.totalCost ?? 0)} · เคลม ${claims.length} ใบ` : "ยังไม่เคยส่งซ่อม",
    },
    {
      key: "spend", label: "ยอดซื้อ", value: purchaseSummary.assetCount ? baht(purchaseSummary.assetTotal) : spendRows.length ? `${spendRows.length} แหล่ง` : "฿0",
      sub: purchaseSummary.assetCount ? `ซื้ออุปกรณ์ ${purchaseSummary.assetCount} เครื่อง` : spendRows.length ? "ดูยอดแยกตามแหล่งข้อมูล" : "ยังไม่มีประวัติซื้อ",
    },
    { key: "log", label: "ประวัติการแก้ไข", value: auditLog.length, unit: "ครั้ง", sub: auditLog.length ? `ล่าสุด ${formatDate(auditLog[0].createdAt)}` : "ยังไม่มีการแก้ไข" },
  ];

  const info: Array<[string, ReactNode]> = [];
  if (vendor.serviceType) info.push(["ประเภทบริการ", vendor.serviceType]);
  if (vendor.taxId) info.push(["เลขผู้เสียภาษี", <span key="t" style={{ fontFamily: "var(--nx-mono)" }}>{vendor.taxId}</span>]);
  if (vendor.website) info.push(["เว็บไซต์", <a key="w" href={vendor.website} target="_blank" rel="noopener noreferrer">{vendor.website}</a>]);
  if (vendor.address) info.push(["ที่อยู่", <span key="a" style={{ whiteSpace: "pre-line" }}>{vendor.address}</span>]);
  if (vendor.remark) info.push(["หมายเหตุ", <span key="r" style={{ whiteSpace: "pre-line" }}>{vendor.remark}</span>]);

  /* ── เนื้อหาของแต่ละแท็บ ── */
  const contractsPane = (
    <div className="nxvp-card">
      <div className="nxvp-bh">
        <h2>สัญญากับร้านนี้<span>{kRows.length} ฉบับ</span></h2>
        <div className="nxvp-tools">
          {contracts.length > 0 && (
            <>
              <input className="nxvp-q" type="search" placeholder="ค้นหาเลขที่หรือชื่อสัญญา" aria-label="ค้นหาสัญญา" value={kQuery} onChange={(e) => setKQuery(e.target.value)} />
              <Select className="nxvp-sel" aria-label="เรียงสัญญาตาม" value={kSort} onChange={(e) => setKSort(e.target.value as KSort)}>
                <option value="days">เรียง: ใกล้หมดก่อน</option>
                <option value="value">เรียง: มูลค่ามากก่อน</option>
                <option value="no">เรียง: เลขที่สัญญา</option>
              </Select>
            </>
          )}
          {addContract}
        </div>
      </div>
      {contracts.length === 0 ? (
        <Empty title="ยังไม่มีสัญญา">บันทึกสัญญาบริการ MA เช่า หรืออินเทอร์เน็ต ฉบับแรกของร้านนี้ได้จากปุ่มเพิ่มสัญญา</Empty>
      ) : (
        <>
          <div className="nxvp-flt">
            {chip("ใกล้หมดอายุ", kCount("expiring"), kFilter === "expiring", () => setKFilter(kFilter === "expiring" ? "all" : "expiring"))}
            {chip("หมดแล้ว", kCount("expired"), kFilter === "expired", () => setKFilter(kFilter === "expired" ? "all" : "expired"))}
            {chip("ใช้งานปกติ", kCount("active"), kFilter === "active", () => setKFilter(kFilter === "active" ? "all" : "active"))}
          </div>
          {kRows.length === 0 && (
            <Empty title="ไม่พบสัญญาที่ตรงกับตัวกรอง">
              <button type="button" className="nxvd-btn sm" onClick={() => { setKQuery(""); setKFilter("all"); }}>ล้างตัวกรอง</button>
            </Empty>
          )}
          {kRows.map(({ c, d }) => {
            const startMs = new Date(c.startDate).getTime(), endMs = new Date(c.endDate).getTime();
            const passed = endMs > startMs ? Math.max(0, Math.min(100, ((nowMs - startMs) / (endMs - startMs)) * 100)) : 100;
            const tone = contractTone(d, CONTRACT_EXPIRY_WINDOW_DAYS);
            const open = kOpen === c.id;
            const contact = [c.contactName, c.contactPhone, c.contactEmail].filter(Boolean).join(" · ");
            return (
              <article className="nxvp-k" key={c.id}>
                <div className="nxvp-kh">
                  <Link href={`/contracts/${c.contractNo}`}><b>{c.title}</b><small>{c.contractNo}</small></Link>
                  <div className="d" style={toneVar(tone)}>
                    <b>{contractDaysLabel(d)}</b>
                    <small>{d < 0 ? "ต้องต่ออายุหรือปิดสัญญา" : d <= CONTRACT_EXPIRY_WINDOW_DAYS ? "ถึงเวลาเตรียมต่ออายุ" : c.autoRenew ? "ต่ออายุอัตโนมัติ" : "ยังไม่ต้องทำอะไร"}</small>
                  </div>
                </div>
                <div className="nxvp-term" style={toneVar(tone)}>
                  <div className="bar" role="img" aria-label={`ผ่านมาแล้ว ${Math.round(passed)}% ของอายุสัญญา`}>
                    <i style={{ width: `${passed}%` }} /><u style={{ left: `${passed}%` }} />
                  </div>
                  <div className="ends">
                    <span>เริ่ม {formatDate(c.startDate)}</span><span>วันนี้ ผ่านมา {Math.round(passed)}%</span><span>สิ้นสุด {formatDate(c.endDate)}</span>
                  </div>
                </div>
                <div className="nxvp-kf">
                  <div className="facts">
                    <span><b>มูลค่า</b>{c.value != null ? baht(c.value) : "ไม่ระบุ"}{c.billingCycle ? ` · ${c.billingCycle}` : ""}</span>
                    <span><b>ประเภท</b>{CONTRACT_KIND_LABEL[c.kind]}</span>
                    <span><b>เครื่อง</b>{c.assetIds.length}</span>
                    <span><b>ไฟล์แนบ</b>{c.attachments.length}</span>
                  </div>
                  <div className="acts">
                    <button type="button" className="nxvd-btn sm" aria-expanded={open} onClick={() => setKOpen(open ? null : c.id)}>{open ? "ซ่อนรายละเอียด" : "รายละเอียด"}</button>
                    <ContractDialog assets={allAssets} vendors={vendorOptions} sites={sites} contract={c}
                      trigger={(openDialog) => <button type="button" className="nxvd-btn sm" onClick={openDialog} aria-label={`แก้ไขสัญญา ${c.contractNo}`}>แก้ไข</button>} />
                  </div>
                </div>
                {open && (
                  <div className="nxvp-kx">
                    <dl className="nxvp-dl">
                      <dt>ต่ออายุอัตโนมัติ</dt><dd>{c.autoRenew ? "ใช่" : "ไม่ ต้องต่อเอง"}</dd>
                      <dt>ผู้ติดต่อของสัญญา</dt><dd>{contact || "ยังไม่ระบุ"}{c.contactNote ? ` (${c.contactNote})` : ""}</dd>
                      <dt>เงื่อนไข SLA</dt><dd style={{ whiteSpace: "pre-line" }}>{c.slaTerms || "ยังไม่ระบุ"}</dd>
                      <dt>หมายเหตุ</dt><dd style={{ whiteSpace: "pre-line" }}>{c.notes || "ไม่มี"}</dd>
                    </dl>
                  </div>
                )}
              </article>
            );
          })}
        </>
      )}
    </div>
  );

  const assetSeg = (
    <div className="nx-seg" role="group" aria-label="ชุดทรัพย์สิน">
      <button type="button" aria-pressed={aList === "bought"} onClick={() => setAList("bought")}>ซื้อจากร้านนี้ {purchasedAssets.length}</button>
      <button type="button" aria-pressed={aList === "kept"} onClick={() => setAList("kept")}>ดูแลตามสัญญา {vendorAssets.length}</button>
    </div>
  );
  const warrantyCell = (iso: string | null) => {
    const d = warranty(iso);
    if (!iso || d == null) return <span className="nil">ไม่ระบุ</span>;
    return (
      <>
        <span className={d < 0 ? "nxvd-crit" : d <= WARRANTY_SOON_DAYS ? "nxvd-warn" : undefined}>{formatDate(iso)}</span>
        <small>{d < 0 ? `หมดมาแล้ว ${(-d).toLocaleString("th-TH")} วัน` : `เหลือ ${d.toLocaleString("th-TH")} วัน`}</small>
      </>
    );
  };
  // "ซื้อจากร้านนี้" (Asset.vendorId) กับ "ดูแลตามสัญญา" (ContractAsset) เป็นความสัมพันธ์คนละอันโดยเจตนา เครื่องเดียวอยู่ได้ทั้งสองรายการ
  const assetsPane = aList === "kept" ? (
    <div className="nxvp-card">
      <div className="nxvp-bh"><h2>ทรัพย์สินที่ดูแลตามสัญญา<span>{vendorAssets.length} เครื่อง</span></h2><div className="nxvp-tools">{assetSeg}</div></div>
      {vendorAssets.length === 0 ? (
        <Empty title="ไม่มีเครื่องผูกกับสัญญาของร้านนี้">เครื่องจะขึ้นที่นี่เมื่อถูกผูกไว้ในสัญญา MA หรือสัญญาบริการของร้านนี้</Empty>
      ) : (
        <>
          <table className="nxvp-tbl">
            <thead><tr><th>อุปกรณ์</th><th>สถานะ</th><th>ประกัน</th></tr></thead>
            <tbody>
              {vendorAssets.slice(keptCur * PAGE_SIZE, keptCur * PAGE_SIZE + PAGE_SIZE).map((a) => (
                <tr key={a.id}>
                  <td className="w"><Link href={`/assets/item/${a.assetId}`}><b>{a.assetId}</b><span>{a.label || "-"}</span></Link></td>
                  <td><span className={`nxvd-st ${ASSET_STATUS_CLASS[a.status] ?? "off"}`}>{ASSET_STATUS_LABEL[a.status]}</span></td>
                  <td data-l="ประกัน">{warrantyCell(a.warrantyEnd)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <Pager total={vendorAssets.length} page={keptCur} onPage={setKeptPage} />
        </>
      )}
    </div>
  ) : (
    <div className="nxvp-card">
      <div className="nxvp-bh">
        <h2>
          อุปกรณ์ที่ซื้อจากร้านนี้
          <span>
            {purchasedAssets.length ? `${aRows.length} จาก ${purchaseSummary.assetCount.toLocaleString("th-TH")} เครื่อง · รวม ${baht(purchaseSummary.assetTotal)}` : "0 เครื่อง"}
          </span>
        </h2>
        <div className="nxvp-tools">
          {purchasedAssets.length > 0 && (
            <input className="nxvp-q" type="search" placeholder="ค้นหารหัส ชื่อ หมวด" aria-label="ค้นหาอุปกรณ์ที่ซื้อจากร้านนี้" value={aQuery}
              onChange={(e) => { setAQuery(e.target.value); setAPage(0); }} />
          )}
          {assetSeg}
        </div>
      </div>
      {purchasedAssets.length === 0 ? (
        <Empty title="ยังไม่เคยซื้ออุปกรณ์จากร้านนี้">อุปกรณ์จะขึ้นที่นี่เมื่อเลือกร้านนี้เป็นผู้ขายในหน้าอุปกรณ์</Empty>
      ) : (
        <>
          <div className="nxvp-flt">
            {chip("หมดประกันแล้ว", purchasedAssets.filter(isOut).length, aFilter === "#out", () => { setAFilter(aFilter === "#out" ? null : "#out"); setAPage(0); })}
            {chip(`ใกล้หมดประกัน (${WARRANTY_SOON_DAYS} วัน)`, purchasedAssets.filter(isSoon).length, aFilter === "#soon", () => { setAFilter(aFilter === "#soon" ? null : "#soon"); setAPage(0); })}
            {categories.map(([name, count]) => (
              <span key={name} style={{ display: "contents" }}>{chip(name, count, aFilter === name, () => { setAFilter(aFilter === name ? null : name); setAPage(0); })}</span>
            ))}
          </div>
          {purchaseSummary.assetCount > purchasedAssets.length && (
            <p className="nxvp-none" style={{ padding: "0 18px 12px" }}>แสดง {purchasedAssets.length} เครื่องล่าสุดจากทั้งหมด {purchaseSummary.assetCount.toLocaleString("th-TH")} เครื่อง</p>
          )}
          {aRows.length === 0 ? (
            <Empty title="ไม่พบอุปกรณ์ที่ตรงกับตัวกรอง">
              <button type="button" className="nxvd-btn sm" onClick={() => { setAQuery(""); setAFilter(null); }}>ล้างตัวกรอง</button>
            </Empty>
          ) : (
            <>
              <table className="nxvp-tbl">
                <thead><tr><th>อุปกรณ์</th><th>หมวด</th><th>สถานะ</th><th className="r">ราคาซื้อ</th><th>วันที่รับเข้า</th><th>ประกัน</th></tr></thead>
                <tbody>
                  {aRows.slice(aCur * PAGE_SIZE, aCur * PAGE_SIZE + PAGE_SIZE).map((a) => (
                    <tr key={a.id}>
                      <td className="w"><Link href={`/assets/item/${a.assetId}`}><b>{a.assetId}</b><span>{a.label || "-"}</span></Link></td>
                      <td data-l="หมวด">{a.categoryName}</td>
                      <td><span className={`nxvd-st ${ASSET_STATUS_CLASS[a.status] ?? "off"}`}>{ASSET_STATUS_LABEL[a.status]}</span></td>
                      <td className={`r${a.purchasePrice == null ? " is-nil" : ""}`} data-l="ราคา">{a.purchasePrice != null ? baht(a.purchasePrice) : <span className="nil">ไม่ระบุ</span>}</td>
                      <td className={a.dateAdded ? undefined : "is-nil"} data-l="รับเข้า">{a.dateAdded ? formatDate(a.dateAdded) : <span className="nil">ไม่ระบุ</span>}</td>
                      <td className={a.warrantyEnd ? undefined : "is-nil"} data-l="ประกัน">{warrantyCell(a.warrantyEnd)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <Pager total={aRows.length} page={aCur} onPage={setAPage} />
            </>
          )}
        </>
      )}
    </div>
  );

  const wait = incidentWaitStats && incidentWaitStats.count > 0 ? incidentWaitStats : null;
  const waitMetric = wait && (
    <div className="nxvp-m wide">
      <span className="l">เวลารอผู้ให้บริการเฉลี่ย (เหตุขัดข้อง)</span>
      <span className="v">
        {wait.avgMinutes == null ? "—" : wait.avgMinutes >= 60 ? <>{(wait.avgMinutes / 60).toFixed(1)}<small>ชม.</small></> : <>{Math.round(wait.avgMinutes)}<small>นาที</small></>}
      </span>
      <span className="s">
        จากเหตุขัดข้องระบบที่ผูกกับร้านนี้ {wait.count.toLocaleString("th-TH")} ครั้ง
        {wait.totalMinutes ? ` · รวม ${(wait.totalMinutes / 60).toFixed(1)} ชม.` : ""}
        {" · นับเฉพาะช่วงหลังทีมวางทางเลี่ยงให้ผู้ใช้ทำงานต่อได้แล้ว จึงเป็นเวลารอของผู้ให้บริการจริง"}
      </span>
    </div>
  );
  const diff = scorecard?.avgTurnaroundDays != null && avgTurnaroundAllVendors != null ? scorecard.avgTurnaroundDays - avgTurnaroundAllVendors : null;
  const rec = scorecard?.recurrenceRatePercent ?? null;
  const recTone = rec == null ? undefined : rec > 20 ? "crit" : rec > 0 ? "warn" : "ok";
  // เจตนาไม่มี "คะแนนรวม /100" — ระบบไม่ได้เก็บข้อมูลที่จะคำนวณได้จริง โชว์เฉพาะตัวเลขที่มีที่มา
  const repairsPane = (
    <>
      <div className="nxvp-card">
        <div className="nxvp-bh">
          <h2>คะแนนร้านซ่อม</h2>
          {repairCount > 0 && <div className="nxvp-tools"><Link className="nxvd-btn sm" href="/reports/vendors">เทียบกับร้านอื่น</Link></div>}
        </div>
        {!scorecard || repairCount === 0 ? (
          <>
            <Empty title="ยังไม่เคยส่งซ่อมกับร้านนี้">คะแนนจะคำนวณเมื่อมีใบซ่อมที่ปิดงานแล้ว</Empty>
            {waitMetric && <div className="nxvp-ms">{waitMetric}</div>}
          </>
        ) : (
          <div className="nxvp-ms">
            <div className="nxvp-m"><span className="l">ใบซ่อมทั้งหมด</span><span className="v">{repairCount.toLocaleString("th-TH")}<small>ใบ</small></span><span className="s">ไม่นับใบที่ยกเลิก</span></div>
            <div className="nxvp-m"><span className="l">ค่าซ่อมรวม</span><span className="v">{baht(scorecard.totalCost)}</span><span className="s">รวมค่าใช้จ่ายจริงของทุกใบ</span></div>
            <div className="nxvp-m">
              <span className="l">เวลาซ่อมเฉลี่ย</span>
              <span className="v">{scorecard.avgTurnaroundDays != null ? <>{scorecard.avgTurnaroundDays.toFixed(1)}<small>วัน</small></> : "—"}</span>
              <span className={`s${diff != null && diff > 0 ? " nxvd-warn" : ""}`}>
                {scorecard.avgTurnaroundDays == null ? "ยังไม่มีใบที่ปิดงาน (ต้องมีทั้งวันส่งและวันรับคืน)"
                  : diff == null ? "ยังเทียบกับร้านอื่นไม่ได้"
                  : diff <= 0 ? `เร็วกว่าค่าเฉลี่ยทุกร้าน ${Math.abs(diff).toFixed(1)} วัน` : `ช้ากว่าค่าเฉลี่ยทุกร้าน ${diff.toFixed(1)} วัน`}
              </span>
            </div>
            <div className="nxvp-m" style={recTone ? toneVar(recTone) : undefined}>
              <span className="l">ซ่อมซ้ำภายใน 30 วัน</span>
              <span className="v">{rec != null ? <>{rec.toFixed(0)}<small>%</small></> : "—"}</span>
              {rec != null && (
                <span className="meter" role="img" aria-label={`ซ่อมซ้ำภายใน 30 วัน ${rec.toFixed(0)} เปอร์เซ็นต์`}>
                  <i style={{ width: `${Math.min(100, Math.max(rec, rec > 0 ? 4 : 0))}%` }} />
                </span>
              )}
              <span className="s">{rec != null ? "เครื่องที่ซ่อมแล้วกลับมาเปิดใบใหม่ภายใน 30 วัน ยิ่งน้อยยิ่งดี" : "ยังไม่มีใบที่ปิดงาน"}</span>
            </div>
            {waitMetric}
          </div>
        )}
      </div>
      <div className="nxvp-card">
        <div className="nxvp-bh"><h2>ประวัติเคลมประกัน<span>{claims.length} ใบ</span></h2></div>
        {claims.length === 0 ? <Empty title="ยังไม่เคยเคลมประกันกับร้านนี้" /> : (
          <table className="nxvp-tbl">
            <thead><tr><th>ใบซ่อม</th><th>อุปกรณ์</th><th>เลขเคลมของร้าน</th><th>วันที่เปิดใบ</th><th>ผลการเคลม</th></tr></thead>
            <tbody>
              {claims.map((c) => (
                <tr key={c.id}>
                  <td className="w"><Link href={`/repairs/${c.ticketNo}`}><b>{c.ticketNo}</b></Link></td>
                  <td data-l="อุปกรณ์">{c.assetCode}{c.assetLabel ? ` · ${c.assetLabel}` : ""}</td>
                  <td className={c.claimRef ? undefined : "is-nil"} data-l="เลขเคลม">{c.claimRef ?? <span className="nil">ไม่ระบุ</span>}</td>
                  <td data-l="เปิดใบ">{formatDate(c.createdAt)}</td>
                  <td>
                    <span className={`nxvd-st ${c.claimOutcome ? CLAIM_OUTCOME_CLASS[c.claimOutcome] ?? "" : "off"}`}>{c.claimOutcome ? CLAIM_OUTCOME_LABEL[c.claimOutcome] : "ยังไม่ระบุผล"}</span>
                    {c.replacementSerial && <small>ได้ S/N {c.replacementSerial}</small>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );

  // ⚠️ ไม่รวมยอดทั้งสามแหล่งเป็นตัวเลขเดียว — บางรายการถูกบันทึกทั้งใน Asset และ Expense = นับซ้ำ
  const spendPane = (
    <div className="nxvp-card">
      <div className="nxvp-bh"><h2>ยอดซื้อและประวัติจัดซื้อ</h2></div>
      {spendRows.length === 0 && procurements.length === 0 && (
        <Empty title="ยังไม่มีประวัติซื้อจากร้านนี้">ยอดจะขึ้นเมื่อมีอุปกรณ์ ของเข้าคลัง หรือรายการเบิกจ่ายที่ผูกกับร้านนี้</Empty>
      )}
      {spendRows.length > 0 && (
        <table className="nxvp-tbl">
          <thead><tr><th>แหล่งข้อมูล</th><th className="r">จำนวน</th><th className="r">ยอด (บาท)</th></tr></thead>
          <tbody>
            {spendRows.map((r) => (
              <tr key={r.key}><td className="w">{r.label}</td><td className="r" data-l="จำนวน">{r.count}</td><td className="r" data-l="ยอด">{baht(r.amount)}</td></tr>
            ))}
          </tbody>
          <tfoot>
            <tr><td colSpan={3} className="w">แต่ละแถวมาจากคนละแหล่งข้อมูล จึงไม่รวมเป็นยอดเดียว เพราะบางรายการถูกบันทึกไว้มากกว่าหนึ่งแหล่ง</td></tr>
          </tfoot>
        </table>
      )}
      {procurements.length > 0 && (
        <>
          {/* ข้อมูลเดิม — ตั้งแต่ 2569-09-23 IT ไม่บันทึก PO/ผู้ขายในคำขอเบิกแล้ว */}
          <div className="nxvp-sub">คำขอจัดซื้อที่บันทึก PO ไว้ (ข้อมูลเดิม)</div>
          <table className="nxvp-tbl">
            <tbody>
              {procurements.map((p) => (
                <tr key={p.id}>
                  <td className="w"><Link href={`/procurement/${p.requestNo}`}><b>{p.requestNo}</b><span>{p.poNumber ? `PO ${p.poNumber} · ` : ""}{formatDate(p.orderedAt)}</span></Link></td>
                  <td className="r">{PROCUREMENT_STATUS_LABEL[p.status] ?? p.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </div>
  );

  const logPane = (
    <div className="nxvp-card">
      <div className="nxvp-bh"><h2>ประวัติการแก้ไข<span>20 ครั้งล่าสุด</span></h2></div>
      {auditLog.length === 0 ? <Empty title="ยังไม่มีการแก้ไขข้อมูลร้านนี้" /> : auditLog.map((l) => (
        <div className="nxvp-log" key={l.id}>
          <time>{formatDateTime(l.createdAt)}</time>
          <div>{l.summary ?? "-"}<small>{AUDIT_ACTION_LABEL[l.action] ?? l.action} · โดย {l.byEmail ?? "ระบบ"}</small></div>
        </div>
      ))}
    </div>
  );

  const panes: Record<Tab, ReactNode> = { contracts: contractsPane, assets: assetsPane, repairs: repairsPane, spend: spendPane, log: logPane };

  return (
    <div className="nxvp nxvd nx-enter">
      <Link className="nxvp-back" href="/vendors">← ผู้ให้บริการทั้งหมด</Link>
      <div className="nxvp-cols">
        <aside className="nxvp-card nxvp-side" aria-label="นามบัตรของร้าน">
          <div className="nxvd-dh">
            <span className="nxvd-logo" aria-hidden="true">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {vendor.logoUrl ? <img src={vendor.logoUrl} alt="" /> : vendorInitials(vendor.name)}
            </span>
            <div><h2>{vendor.name}</h2><span className="nxvd-id">V-{vendor.id}</span></div>
          </div>
          <div className="nxvp-ctl">
            <Select className="nxvp-sel" aria-label="สถานะผู้ให้บริการ" value={status} disabled={pending} onChange={(e) => changeStatus(e.target.value)}>
              {VENDOR_STATUSES.map((s) => <option key={s} value={s}>{VENDOR_STATUS_LABEL[s]}</option>)}
            </Select>
            <VendorEditDialog vendor={vendor} vendors={allVendorNames}
              trigger={(open) => <button type="button" className="nxvd-btn" onClick={open}>แก้ไขข้อมูลร้าน</button>} />
            <div className="nxvp-rate" role="group" aria-label="คะแนนของเรา">
              <span>คะแนนของเรา</span>
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} type="button" className="nxvp-star" disabled={pending} aria-pressed={vendor.rating != null && n <= vendor.rating}
                  aria-label={`ให้ ${n} ดาว`} onClick={() => { if (n !== vendor.rating) saveRating(n, vendor.rating, true); }}>★</button>
              ))}
              {vendor.rating != null && <button type="button" className="nxvp-txt" disabled={pending} onClick={() => saveRating(null, vendor.rating, true)}>ล้างคะแนน</button>}
            </div>
          </div>

          <VendorContactsCard vendorId={vendor.id} contacts={contacts} />

          <section className="nxvd-sec">
            <div className="nxvp-sech"><h3>ข้อมูลบริษัท</h3></div>
            {info.length ? (
              <dl className="nxvp-dl">{info.map(([label, value]) => <div key={label} style={{ display: "contents" }}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
            ) : <p className="nxvp-none">ยังไม่มีข้อมูลบริษัท เพิ่มเลขผู้เสียภาษี ที่อยู่ เว็บไซต์ ได้จากปุ่มแก้ไขข้อมูลร้าน</p>}
          </section>
        </aside>

        <div className="nxvp-main">
          <div className="nxvp-card nxvp-tabs" role="tablist" aria-label="หมวดข้อมูลของผู้ให้บริการ">
            {tabCells.map((t) => (
              <button key={t.key} type="button" role="tab" id={`nxvp-tab-${t.key}`} aria-selected={tab === t.key} aria-controls="nxvp-panel"
                style={t.tone ? toneVar(t.tone) : undefined} onClick={() => selectTab(t.key)}>
                <span className="l">{t.label}</span>
                <span className="v">{t.value}{t.unit && <small>{t.unit}</small>}</span>
                <span className="s">{t.sub}</span>
              </button>
            ))}
          </div>
          <div role="tabpanel" id="nxvp-panel" aria-labelledby={`nxvp-tab-${tab}`} style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 16 }}>
            {panes[tab]}
          </div>
        </div>
      </div>
      {confirmDialog}
    </div>
  );
}
