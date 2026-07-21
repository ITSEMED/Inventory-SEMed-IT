"use client";

import { useState } from "react";
import { FileText, Loader2 } from "lucide-react";
import type { FormSpec } from "@/lib/export/form-document";

/** ปุ่มดาวน์โหลดเอกสารฟอร์มเป็น PDF (react-pdf) — สเปกสร้างจาก server แล้วส่งเข้ามา */
export function FormPdfButton({ spec, filename }: { spec: FormSpec; filename: string }) {
  const [loading, setLoading] = useState(false);
  async function go() {
    setLoading(true);
    try {
      const { downloadFormPdf } = await import("@/lib/export/form-document");
      await downloadFormPdf(spec, filename);
    } catch (e) {
      alert("สร้าง PDF ไม่สำเร็จ: " + (e as Error).message);
    } finally {
      setLoading(false);
    }
  }
  return (
    <button
      onClick={go}
      disabled={loading}
      className="inline-flex items-center gap-1.5 rounded border border-blue-600 bg-white px-4 py-2 text-sm font-medium text-blue-700 hover:bg-blue-50 disabled:opacity-60"
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />}
      {loading ? "กำลังสร้าง…" : "ดาวน์โหลด PDF"}
    </button>
  );
}
