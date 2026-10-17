"use client";

import { useState, useEffect, useTransition } from "react";
import { toast } from "sonner";
import { Plus, Loader2, Link2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { linkAssetToParent, searchLinkableDevices } from "@/lib/actions/links";
import { NX_DLG } from "@/styles/nx-fonts";

/** ผูกอุปกรณ์ใดๆ เข้ากับอุปกรณ์นี้ในฐานะ "อุปกรณ์หลัก" — เปิดกว้างทุกหมวด ไม่จำกัดแค่คอมพิวเตอร์แล้ว
 * (เช่น บาร์โค้ดสแกนเนอร์ ↔ แท็บเล็ต ที่จับคู่กันเองโดยธรรมชาติ ไม่ผ่านคอม) */
export function LinkDeviceDialog({
  parentAssetId,
  revalidatePath,
}: {
  parentAssetId: number;
  revalidatePath: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<{ id: number; assetId: string; categoryCode: string; categoryName: string; label: string }[]>([]);
  const [loading, setLoading] = useState(false);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    const t = setTimeout(async () => {
      const r = await searchLinkableDevices(query, { excludeAssetId: parentAssetId });
      if (active) { setResults(r); setLoading(false); }
    }, 200);
    return () => { active = false; clearTimeout(t); };
  }, [query, open, parentAssetId]);

  function link(childAssetId: number) {
    startTransition(async () => {
      const res = await linkAssetToParent({ childAssetId, parentAssetId, revalidatePaths: [revalidatePath] });
      if (res.ok) { toast.success("ผูกอุปกรณ์เรียบร้อย"); setOpen(false); setQuery(""); }
      else toast.error(res.error ?? "เกิดข้อผิดพลาด");
    });
  }

  return (
    <>
      <Button variant="outline" size="sm" className="gap-1.5 text-xs" onClick={() => setOpen(true)}>
        <Plus className="h-3.5 w-3.5" /> ผูกอุปกรณ์
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className={NX_DLG}>
          <DialogHeader>
            <DialogTitle>ผูกอุปกรณ์เข้ากับรายการนี้</DialogTitle>
            <DialogDescription>ค้นหาอุปกรณ์ที่ยังไม่ถูกผูก</DialogDescription>
          </DialogHeader>
          <Input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ค้นหา Asset ID, ยี่ห้อ, serial..."
          />
          <div className="max-h-72 overflow-y-auto rounded-xl border border-border">
            {loading && (
              <div className="flex items-center gap-2 px-3 py-3 text-xs text-muted-foreground">
                <Loader2 className="h-3.5 w-3.5 animate-spin" /> กำลังค้นหา...
              </div>
            )}
            {!loading && results.length === 0 && (
              <div className="px-3 py-3 text-xs text-muted-foreground">ไม่พบอุปกรณ์ที่ผูกได้</div>
            )}
            {!loading && results.map((d) => (
              <button
                key={d.id}
                disabled={pending}
                onClick={() => link(d.id)}
                className="flex w-full items-center justify-between border-b border-border px-3 py-2 text-left last:border-0 hover:bg-foreground/[0.04] disabled:opacity-50"
              >
                <div>
                  <p className="font-mono text-xs text-primary">{d.assetId}</p>
                  <p className="text-xs text-muted-foreground">
                    {d.categoryName} · {d.label}
                  </p>
                </div>
                <Link2 className="h-3.5 w-3.5 text-muted-foreground" />
              </button>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
