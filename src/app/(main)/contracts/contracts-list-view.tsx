"use client";

import { Select } from "@/components/ui/select";
import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import Link from "@/components/ui/link";
import { Download, Plus, Search } from "lucide-react";
import { formatDate, formatCurrency } from "@/lib/utils";
import { usePolicy } from "@/components/policy-provider";
import { CONTRACT_KIND_LABEL, type ContractKind } from "@/lib/contract-kind";
import { ContractDialog, type AssetOption, type VendorOption, type SiteOption } from "@/components/contracts/contract-dialog";
import { CONTRACT_BILLING_LABEL } from "@/components/contracts/contract-labels";
import { DataPage, Tag } from "@/components/settings/nx-data-parts";
import "@/components/contracts/nx-contracts.css";

export type ContractListRow = {
  id: number; contractNo: string; title: string; kind: ContractKind;
  value: number | null; billingCycle: string | null;
  startDate: string; endDate: string; autoRenew: boolean;
  vendorId: number | null; vendorLabel: string | null;
  siteId: number | null; siteLabel: string | null;
  slaTerms: string | null;
  contactName: string | null; contactPhone: string | null; contactEmail: string | null; contactNote: string | null;
  notes: string | null;
  assetIds: number[]; assetCount: number;
  attachmentCount: number;
  daysLeft: number;
};

const PAGE_SIZE = 20;

/** สถานะของแถว — ลำดับตรวจเดียวกับตัวกรองของตารางเดิม (ยังไม่ผูกผู้ขายมาก่อนอายุสัญญา) */
export type ContractStatusKey = "unassigned" | "expired" | "expiring" | "active";
const STATUS_KEYS: readonly ContractStatusKey[] = ["unassigned", "expiring", "expired", "active"];
function statusOf(r: ContractListRow, windowDays: number): ContractStatusKey {
  if (r.vendorId == null) return "unassigned";
  if (r.daysLeft < 0) return "expired";
  if (r.daysLeft <= windowDays) return "expiring";
  return "active";
}
const STATUS_LABEL: Record<ContractStatusKey, string> = { unassigned: "ยังไม่ผูกผู้ขาย", expiring: "ใกล้หมดอายุ", expired: "หมดแล้ว", active: "ใช้งานปกติ" };
const STATUS_TONE: Record<ContractStatusKey, "ok" | "warn" | "bad" | "info"> = { unassigned: "info", expiring: "warn", expired: "bad", active: "ok" };

function daysText(daysLeft: number): string {
  return daysLeft < 0 ? `หมดแล้ว ${Math.abs(daysLeft).toLocaleString("th-TH")} วัน` : `เหลือ ${daysLeft.toLocaleString("th-TH")} วัน`;
}

type Col = {
  key: string; label: string; cls?: string;
  sortValue?: (r: ContractListRow) => string | number;
  /** ค่าว่าง — จอแคบซ่อนช่องนี้ของการ์ด */
  isNil?: (r: ContractListRow) => boolean;
  render: (r: ContractListRow) => ReactNode;
};

