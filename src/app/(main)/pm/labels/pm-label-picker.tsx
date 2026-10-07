"use client";

import { todayISOInThailand } from "@/lib/utils";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Printer, Download, Loader2, QrCode, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DataTable, type Column, type StatusFilter } from "@/components/ui/data-table";
import { getOrCreatePmPublicTokens } from "@/lib/actions/pm-labels";
import { withTimeout } from "@/lib/export/csv";

export interface PmLabelAssetRow {
  id: number;
  assetId: string;
  deviceName: string;
  categoryName: string;
  departmentName: string | null;
  token: string | null;
}

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "";

/** งานที่กำลังทำอยู่ — rowId มีค่าเมื่อกดปุ่มท้ายแถว (ใช้เลือกว่าจะหมุน spinner ที่ปุ่มไหน) */
type Busy = { kind: "download" | "print" | "preview"; rowId?: number };

// ปุ่มไอคอนล้วนท้ายแถว — มือถือขยายเป็น 44px ตาม DESIGN.md §6 (เดิม 34px รวมขอบ)
// sm: ขึ้นไปคง 32px เท่าเดิม เดสก์ท็อปหน้าตาไม่เปลี่ยน
const ICON_BTN =
  "inline-flex h-11 w-11 touch-manipulation items-center justify-center sm:h-8 sm:w-8 rounded-lg border border-border text-muted-foreground transition-colors hover:border-primary/40 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:opacity-50";

