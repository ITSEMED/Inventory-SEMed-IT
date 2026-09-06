"use client";

import { useRouter } from "next/navigation";
import { Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { assetCategoryHref } from "@/lib/asset-category-routes";
import { writePrefill, carryOverFields } from "@/lib/assets/asset-prefill";
import { BLANK_ASSET_FORM, type AssetFormState } from "@/lib/assets/asset-form-types";

/**
 * "คัดลอก" — เผื่อกรณีเพิ่มอุปกรณ์ซ้ำๆ กันหลายชิ้น (เช่น barcode scanner 4 ตัวรุ่นเดียวกัน)
 * เก็บค่าที่กรอกไว้ของเครื่องนี้ (ล้างช่องเอกลักษณ์อย่าง SN/รหัส ด้วย carryOverFields เดียวกับ
 * "บันทึกแล้วเพิ่มอีก") แล้วพาไปหน้าหมวดของมันเอง — AddAssetDialog ที่นั่นจะเปิดฟอร์มพร้อมกรอกให้เอง
 */
export function CopyAssetButton({ categoryCode, data }: { categoryCode: string; data: Partial<AssetFormState> }) {
  const router = useRouter();
  const href = assetCategoryHref(categoryCode);
  if (!href) return null; // หมวดที่ไม่มีหน้ารวมของตัวเอง (เช่น Software) — คัดลอกไปเปิดฟอร์มที่ไหนไม่ได้

  return (
    <Button
      variant="outline" size="sm" className="gap-1.5 text-xs"
      onClick={() => {
        writePrefill(categoryCode, carryOverFields({ ...BLANK_ASSET_FORM, ...data }));
        router.push(href);
      }}
    >
      <Copy className="h-3.5 w-3.5" /> คัดลอก
    </Button>
  );
}
