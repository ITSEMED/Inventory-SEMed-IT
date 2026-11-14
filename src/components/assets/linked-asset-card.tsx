import Link from "@/components/ui/link";
import type { ReactNode } from "react";
import { MapPin, User2, ShieldCheck, Shield, ShieldOff } from "lucide-react";
import { cn, formatDate, employeeDisplayName } from "@/lib/utils";
import { StatusBadge } from "./asset-table-shared";
import { CHIP_TONE, STATUS_BAR, CODE_TO_ROW_VARIANT, ROW_CONFIG, isExpired } from "./asset-row-config";
import type { LinkedAssetSummary } from "@/lib/assets/linked-asset-summary";

/**
 * การ์ดสรุปอุปกรณ์ที่ผูกกัน (ใช้ทั้งฝั่ง "ผูกกับอุปกรณ์หลัก" และ "อุปกรณ์ที่ผูกกับรายการนี้")
 *
 * ตั้งใจให้เป็น server component — **ห้ามใส่ `"use client"`** เพราะรับ `nowMs` จากหน้าเพจมาคิด
 * "ประกันหมดอายุ / แบตครบกำหนด" ถ้ามันไป hydrate ฝั่ง client ด้วย ค่าเวลาจะต่างกันสองรอบ
 * แล้วเจอ React #418 (กฎเดียวกับที่เขียนไว้ใน asset-row-config.ts)
 *
 * ชิปเฉพาะหมวดไม่ได้เขียนใหม่ — ดึงจาก ROW_CONFIG ชุดเดียวกับมุมมองแถว/ตาราง
 * (แท็บเล็ต→เบอร์/IMEI, UPS→แบตครบกำหนด, network→IP, คอม→OS/EDR ฯลฯ)
 * เพิ่มชิปในตารางเมื่อไหร่ การ์ดนี้ได้ตามเอง ไม่ต้องแก้สองที่
 */
export function LinkedAssetCard({ asset, nowMs, action }: {
  asset: LinkedAssetSummary;
  /** เวลาจาก server — ดูคอมเมนต์ด้านบนว่าทำไมห้ามเรียก Date.now() ในนี้ */
  nowMs: number;
  /** ปุ่มมุมขวาล่าง เช่น "ปลดผูก" (ฝั่งอุปกรณ์หลักไม่ต้องส่ง) */
  action?: ReactNode;
}) {
  const config = ROW_CONFIG[CODE_TO_ROW_VARIANT[asset.categoryCode] ?? "generic"];
  const badge = config?.typeBadge?.(asset) ?? null;
  const chips = config?.chips(asset, nowMs) ?? [];
  const title = [asset.brand, asset.series].filter(Boolean).join(" ") || asset.deviceName;
  const warExpired = isExpired(asset.warrantyEnd, nowMs);
  const owner = asset.assignedEmployee ? employeeDisplayName(asset.assignedEmployee.fullName, asset.assignedEmployee.nickname) : null;
  const dept = asset.department?.name ?? null;

  return (
    <div className="flex items-stretch gap-3 px-3 py-3">
      <span
        className={cn("w-[3px] shrink-0 rounded-full shadow-[0_0_8px_currentColor]", STATUS_BAR[asset.status] ?? STATUS_BAR.spare)}
        aria-hidden="true"
      />
      <div className="min-w-0 flex-1 space-y-1.5">
        {/* บรรทัด 1 — รหัส + หมวด + ชนิดย่อย + สถานะ */}
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <Link href={`/assets/item/${asset.assetId}`} className="font-mono text-xs font-medium text-primary hover:underline">
            {asset.assetId}
          </Link>
          <span className="text-xs text-muted-foreground">{asset.categoryName}</span>
          {badge && (
            <span className="rounded-md border border-border bg-muted px-1.5 text-2xs text-muted-foreground">{badge}</span>
          )}
          <span className="ml-auto"><StatusBadge status={asset.status} /></span>
        </div>

        {/* บรรทัด 2 — ยี่ห้อ / รุ่น */}
        {title && <p className="truncate text-xs font-semibold text-foreground">{title}</p>}

        {/* บรรทัด 3 — ชิปเฉพาะหมวด + serial */}
        {(chips.length > 0 || asset.serialNo) && (
          <div className="flex flex-wrap items-center gap-1">
            {chips.map((c, i) => (
              <span key={i} className={cn("inline-flex items-center gap-0.5 rounded-md border px-1.5 text-2xs", CHIP_TONE[c.tone])}>
                {c.label === "EDR" && <Shield className="h-2.5 w-2.5" aria-hidden="true" />}
                {c.label === "ไม่มี EDR" && <ShieldOff className="h-2.5 w-2.5" aria-hidden="true" />}
                {c.label}
              </span>
            ))}
            {asset.serialNo && (
              <span className={cn("inline-flex items-center rounded-md border px-1.5 text-2xs", CHIP_TONE.neutral)}>
                S/N {asset.serialNo}
              </span>
            )}
          </div>
        )}

        {/* บรรทัด 4 — ใครถือ อยู่ไหน (ตัดทิ้งถ้าไม่มี ไม่โชว์ "-" เปล่า) */}
        {(owner || dept || asset.placeText) && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-2xs text-muted-foreground">
            {(owner || dept) && (
              <span className="inline-flex min-w-0 items-center gap-1">
                <User2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span className="truncate">{[owner, dept].filter(Boolean).join(" · ")}</span>
              </span>
            )}
            {asset.placeText && (
              <span className="inline-flex min-w-0 items-center gap-1">
                <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span className="truncate">{asset.placeText}</span>
              </span>
            )}
          </div>
        )}

        {/* บรรทัด 5 — ประกัน + ปุ่มจัดการ */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className={cn(
            "inline-flex items-center gap-1 text-2xs tabular-nums",
            warExpired ? "font-semibold text-destructive" : asset.warrantyEnd ? "text-muted-foreground" : "text-muted-foreground",
          )}>
            <ShieldCheck className="h-3 w-3 shrink-0" aria-hidden="true" />
            {asset.warrantyEnd
              ? `ประกัน${warExpired ? "หมดอายุ" : "ถึง"} ${formatDate(asset.warrantyEnd)}`
              : "ไม่มีข้อมูลประกัน"}
          </span>
          {action}
        </div>
      </div>
    </div>
  );
}
