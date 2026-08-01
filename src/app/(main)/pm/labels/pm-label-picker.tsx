"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CheckSquare, Square, Printer, Download, Loader2, QrCode } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { getOrCreatePmPublicTokens } from "@/lib/actions/pm-labels";
import { withTimeout } from "@/lib/export/csv";

export interface PmLabelAssetRow {
  id: number;
  assetId: string;
  deviceName: string;
  categoryName: string;
  departmentName: string | null;
  hasToken: boolean;
}

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "";

export function PmLabelPicker({ rows }: { rows: PmLabelAssetRow[] }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState<"download" | "print" | null>(null);

  const filteredRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) =>
        r.assetId.toLowerCase().includes(q) ||
        r.deviceName.toLowerCase().includes(q) ||
        (r.departmentName ?? "").toLowerCase().includes(q)
    );
  }, [rows, query]);

  const selectedRows = rows.filter((r) => selected.has(r.id));

  function toggleRow(id: number) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    if (filteredRows.every((r) => selected.has(r.id))) {
      setSelected((prev) => {
        const next = new Set(prev);
        filteredRows.forEach((r) => next.delete(r.id));
        return next;
      });
    } else {
      setSelected((prev) => new Set([...prev, ...filteredRows.map((r) => r.id)]));
    }
  }

  async function buildLabelItems() {
    if (!SITE_URL) throw new Error("ยังไม่ได้ตั้งค่า NEXT_PUBLIC_SITE_URL — QR จะไม่มี domain ให้สแกน");
    // backstop กันปุ่มหมุนค้างถาวรถ้า server action ไม่ตอบ (ไม่ใช่ตัวแก้ปัญหาหลัก — สาเหตุจริงคือ CSP
    // บล็อก worker/wasm ของ react-pdf ดู next.config.ts) ตั้ง 60 วิ ไม่ใช่ 20 เพราะการพิมพ์ครั้งแรก
    // แบบเลือกทั้งหมด (~370 เครื่อง) ต้อง mint token ทีละเครื่อง กินเวลาหลายสิบวินาทีได้ตามปกติ
    const tokenMap = await withTimeout(getOrCreatePmPublicTokens(selectedRows.map((r) => r.id)), 60000, "ดึงรหัสสติ๊กเกอร์");
    const QRCode = (await import("qrcode")).default;
    const items = [];
    for (const row of selectedRows) {
      const token = tokenMap.get(row.id);
      if (!token) continue; // สร้าง token ไม่สำเร็จ — ข้ามเครื่องนี้ ไม่ทำให้ทั้งชุดพัง
      const url = `${SITE_URL.replace(/\/+$/, "")}/pm/${token}`;
      const qrDataUrl = await QRCode.toDataURL(url, { width: 480, margin: 2, errorCorrectionLevel: "M" });
      items.push({ assetId: row.assetId, qrDataUrl });
    }
    return items;
  }

  async function handleDownload() {
    setBusy("download");
    try {
      const items = await buildLabelItems();
      if (items.length === 0) { toast.error("ไม่มีเครื่องที่สร้างสติ๊กเกอร์ได้"); return; }
      const { downloadPmLabelPdf } = await import("@/lib/export/pm-label-pdf");
      await downloadPmLabelPdf(items, {}, `pm-labels-${new Date().toISOString().slice(0, 10)}`);
      toast.success(`สร้างสติ๊กเกอร์ ${items.length} ใบแล้ว`);
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "สร้างสติ๊กเกอร์ไม่สำเร็จ");
    } finally {
      setBusy(null);
    }
  }

  async function handlePrint() {
    setBusy("print");
    try {
      const items = await buildLabelItems();
      if (items.length === 0) { toast.error("ไม่มีเครื่องที่สร้างสติ๊กเกอร์ได้"); return; }
      const { printPmLabelPdf } = await import("@/lib/export/pm-label-pdf");
      await printPmLabelPdf(items, {});
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "พิมพ์สติ๊กเกอร์ไม่สำเร็จ");
    } finally {
      setBusy(null);
    }
  }

  const allFilteredSelected = filteredRows.length > 0 && filteredRows.every((r) => selected.has(r.id));

  return (
    <div className="flex-1 space-y-4 p-6">
      <div className="flex flex-wrap items-center gap-3">
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="ค้นหา Asset ID, ชื่ออุปกรณ์, แผนก…"
          className="max-w-xs"
        />
        <span className="text-xs text-muted-foreground">เลือกแล้ว {selected.size} เครื่อง</span>
        <div className="ml-auto flex gap-2">
          <Button variant="outline" size="sm" disabled={selected.size === 0 || busy !== null} onClick={handleDownload}>
            {busy === "download" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />} ดาวน์โหลด PDF
          </Button>
          <Button variant="primary" size="sm" disabled={selected.size === 0 || busy !== null} onClick={handlePrint}>
            {busy === "print" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Printer className="h-3.5 w-3.5" />} พิมพ์
          </Button>
        </div>
      </div>

      <Card>
        <CardContent className="p-0">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted-foreground">
                <th className="w-10 p-3">
                  <button type="button" onClick={toggleAll} aria-label="เลือกทั้งหมด">
                    {allFilteredSelected ? <CheckSquare className="h-4 w-4" /> : <Square className="h-4 w-4" />}
                  </button>
                </th>
                <th className="p-3">Asset ID</th>
                <th className="p-3">ชื่ออุปกรณ์</th>
                <th className="p-3">หมวด</th>
                <th className="p-3">แผนก</th>
                <th className="p-3">สติ๊กเกอร์</th>
              </tr>
            </thead>
            <tbody>
              {filteredRows.map((r) => (
                <tr key={r.id} className="border-b border-border last:border-0">
                  <td className="p-3">
                    <button type="button" onClick={() => toggleRow(r.id)} aria-label={`เลือก ${r.assetId}`}>
                      {selected.has(r.id) ? <CheckSquare className="h-4 w-4 text-primary" /> : <Square className="h-4 w-4" />}
                    </button>
                  </td>
                  <td className="p-3 font-mono text-xs">{r.assetId}</td>
                  <td className="p-3">{r.deviceName}</td>
                  <td className="p-3 text-xs text-muted-foreground">{r.categoryName}</td>
                  <td className="p-3 text-xs text-muted-foreground">{r.departmentName ?? "-"}</td>
                  <td className="p-3">
                    {r.hasToken ? (
                      <span className="inline-flex items-center gap-1 text-xs text-emerald-500">
                        <QrCode className="h-3 w-3" /> เคยพิมพ์แล้ว
                      </span>
                    ) : (
                      <span className="text-xs text-muted-foreground">ยังไม่เคยพิมพ์</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}
