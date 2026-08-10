"use client";

import { useState } from "react";
import { toast } from "sonner";
import { FileText, Loader2, Printer } from "lucide-react";
import type { FormSpec } from "@/lib/export/form-document";
import { useInkSaver } from "@/lib/export/use-ink-saver";
import { InkSaverToggle } from "@/components/reports/ink-saver-toggle";

/** ปุ่มพิมพ์ + ดาวน์โหลดเอกสารฟอร์มเป็น PDF (react-pdf) — เอกสารหน้าตาเดียวกันทั้งพิมพ์และดาวน์โหลด */
export function FormPdfButton({ spec, filename }: { spec: FormSpec; filename: string }) {
  const [loading, setLoading] = useState(false);
  const [inkSaver, setInkSaver] = useInkSaver();
  async function run(action: "print" | "download") {
    setLoading(true);
    try {
      const m = await import("@/lib/export/form-document");
      const s = { ...spec, inkSaver };
      if (action === "print") await m.printFormPdf(s);
      else await m.downloadFormPdf(s, filename);
    } catch (e) {
      toast.error("สร้าง PDF ไม่สำเร็จ: " + (e as Error).message);
    } finally {
      setLoading(false);
    }
  }
  return (
    <>
      <InkSaverToggle value={inkSaver} onChange={setInkSaver} />
      <button
        onClick={() => run("print")}
        disabled={loading}
        className="inline-flex items-center gap-1.5 rounded bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60"
      >
        {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Printer className="h-4 w-4" />} พิมพ์
      </button>
      <button
        onClick={() => run("download")}
        disabled={loading}
        className="inline-flex items-center gap-1.5 rounded border border-blue-600 bg-white px-4 py-2 text-sm font-medium text-blue-700 hover:bg-blue-50 disabled:opacity-60"
      >
        <FileText className="h-4 w-4" /> ดาวน์โหลด PDF
      </button>
    </>
  );
}
