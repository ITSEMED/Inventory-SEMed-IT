"use client";

import Link from "@/components/ui/link";
import {
  Cpu, Monitor, Keyboard, HardDrive, BatteryCharging, Phone, Smartphone,
  Tablet, ShieldCheck, Network, Wifi, Tv, Printer, Package, MapPin, UserRound,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { cn, formatCurrency, TH_TIME_ZONE, employeeDisplayName } from "@/lib/utils";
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
    // มือถือ (<sm) ใช้การ์ดย่อเต็มแถว (MobileTile) แทนการ์ดเต็ม — ผู้ใช้เลือกแบบ B จาก mockup 2569-09-26
    // เดิมการ์ดเต็มยาว ~420px/ใบบนมือถือ รายการ 20 เครื่อง ~8,300px · sm ขึ้นไปเป็นการ์ดเต็มเหมือนเดิม
    <div className={portrait
      ? "grid grid-cols-1 gap-2.5 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 xl:grid-cols-6"
      : "grid grid-cols-1 gap-2.5 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3 xl:grid-cols-4"}>
      {data.map((r) => (
        <div key={r.id} className="contents">
          <MobileTile asset={r} variant={variant} fields={fields} nowMs={nowMs} />
          <div className="hidden sm:block">
            <AssetCard asset={r} variant={variant} portrait={portrait} fields={fields} extraCols={extraCols} nowMs={nowMs} />
          </div>
        </div>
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
      {/* การ์ดเต็มนี้แสดงเฉพาะ ≥sm แล้ว (มือถือใช้ MobileTile) */}
      <div className={`relative w-full border-b border-border bg-gradient-to-br from-muted via-muted/70 to-background ${portrait ? "aspect-[3/4]" : "aspect-video"}`}>
        {r.photoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={r.photoUrl} alt={r.deviceName ?? r.assetId} className="h-full w-full object-cover transition-transform group-hover:scale-[1.03]" />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-muted-foreground/45">
            <Icon className={portrait ? "h-10 w-10" : "h-9 w-9"} />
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

const DAY_MS = 86_400_000;
/** ประกันเหลือน้อยกว่านี้ (วัน) ถึงขึ้นป้ายเตือนบนไทล์ — ตรงกับเกณฑ์แจ้งเตือนขั้นแรกสุดที่ใช้บ่อย */
const WARRANTY_WARN_DAYS = 30;

/**
 * การ์ดย่อเต็มแถวสำหรับจอมือถือ (<sm, แบบ B ใน mockup) —
 * แถวบน: ชื่อ+รหัส | สถานะ · แถว 2: รุ่น · แผนก · แถว 3: ผู้ใช้ · แถวล่าง: ป้ายเตือนเฉพาะที่มีปัญหา
 * ป้ายเตือนโผล่เฉพาะเครื่องที่ต้องสนใจ (กำลังซ่อม / ไม่มี EDR / ประกันหมด-ใกล้หมด) เครื่องปกติสะอาดตา
 */
function MobileTile({ asset: r, variant, fields, nowMs }: { asset: AssetRow; variant: Variant; fields?: Set<string>; nowMs: number }) {
  const show = (key: string) => !fields || fields.has(key);
  const model = [r.brand, r.series].filter(Boolean).join(" ");
  const title = r.deviceName ?? r.itemType ?? (model || "-");
  // เบอร์/IP เป็นตัวระบุหลักของบางหมวด (มือถือ/โต๊ะ/เครือข่าย) — ขึ้นแทนบรรทัดรุ่นไม่ได้ จึงเป็นบรรทัดเพิ่ม
  const highlight =
    (variant === "mobile" || variant === "tablet") ? r.phoneNumber :
    variant === "phone" ? r.deskPhoneNumber :
    (variant === "accesscontrol" || variant === "network" || variant === "ap") ? r.ipAddress :
    null;
  const owner = r.assignedEmployee ? employeeDisplayName(r.assignedEmployee.fullName, r.assignedEmployee.nickname) : null;
  const sub = [show("brand") && model !== title ? model : null, show("department") ? r.department?.name : null].filter(Boolean).join(" · ");

  const warrantyDays = r.warrantyEnd ? Math.ceil((new Date(r.warrantyEnd).getTime() - nowMs) / DAY_MS) : null;
  const isRetired = r.status === "retired" || r.status === "lost" || r.status === "transferred";
  const warn: { label: string; tone: "bad" | "warn" }[] = [];
  if (variant === "computer" && r.edrInstalled === false && !isRetired) warn.push({ label: "ไม่มี EDR", tone: "bad" });
  if (warrantyDays !== null && !isRetired && warrantyDays <= WARRANTY_WARN_DAYS) {
    warn.push(warrantyDays < 0
      ? { label: "ประกันหมดแล้ว", tone: "warn" }
      : { label: `ประกันเหลือ ${warrantyDays} วัน`, tone: "warn" });
  }

  return (
    <Link
      href={`/assets/item/${r.assetId}`}
      className="flex min-w-0 flex-col gap-1.5 rounded-xl border border-border bg-card p-3 shadow-sm transition-colors hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 sm:hidden"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="flex min-w-0 items-baseline gap-1.5">
            <span className="truncate text-sm font-semibold text-foreground">{title}</span>
            <span className="shrink-0 font-mono text-xs font-medium text-primary">{r.assetId}</span>
          </p>
          {/* รุ่น · แผนก — ไม่ซ้ำรุ่นถ้าชื่อเครื่องเป็นชื่อรุ่นอยู่แล้ว */}
          {sub && <p className="truncate text-xs text-muted-foreground">{sub}</p>}
        </div>
        {show("status") && <span className="shrink-0"><StatusBadge status={r.status} /></span>}
      </div>
      {highlight && <p className="truncate font-mono text-xs text-foreground/80">{highlight}</p>}
      {show("assignedEmployee") && (
        <p className={cn("flex min-w-0 items-center gap-1.5 text-xs", owner ? "text-foreground" : "text-muted-foreground")}>
          <UserRound className="h-3.5 w-3.5 shrink-0" aria-hidden />
          <span className="truncate">{owner ?? "ยังไม่มีผู้ใช้"}</span>
        </p>
      )}
      {(r.openRepair || warn.length > 0) && (
        <div className="flex flex-wrap gap-1">
          {r.openRepair && (
            <OpenRepairChip ticketNo={r.openRepair.ticketNo} expectedReturn={r.openRepair.expectedReturn} nowMs={nowMs} asLink={false} />
          )}
          {warn.map((w) => (
            <span key={w.label} className={w.tone === "bad"
              ? "rounded-full border border-destructive/35 bg-destructive/10 px-1.5 py-px text-2xs font-semibold text-destructive"
              : "rounded-full border border-warm/35 bg-warm/10 px-1.5 py-px text-2xs font-semibold text-warm"}>
              {w.label}
            </span>
          ))}
        </div>
      )}
    </Link>
  );
}

function fmtDate(d: string | Date): string {
  try { return new Date(d).toLocaleDateString("th-TH", { year: "2-digit", month: "short", day: "numeric", timeZone: TH_TIME_ZONE }); }
  catch { return String(d); }
}
