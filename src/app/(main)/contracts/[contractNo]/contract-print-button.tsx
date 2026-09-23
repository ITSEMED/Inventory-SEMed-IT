"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Printer, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ContractSummaryPdfData } from "@/lib/export/contract-summary-pdf";

/** ปุ่มดาวน์โหลดใบสรุปสัญญา — ข้อมูลมาจาก props ที่หน้าเต็มคำนวณไว้แล้ว ไม่ต้องยิง query ซ้ำ */
export function ContractPrintButton({ contractNo, data }: { contractNo: string; data: ContractSummaryPdfData }) {
  const [busy, setBusy] = useState(false);

  async function handlePrint() {
    setBusy(true);
    try {
      const { downloadContractSummaryPdf } = await import("@/lib/export/contract-summary-pdf");
      await downloadContractSummaryPdf(data);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "สร้างใบสรุปสัญญาไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button type="button" variant="outline" size="sm" className="gap-1.5 text-xs" onClick={handlePrint} disabled={busy} aria-label={`พิมพ์ใบสรุปสัญญา ${contractNo}`}>
      {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Printer className="h-3.5 w-3.5" aria-hidden="true" />} พิมพ์ใบสรุป
    </Button>
  );
}
