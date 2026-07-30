"use client";

import { Printer } from "lucide-react";
import { KbEditorDialog, type KbArticleDetail, type KbCategoryOption } from "./kb-editor-dialog";

/** ปุ่ม "แก้ไข" (เปิด KbEditorDialog เดิม) + "พิมพ์" บนหน้ารายละเอียด — แยกเป็น client component เพราะต้องใช้ window.print() */
export function KbDetailActions({ article, categories }: { article: KbArticleDetail; categories: KbCategoryOption[] }) {
  return (
    <div className="flex items-center gap-2">
      <KbEditorDialog publicBaseUrl="" categories={categories} triggerVariant="outline" article={article} />
      <button
        type="button"
        onClick={() => window.print()}
        className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card/50 px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
      >
        <Printer className="h-3.5 w-3.5" /> พิมพ์
      </button>
    </div>
  );
}
