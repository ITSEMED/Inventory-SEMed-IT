"use client";

import Link from "next/link";
import { useState } from "react";
import { Loader2, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription,
} from "@/components/ui/dialog";
import { getKpiPeriodRecords } from "@/lib/actions/kpi-records";
import { formatKpiValue } from "@/lib/kpi/compute";
import { KpiRecordsTable } from "./kpi-records-table";
import type { KpiRecord } from "@/lib/kpi/compute";

export type KpiRecordsLoaded = {
  columns: string[];
  records: KpiRecord[];
  locked: boolean;
  lockedValue: number | null;
  liveValue: number | null;
};

/**
 * ปุ่ม "ดูรายการ (N)" + dialog แสดงทุกใบที่ประกอบเป็นตัวเลขงวดนั้น
 *
 * cache ผลตาม month ไว้ที่ตัวเรียก (KpiEntryTable) ไม่ใช่ในนี้ — เปิด 12 งวดไม่ควรโหลดทั้งปี 12 รอบ
 */
export function KpiRecordsDialog({
  metricKey,
  year,
  month,
  recordCount,
  unit,
  cache,
  setCache,
}: {
  metricKey: string;
  year: number;
  month: number;
  recordCount: number;
  unit: "percent" | "count" | "minutes" | "hours";
  cache: Record<number, KpiRecordsLoaded | undefined>;
  setCache: (month: number, data: KpiRecordsLoaded) => void;
}) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const data = cache[month];

  async function handleOpen(v: boolean) {
    setOpen(v);
    if (!v || data) return;
    setLoading(true);
    setError("");
    const res = await getKpiPeriodRecords({ metricKey, year, month });
    setLoading(false);
    if (res.success && res.data) setCache(month, res.data);
    else setError(res.error ?? "ดึงรายการไม่สำเร็จ");
  }

  return (
    <Dialog open={open} onOpenChange={handleOpen}>
      <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-2xs" onClick={() => handleOpen(true)}>
        ดูรายการ ({recordCount})
      </Button>
      <DialogContent className="max-w-4xl">
        <DialogHeader>
          <DialogTitle>รายการที่ประกอบเป็นตัวเลขงวดนี้</DialogTitle>
          <DialogDescription>ทุกใบที่ถูกนับ ไม่นับ หรือตัดออก พร้อมเหตุผล</DialogDescription>
        </DialogHeader>

        {loading && (
          <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            กำลังโหลด…
          </div>
        )}
        {!loading && error && <p className="py-4 text-center text-xs text-destructive">{error}</p>}

        {!loading && data && (
          // min-w-0: DialogContent เป็น grid (dialog.tsx) — grid item ค่าเริ่มต้น min-width:auto จะยอม
          // ให้ตารางกว้าง (9 คอลัมน์ของ M2) ดันความกว้างของ div นี้เกิน DialogContent จริง ๆ (แม้กรอบ
          // dialog เองความกว้างคงที่แล้วก็ตาม) แล้วโดน overflow-x-hidden ของ DialogContent ตัดทิ้งเงียบๆ
          // แทนที่จะให้ scroll แนวนอน ภายใน div ของ KpiRecordsTable ทำงาน (บั๊กจริงที่ผู้ใช้แจ้ง 2569-09-07)
          <div className="min-w-0 space-y-3">
            {data.locked && (
              <div className="flex items-start gap-2 rounded-lg border border-warm/30 bg-warm/10 p-3 text-xs text-warm">
                <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                <p>
                  งวดนี้ล็อกแล้ว — ตัวเลขที่รับรองคือค่าที่บันทึกไว้ตอนส่งรายงาน (
                  {formatKpiValue(data.lockedValue, unit)}) รายการด้านล่างคำนวณสดจากข้อมูลปัจจุบัน (
                  {formatKpiValue(data.liveValue, unit)}) จึงอาจไม่ตรงกัน
                </p>
              </div>
            )}
            <KpiRecordsTable columns={data.columns} records={data.records} />
            <Link
              href={`/kpi/${metricKey}/records?year=${year}#p${month}`}
              className="block text-xs text-primary underline-offset-4 hover:underline"
            >
              ดูรายการทั้งปี (พิมพ์ได้) →
            </Link>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