export function ContractsListView({ rows, totalValue, vendorOptions, assetOptions, sites, initialStatus, initialQuery }: {
  rows: ContractListRow[];
  totalValue: number;
  vendorOptions: VendorOption[];
  assetOptions: AssetOption[];
  sites: SiteOption[];
  /** จากลิงก์ภายนอก เช่น /contracts?contracts.s=expiring ของหน้าผู้ให้บริการ */
  initialStatus?: string;
  initialQuery?: string;
}) {
  const CONTRACT_EXPIRY_WINDOW_DAYS = usePolicy().alertWindows.contract;
  const router = useRouter();
  const [status, setStatus] = useState<ContractStatusKey | "all">(STATUS_KEYS.includes(initialStatus as ContractStatusKey) ? (initialStatus as ContractStatusKey) : "all");
  const [query, setQuery] = useState(initialQuery ?? "");
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 }>({ key: "end", dir: 1 });
  const [page, setPage] = useState(0);

  const columns: Col[] = [
    {
      key: "no", label: "เลขที่", sortValue: (r) => r.contractNo,
      render: (r) => <Link href={`/contracts/${r.contractNo}`} className="nxcn-mono" onClick={(e) => e.stopPropagation()}>{r.contractNo}</Link>,
    },
    {
      key: "title", label: "ชื่อสัญญา", sortValue: (r) => r.title.toLowerCase(),
      render: (r) => <>{r.title}<small>{CONTRACT_KIND_LABEL[r.kind]}</small></>,
    },
    {
      key: "vendor", label: "ผู้ให้บริการ", sortValue: (r) => (r.vendorLabel ?? "￿").toLowerCase(),
      render: (r) => <>{r.vendorLabel ?? <span className="nxcn-warn">ไม่ระบุผู้ขาย</span>}<small>{r.siteLabel ?? "ทุกสาขา"}</small></>,
    },
    {
      key: "end", label: "ช่วงวันที่", cls: "nw", sortValue: (r) => r.endDate,
      render: (r) => (
        <>
          {formatDate(r.startDate)} – {formatDate(r.endDate)}
          <small className={r.daysLeft < 0 ? "nxcn-crit" : r.daysLeft <= CONTRACT_EXPIRY_WINDOW_DAYS ? "nxcn-warn" : undefined}>{daysText(r.daysLeft)}</small>
        </>
      ),
    },
    {
      key: "value", label: "มูลค่า", cls: "r", sortValue: (r) => r.value ?? 0, isNil: (r) => r.value == null,
      render: (r) => <>{formatCurrency(r.value)}<small>{r.billingCycle ? (CONTRACT_BILLING_LABEL[r.billingCycle] ?? r.billingCycle) : "ไม่ระบุรอบบิล"}</small></>,
    },
    {
      key: "scope", label: "เครื่อง / ไฟล์", cls: "r", sortValue: (r) => r.assetCount, isNil: (r) => r.assetCount === 0 && r.attachmentCount === 0,
      render: (r) => <>{r.assetCount.toLocaleString("th-TH")} เครื่อง<small>{r.attachmentCount.toLocaleString("th-TH")} ไฟล์แนบ</small></>,
    },
    {
      key: "status", label: "สถานะ", sortValue: (r) => STATUS_LABEL[statusOf(r, CONTRACT_EXPIRY_WINDOW_DAYS)],
      render: (r) => { const s = statusOf(r, CONTRACT_EXPIRY_WINDOW_DAYS); return <><Tag tone={STATUS_TONE[s]}>{STATUS_LABEL[s]}</Tag><small>{r.autoRenew ? "ต่ออายุอัตโนมัติ" : "ต้องต่อเอง"}</small></>; },
    },
  ];

  const q = query.trim().toLowerCase();
  const filtered = rows.filter((r) =>
    (status === "all" || statusOf(r, CONTRACT_EXPIRY_WINDOW_DAYS) === status) &&
    (q === "" || `${r.contractNo} ${r.title} ${r.vendorLabel ?? ""} ${r.slaTerms ?? ""} ${r.siteLabel ?? ""} ${CONTRACT_KIND_LABEL[r.kind]}`.toLowerCase().includes(q)),
  );
  const sortValue = (columns.find((c) => c.key === sort.key && c.sortValue) ?? columns[3]).sortValue!;
  const sorted = [...filtered].sort((a, b) => {
    const x = sortValue(a), y = sortValue(b);
    const cmp = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "th");
    return cmp * sort.dir || a.contractNo.localeCompare(b.contractNo);
  });
  const pages = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  const cur = Math.min(page, pages - 1);
  const slice = sorted.slice(cur * PAGE_SIZE, cur * PAGE_SIZE + PAGE_SIZE);

  const count = (k: ContractStatusKey) => rows.filter((r) => statusOf(r, CONTRACT_EXPIRY_WINDOW_DAYS) === k).length;
  const chips: { key: ContractStatusKey | "all"; label: string; count: number; tone?: string }[] = [
    { key: "all", label: "ทั้งหมด", count: rows.length },
    { key: "expiring", label: `ใกล้หมดอายุ (${CONTRACT_EXPIRY_WINDOW_DAYS} วัน)`, count: count("expiring"), tone: "var(--nx-warn)" },
    { key: "expired", label: "หมดแล้ว", count: count("expired"), tone: "var(--nx-crit)" },
    { key: "active", label: "ใช้งานปกติ", count: count("active") },
    { key: "unassigned", label: "ยังไม่ผูกผู้ขาย", count: count("unassigned") },
  ];

  async function exportXlsx() {
    const { downloadXlsxSingle } = await import("@/lib/export/xlsx");
    await downloadXlsxSingle("contracts", "export", sorted.map((r) => ({
      "เลขที่": r.contractNo, "ชื่อสัญญา": r.title, "ประเภท": CONTRACT_KIND_LABEL[r.kind],
      "ผู้ให้บริการ": r.vendorLabel ?? "", "สาขา": r.siteLabel ?? "ทุกสาขา",
      "วันเริ่ม": formatDate(r.startDate), "วันสิ้นสุด": formatDate(r.endDate), "คงเหลือ (วัน)": r.daysLeft,
      "มูลค่า": r.value ?? "", "รอบบิล": r.billingCycle ? (CONTRACT_BILLING_LABEL[r.billingCycle] ?? r.billingCycle) : "",
      "ต่ออายุอัตโนมัติ": r.autoRenew ? "ใช่" : "ไม่", "เครื่องที่คุ้มครอง": r.assetCount, "ไฟล์แนบ": r.attachmentCount,
      "สถานะ": STATUS_LABEL[statusOf(r, CONTRACT_EXPIRY_WINDOW_DAYS)],
    })));
  }

  const sortable = columns.filter((c) => c.sortValue);
  return (
    <DataPage
      className="nxcn" back={null}
      title="ทะเบียนสัญญา"
      sub={`สัญญาบริการ MA เช่า และ ISP ทั้งองค์กร · มูลค่ารวมทุกฉบับ ${formatCurrency(totalValue)}`}
      actions={
        <ContractDialog assets={assetOptions} vendors={vendorOptions} sites={sites}
          trigger={(open) => <button type="button" className="nxr-btn pri" onClick={open}><Plus aria-hidden="true" />เพิ่มสัญญา</button>} />
      }
    >
      <div className="nxdm-sum" role="group" aria-label="กรองตามสถานะ">
        {chips.map((c) => (
          <button key={c.key} type="button" className="nxdm-chip" aria-pressed={status === c.key} onClick={() => { setStatus(c.key); setPage(0); }}>
            <b style={c.tone && c.count > 0 ? { color: c.tone } : undefined}>{c.count.toLocaleString("th-TH")}</b>{c.label}
          </button>
        ))}
      </div>

      <div className="nxdm-tools">
        <label className="nxr-search">
          <Search aria-hidden="true" />
          <input type="search" value={query} onChange={(e) => { setQuery(e.target.value); setPage(0); }} placeholder="ค้นหาเลขที่ ชื่อสัญญา ผู้ให้บริการ หรือ SLA" aria-label="ค้นหาสัญญา" />
        </label>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, minWidth: 0, maxWidth: "100%" }}>
          <Select className="nxdm-in nxcn-sort" style={{ width: "auto" }} aria-label="เรียงตาม" value={`${sort.key}|${sort.dir}`}
            onChange={(e) => { const [key, dir] = e.target.value.split("|"); setSort({ key, dir: dir === "-1" ? -1 : 1 }); }}>
            {sortable.flatMap((c) => [
              <option key={`${c.key}|1`} value={`${c.key}|1`}>{c.label} ↑</option>,
              <option key={`${c.key}|-1`} value={`${c.key}|-1`}>{c.label} ↓</option>,
            ])}
          </Select>
          <button type="button" className="nxr-btn" onClick={exportXlsx} disabled={!sorted.length}><Download aria-hidden="true" />ส่งออก Excel</button>
        </div>
      </div>

      <section className="nx-card nx-still nxcn-tblc">
        {sorted.length === 0 ? (
          <div className="nxdm-empty">
            <b>{rows.length === 0 ? "ยังไม่มีสัญญาในระบบ" : "ไม่พบสัญญาที่ตรงกับตัวกรอง"}</b>
            {rows.length === 0 ? "กด “เพิ่มสัญญา” เพื่อบันทึกฉบับแรก" : "ลองล้างคำค้น หรือเลือก “ทั้งหมด”"}
          </div>
        ) : (
          <table className="nxcn-tbl">
            <thead>
              <tr>
                {columns.map((c) => (
                  <th key={c.key} className={c.cls} aria-sort={sort.key === c.key ? (sort.dir > 0 ? "ascending" : "descending") : undefined}>
                    {c.sortValue
                      ? <button type="button" onClick={() => setSort(sort.key === c.key ? { key: c.key, dir: sort.dir > 0 ? -1 : 1 } : { key: c.key, dir: 1 })}>{c.label}</button>
                      : c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {slice.map((r) => (
                <tr key={r.id} tabIndex={0} aria-label={`เปิดสัญญา ${r.contractNo} ${r.title}`}
                  onClick={() => router.push(`/contracts/${r.contractNo}`)}
                  onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); router.push(`/contracts/${r.contractNo}`); } }}>
                  {columns.map((c, i) => (
                    <td key={c.key} className={`${c.cls ?? ""}${c.isNil?.(r) ? " is-nil" : ""}`} data-l={i > 1 ? c.label : undefined}>{c.render(r)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {sorted.length > PAGE_SIZE && (
          <div className="nxcn-pg">
            <span>{cur * PAGE_SIZE + 1}–{Math.min(sorted.length, cur * PAGE_SIZE + PAGE_SIZE)} จาก {sorted.length.toLocaleString("th-TH")}</span>
            <div>
              <button type="button" className="nxr-btn" disabled={cur === 0} onClick={() => setPage(cur - 1)}>ก่อนหน้า</button>
              <button type="button" className="nxr-btn" disabled={cur >= pages - 1} onClick={() => setPage(cur + 1)}>ถัดไป</button>
            </div>
          </div>
        )}
      </section>
    </DataPage>
  );
}
