"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/use-confirm";
import { deleteAsset } from "@/lib/actions/assets";

/**
 * ลบอุปกรณ์ที่คีย์ผิด/ซ้ำ — คนละเรื่องกับ "ปลดระวาง" (end-of-life ที่เก็บประวัติไว้)
 * ลบได้เฉพาะเครื่องที่ยังไม่เคยมีประวัติใช้งานจริงเลย (เซิร์ฟเวอร์เช็คซ้ำอีกชั้น — ดู delete-guard.ts)
 * สำเร็จแล้วพากลับไปหน้าหมวด เพราะหน้ารายละเอียดเดิมจะหายไป · กู้คืนได้ที่ /settings/trash
 */
export function DeleteAssetButton({ assetId, assetIdCode, categoryHref }: { assetId: number; assetIdCode: string; categoryHref?: string }) {
  const router = useRouter();
  const { confirm, dialog } = useConfirm();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  async function handleClick() {
    setError(null);
    const ok = await confirm({
      title: `ลบอุปกรณ์ ${assetIdCode}?`,
      description: "ใช้สำหรับรายการที่คีย์ผิด/ซ้ำเท่านั้น กู้คืนได้ภายหลังจากถังขยะ — ถ้าเป็นเครื่องที่เลิกใช้งานจริงให้กด \"ปลดระวาง\" แทน เพื่อรักษาหลักฐานตามระบบ ISO",
      confirmLabel: "ลบอุปกรณ์",
      tone: "destructive",
    });
    if (!ok) return;
    start(async () => {
      const res = await deleteAsset({ assetId, revalidatePaths: categoryHref ? [categoryHref] : [] });
      if (res.ok) {
        toast.success(`ลบอุปกรณ์ ${assetIdCode} แล้ว — กู้คืนได้ที่ถังขยะ`);
        router.push(categoryHref ?? "/dashboard");
      } else {
        setError(res.error ?? "ลบไม่สำเร็จ");
        toast.error(res.error ?? "ลบไม่สำเร็จ");
      }
    });
  }

  return (
    <>
      <Button variant="destructive" size="sm" className="gap-1.5 text-xs" onClick={handleClick} loading={pending}>
        <Trash2 className="h-3.5 w-3.5" /> ลบ
      </Button>
      {error && <p className="text-xs text-destructive">{error}</p>}
      {dialog}
    </>
  );
}
