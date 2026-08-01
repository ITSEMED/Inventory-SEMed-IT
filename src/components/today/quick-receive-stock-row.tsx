"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import Link from "next/link";
import { PackagePlus } from "lucide-react";
import { Input } from "@/components/ui/input";
import { receiveStock } from "@/lib/actions/stock";
import { sessionErrorToast } from "@/lib/session-error";
import type { StockAlertItem } from "@/lib/alerts";

/** แถวรับเข้าสต๊อกด่วนจากหน้า /today — กรอกจำนวนที่รับเข้าแล้วกดปุ่มเดียว ไม่ต้องไปหน้าคลัง */
export function QuickReceiveStockRow({ item }: { item: StockAlertItem }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [qty, setQty] = useState("");

  function receive() {
    const quantity = Number(qty);
    if (!Number.isInteger(quantity) || quantity <= 0) { toast.error("กรุณากรอกจำนวนที่รับเข้าเป็นจำนวนเต็มมากกว่า 0"); return; }
    startTransition(async () => {
      try {
        const res = await receiveStock({ stockItemId: item.id, quantity });
        if (res.ok) { toast.success(`รับเข้า ${item.name} แล้ว ${quantity} ${item.unit}`); setQty(""); router.refresh(); }
        else toast.error(res.error ?? "รับเข้าไม่สำเร็จ");
      } catch {
        sessionErrorToast();
      }
    });
  }

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg px-2 py-2">
      <Link href={item.href} className="min-w-0 flex-1 truncate text-xs text-foreground hover:underline">{item.name}</Link>
      <span className="shrink-0 whitespace-nowrap text-right text-xs tabular-nums text-muted-foreground">{item.sub}</span>
      <div className="flex shrink-0 items-center gap-1.5">
        <Input
          type="number" min={1} value={qty} onChange={(e) => setQty(e.target.value)}
          placeholder="จำนวน" className="h-8 w-20 text-xs"
          aria-label={`จำนวนที่รับเข้า ${item.name}`}
        />
        <button
          type="button" onClick={receive} disabled={pending || !qty}
          aria-label={`รับเข้า ${item.name}`}
          className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-primary/30 bg-primary/10 px-2.5 text-xs font-medium text-primary transition-colors hover:bg-primary/15 disabled:opacity-50"
        >
          <PackagePlus className="h-3.5 w-3.5" aria-hidden="true" /> รับเข้า
        </button>
      </div>
    </div>
  );
}