export function PmLabelPicker({ rows }: { rows: PmLabelAssetRow[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<Busy | null>(null);

  // ชิปกรองหมวด — นับจาก rows จริง หมวดไหนไม่มีของก็ไม่ต้องโชว์ชิป
  const categoryFilters = useMemo<StatusFilter[]>(() => {
    const counts = new Map<string, number>();
    for (const r of rows) counts.set(r.categoryName, (counts.get(r.categoryName) ?? 0) + 1);
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([label, count]) => ({ key: label, label, count }));
  }, [rows]);

  async function buildLabelItems(targets: PmLabelAssetRow[]) {
    if (!SITE_URL) throw new Error("ยังไม่ได้ตั้งค่า NEXT_PUBLIC_SITE_URL — QR จะไม่มี domain ให้สแกน");
    // backstop กันปุ่มหมุนค้างถาวรถ้า server action ไม่ตอบ (ไม่ใช่ตัวแก้ปัญหาหลัก — สาเหตุจริงคือ CSP
    // บล็อก worker/wasm ของ react-pdf ดู next.config.ts) ตั้ง 60 วิ ไม่ใช่ 20 เพราะการพิมพ์ครั้งแรก
    // แบบเลือกทั้งหมด (~370 เครื่อง) ต้อง mint token ทีละเครื่อง กินเวลาหลายสิบวินาทีได้ตามปกติ
    const tokenMap = await withTimeout(getOrCreatePmPublicTokens(targets.map((r) => r.id)), 60000, "ดึงรหัสสติ๊กเกอร์");
    const QRCode = (await import("qrcode")).default;
    const items = [];
    for (const row of targets) {
      const token = tokenMap.get(row.id);
      if (!token) continue; // สร้าง token ไม่สำเร็จ — ข้ามเครื่องนี้ ไม่ทำให้ทั้งชุดพัง
      const url = `${SITE_URL.replace(/\/+$/, "")}/pm/${token}`;
      const qrDataUrl = await QRCode.toDataURL(url, { width: 480, margin: 2, errorCorrectionLevel: "M" });
      items.push({ assetId: row.assetId, deviceName: row.deviceName, qrDataUrl });
    }
    return items;
  }

  async function handleDownload(targets: PmLabelAssetRow[]) {
    setBusy({ kind: "download" });
    try {
      const items = await buildLabelItems(targets);
      if (items.length === 0) { toast.error("ไม่มีเครื่องที่สร้างสติ๊กเกอร์ได้"); return; }
      const { downloadPmLabelPdf } = await import("@/lib/export/pm-label-pdf");
      await downloadPmLabelPdf(items, {}, `pm-labels-${todayISOInThailand()}`);
      toast.success(`สร้างสติ๊กเกอร์ ${items.length} ใบแล้ว`);
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "สร้างสติ๊กเกอร์ไม่สำเร็จ");
    } finally {
      setBusy(null);
    }
  }

  async function handlePrint(targets: PmLabelAssetRow[], rowId?: number) {
    setBusy({ kind: "print", rowId });
    try {
      const items = await buildLabelItems(targets);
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

  /** เครื่องที่ยังไม่เคยพิมพ์ยังไม่มี token — ต้องเปิดแท็บก่อน await ไม่งั้นโดน popup blocker */
  async function handlePreview(row: PmLabelAssetRow) {
    const tab = window.open("", "_blank", "noopener");
    setBusy({ kind: "preview", rowId: row.id });
    try {
      const tokenMap = await withTimeout(getOrCreatePmPublicTokens([row.id]), 60000, "ดึงรหัสสติ๊กเกอร์");
      const token = tokenMap.get(row.id);
      if (!token) throw new Error("สร้างรหัสสติ๊กเกอร์ไม่สำเร็จ");
      if (tab) tab.location.href = `/pm/${token}`;
      router.refresh();
    } catch (e) {
      tab?.close();
      toast.error(e instanceof Error ? e.message : "เปิดหน้าตัวอย่างไม่สำเร็จ");
    } finally {
      setBusy(null);
    }
  }

  const columns: Column<PmLabelAssetRow>[] = [
    {
      key: "assetId", label: "Asset ID", sortable: true, fixed: true,
      sortValue: (r) => r.assetId, filterText: (r) => r.assetId,
      render: (r) => <span className="font-mono text-xs" translate="no">{r.assetId}</span>,
    },
    {
      key: "deviceName", label: "ชื่ออุปกรณ์", sortable: true,
      sortValue: (r) => r.deviceName, filterText: (r) => r.deviceName,
      render: (r) => <span className="block max-w-[220px] truncate">{r.deviceName}</span>,
    },
    {
      key: "categoryName", label: "หมวด", sortable: true,
      sortValue: (r) => r.categoryName, filterText: (r) => r.categoryName,
      render: (r) => <span className="text-xs text-muted-foreground">{r.categoryName}</span>,
    },
    {
      key: "departmentName", label: "แผนก", sortable: true,
      sortValue: (r) => r.departmentName ?? "", filterText: (r) => r.departmentName ?? "",
      render: (r) => <span className="block max-w-[180px] truncate text-xs text-muted-foreground">{r.departmentName ?? "-"}</span>,
    },
    {
      key: "token", label: "สติ๊กเกอร์", sortable: true,
      sortValue: (r) => (r.token ? 1 : 0),
      filterText: (r) => (r.token ? "เคยพิมพ์แล้ว" : "ยังไม่เคยพิมพ์"),
      render: (r) => r.token ? (
        <span className="inline-flex items-center gap-1 whitespace-nowrap text-xs text-primary">
          <QrCode className="h-3 w-3" /> เคยพิมพ์แล้ว
        </span>
      ) : (
        <span className="whitespace-nowrap text-xs text-muted-foreground">ยังไม่เคยพิมพ์</span>
      ),
    },
    {
      key: "actions", label: "พิมพ์", fixed: true, thClassName: "text-right", className: "text-right",
      render: (r) => (
        <div className="flex items-center justify-end gap-1">
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => handlePrint([r], r.id)}
            aria-label={`พิมพ์สติ๊กเกอร์ ${r.assetId}`}
            title="พิมพ์สติ๊กเกอร์ดวงนี้"
            className={ICON_BTN}
          >
            {busy?.kind === "print" && busy.rowId === r.id
              ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
              : <Printer className="h-3.5 w-3.5" />}
          </button>
          {r.token ? (
            <a
              href={`/pm/${r.token}`}
              target="_blank"
              rel="noopener"
              aria-label={`ดูตัวอย่างหน้าสแกนของ ${r.assetId}`}
              title="เปิดหน้าที่ QR พาไป"
              className={ICON_BTN}
            >
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          ) : (
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => handlePreview(r)}
              aria-label={`ดูตัวอย่างหน้าสแกนของ ${r.assetId}`}
              title="เปิดหน้าที่ QR พาไป"
              className={ICON_BTN}
            >
              {busy?.kind === "preview" && busy.rowId === r.id
                ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                : <ExternalLink className="h-3.5 w-3.5" />}
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <DataTable
        data={rows}
        columns={columns}
        getRowKey={(r) => r.id}
        tableId="pm-labels"
        exportName="pm-labels"
        perPage={25}
        searchPlaceholder="ค้นหา Asset ID, ชื่ออุปกรณ์, หมวด, แผนก…"
        searchText={(r) => `${r.assetId} ${r.deviceName} ${r.categoryName} ${r.departmentName ?? ""}`}
        statusOf={(r) => r.categoryName}
        statusFilters={categoryFilters}
        emptyText="ไม่พบอุปกรณ์ที่ตรงกับเงื่อนไข"
        selectable
        bulkActions={(selectedRows) => (
          <>
            <Button variant="outline" size="sm" disabled={busy !== null} onClick={() => handleDownload(selectedRows)}>
              {busy?.kind === "download" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />} ดาวน์โหลด PDF
            </Button>
            <Button variant="primary" size="sm" disabled={busy !== null} onClick={() => handlePrint(selectedRows)}>
              {busy?.kind === "print" && busy.rowId === undefined ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Printer className="h-3.5 w-3.5" />} พิมพ์
            </Button>
          </>
      )}
    />
  );
}
