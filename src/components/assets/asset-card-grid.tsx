"use client";

import Link from "next/link";
import {
  Cpu, Monitor, Keyboard, HardDrive, BatteryCharging, Phone, Smartphone,
  Tablet, ShieldCheck, Network, Wifi, Tv, Printer, Package, MapPin,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { formatCurrency, TH_TIME_ZONE, employeeDisplayName } from "@/lib/utils";
import { StatusBadge } from "@/components/assets/asset-table-shared";
import type { AssetRow } from "@/components/assets/asset-list-table";
import type { Column } from "@/components/ui/data-table";
import { hasValue } from "@/components/assets/asset-row-view";
import { OpenRepairChip } from "@/components/assets/open-repair-chip";

/**
 * คีย์ที่การ์ดมีที่ทางของตัวเองอยู่แล้ว (รูป/ชื่อ/บรรทัดสถานที่/แถว meta)
 * คอลัมน์อื่นที่ผู้ใช้เปิดจะไปต่อท้ายเป็นแถว label–value อัตโนมัติ
 */
const CARD_NATIVE_KEYS = new Set([
  "assetId", "deviceName", "actions", "brand", "serialNo", "ip", "phone", "deskPhone",
  "imei", "warrantyEnd", "status", "department", "site", "location", "assignedEmployee", "price",
]);

type Variant =
  | "computer" | "monitor" | "peripheral" | "accessory" | "ups"
  | "mobile" | "phone" | "tablet" | "accesscontrol" | "network" | "ap" | "generic";

const ICON: Record<Variant, LucideIcon> = {
  computer: Cpu, monitor: Monitor, peripheral: Keyboard, accessory: HardDrive,
  ups: BatteryCharging, mobile: Smartphone, phone: Phone, tablet: Tablet,
  accesscontrol: ShieldCheck, network: Network, ap: Wifi, generic: Package,
};

// อุปกรณ์พกพา — ใช้กรอบแนวตั้งแบบมือถือ/แท็บเล็ต
const PORTRAIT = new Set<Variant>(["mobile", "tablet"]);

export function AssetCardGrid({ data, variant, fields, columns = [], nowMs }: {
  data: AssetRow[];
  variant: Variant;
  fields?: Set<string>;
  /** ชุดคอลัมน์เดียวกับมุมมองตาราง — คอลัมน์ที่การ์ดไม่รู้จักเองจะขึ้นเป็นแถว label–value */
  columns?: Column<AssetRow>[];
  /** เวลาจาก server — ห้ามเรียก Date.now() ในนี้ (SSR กับ hydrate จะได้คนละค่า → React #418) */
  nowMs: number;
}) {
  const portrait = PORTRAIT.has(variant);
  // เดิมการ์ดรู้จักแค่ 13 คีย์ที่เขียนมือไว้ ติ๊กคอลัมน์อื่น (CPU/RAM/OS/ซ่อม/ผู้ขาย/…) แล้วเงียบ
  const extraCols = fields ? columns.filter((c) => fields.has(c.key) && !CARD_NATIVE_KEYS.has(c.key)) : [];
  return (
    <div className={portrait
      ? "grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6"
      : "grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"}>
      {data.map((r) => (
        <AssetCard key={r.id} asset={r} variant={variant} portrait={portrait} fields={fields} extraCols={extraCols} nowMs={nowMs} />
      ))}
      {data.length === 0 && (
        <p className="col-span-full py-12 text-center text-sm text-muted-foreground">ไม่มีรายการ</p>
      )}
    </div>
  );
}

function AssetCard({ asset: r, variant, portrait, fields, extraCols, nowMs }: { asset: AssetRow; variant: Variant; portrait: boolean; fields?: Set<string>; extraCols: Column<AssetRow>[]; nowMs: number }) {
  const Icon = ICON[variant] ?? Package;
  const brandSeries = [r.brand, r.series].filter(Boolean).join(" ");
  // แสดง field ตาม "คอลัมน์" ที่ผู้ใช้เปิดไว้ (ถ้าไม่ได้ส่ง fields มา = แสดงชุดมาตรฐาน)
  const show = (key: string) => !fields || fields.has(key);

  // บรรทัดเด่นบนรูปตามชนิด
  const highlight =
    (variant === "mobile" || variant === "tablet") && show("phone") ? r.phoneNumber :
    variant === "phone" && show("deskPhone") ? r.deskPhoneNumber :
    (variant === "accesscontrol" || variant === "network" || variant === "ap") && show("ip") ? r.ipAddress :
    null;

  // meta lines ประกอบตาม field ที่เปิด
  const loc = [show("department") && r.department?.name, show("site") && r.siteName, show("location") && r.location]
    .filter(Boolean).join(" · ");
  const metaRows: { label: string; value: string }[] = [];
  if (show("serialNo") && r.serialNo) metaRows.push({ label: "SN", value: r.serialNo });
  if (show("ip") && !highlight && r.ipAddress) metaRows.push({ label: "IP", value: r.ipAddress });
  if (show("phone") && variant !== "mobile" && variant !== "tablet" && r.phoneNumber) metaRows.push({ label: "เบอร์", value: r.phoneNumber });
  if (show("imei") && r.imei) metaRows.push({ label: "IMEI", value: r.imei });
  if (show("warrantyEnd") && r.warrantyEnd) metaRows.push({ label: "ประกัน", value: fmtDate(r.warrantyEnd) });

  return (
    <Link
      href={`/assets/item/${r.assetId}`}
      // เดิมไม่มีเงาตอนพักเลย (มีแค่ hover:shadow-lg) การ์ดจึงแบนราบไม่ยกตัวจากพื้น —
      // เพิ่ม shadow-sm + ring บาง ๆ ให้เห็นขอบการ์ดตลอดเวลา ไม่ใช่แค่ตอนชี้เมาส์
      className="motion-safe:hover:-translate-y-0.5 group block overflow-hidden rounded-xl border border-border bg-card shadow-sm ring-1 ring-foreground/[0.04] transition-all hover:border-primary/40 hover:shadow-lg hover:ring-primary/20"
    >
      {/* พื้นที่รูปเดิม from-muted to-muted/40 ต่างจากพื้นการ์ด (bg-card) แค่ 3-5% ความสว่างทั้งสองโหมด
          ช่องรูปกับเนื้อการ์ดจึงแยกไม่ออก — เติม border-b ให้มีเส้นแบ่งจริงเสมอ ไม่พึ่งคอนทราสต์สีอย่างเดียว */}
      {/* ไม่มีรูปจริง + จอมือถือ → ย่อช่องรูปเหลือแถบ 56px (พอให้ป้ายสถานะ/ชิปซ่อม) — เดิมกล่องไอคอนเปล่า
          สูง ~180px ต่อใบ ทำให้รายการ 20 เครื่องยาว ~10,000px บนมือถือ (วัดจริง 2569-09-26) */}
      <div className={`relative w-full border-b border-border bg-gradient-to-br from-muted via-muted/70 to-background ${
        r.photoUrl ? (portrait ? "aspect-[3/4]" : "aspect-video") : `h-14 sm:h-auto ${portrait ? "sm:aspect-[3/4]" : "sm:aspect-video"}`
      }`}>
        {r.photoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={r.photoUrl} alt={r.deviceName ?? r.assetId} className="h-full w-full object-cover transition-transform group-hover:scale-[1.03]" />
        ) : (
          <div className="flex h-full w-full items-center justify-start px-3 text-muted-foreground/45 sm:justify-center sm:px-0">
            <Icon className={portrait ? "h-6 w-6 sm:h-10 sm:w-10" : "h-6 w-6 sm:h-9 sm:w-9"} />
          </div>
        )}
        {/* ชิป "กำลังซ่อม" อยู่ใต้ป้ายสถานะ ไม่แทนที่ — asLink=false เพราะการ์ดทั้งใบเป็น <Link> อยู่แล้ว */}
        {show("status") && (
          <div className="absolute right-2 top-2 flex flex-col items-end gap-1">
            <StatusBadge status={r.status} />
            {r.openRepair && (
              <OpenRepairChip ticketNo={r.openRepair.ticketNo} expectedReturn={r.openRepair.expectedReturn} nowMs={nowMs} asLink={false} className="bg-card/90 backdrop-blur-sm" />
            )}
          </div>
        )}
        {highlight && (
          <div className="absolute bottom-2 left-2 rounded-md bg-black/65 px-1.5 py-0.5 font-mono text-xs font-medium text-white backdrop-blur-sm">
            {highlight}
          </div>
        )}
      </div>

      <div className="space-y-2 p-3">
        <div>
          <p className="truncate text-sm font-semibold text-foreground">{r.deviceName ?? r.itemType ?? (brandSeries || "-")}</p>
          <p className="font-mono text-xs font-medium text-primary">{r.assetId}</p>
          {show("brand") && !portrait && <p className="truncate text-xs text-muted-foreground">{brandSeries || "-"}</p>}
        </div>
        <div className="space-y-1 border-t border-border pt-2 text-xs text-muted-foreground">
          {loc && (
            <div className="flex items-center gap-1.5 truncate">
              <MapPin className="h-3 w-3 shrink-0" /><span className="truncate">{loc}</span>
            </div>
          )}
          {metaRows.map((m) => (
            <div key={m.label} className="flex items-center justify-between gap-2">
              <span className="shrink-0 text-muted-foreground">{m.label}</span>
              <span className="truncate font-mono text-foreground/90">{m.value}</span>
            </div>
          ))}
          {/* คอลัมน์ที่การ์ดไม่มีที่ทางเฉพาะ — render ด้วย col.render ตัวเดียวกับตาราง */}
          {extraCols.filter((col) => hasValue(col, r)).map((col) => (
            <div key={col.key} className="flex items-center justify-between gap-2">
              <span className="shrink-0 text-muted-foreground">{col.label}</span>
              <span className="min-w-0 truncate text-right text-foreground/90">{col.render(r)}</span>
            </div>
          ))}
          {(show("assignedEmployee") || (show("price") && !portrait)) && (
            <div className="flex items-center justify-between gap-2">
              <span className="truncate">{show("assignedEmployee") ? (r.assignedEmployee ? employeeDisplayName(r.assignedEmployee.fullName, r.assignedEmployee.nickname) : "—") : ""}</span>
              {show("price") && !portrait && <span className="shrink-0 tabular-nums text-foreground">{r.purchasePrice != null ? formatCurrency(r.purchasePrice) : ""}</span>}
            </div>
          )}
        </div>
      </div>
    </Link>
  );
}

function fmtDate(d: string | Date): string {
  try { return new Date(d).toLocaleDateString("th-TH", { year: "2-digit", month: "short", day: "numeric", timeZone: TH_TIME_ZONE }); }
  catch { return String(d); }
}
