"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import Link from "next/link";
import { PackagePlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { receiveStock } from "@/lib/actions/stock";
import { sessionErrorToast } from "@/lib/session-error";
import { notifyWaitingRequests } from "@/components/stock/waiting-requests-toast";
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
        if (res.ok) {
          toast.success(`รับเข้า ${item.name} แล้ว ${quantity} ${item.unit}`);
          notifyWaitingRequests(res.waitingRequests, (href) => router.push(href));
          setQty(""); router.refresh();
        }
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
        {/* ไม่ทับความสูง/ขนาดตัวอักษรของ <Input> — ค่าดีฟอลต์ h-11 sm:h-9 + text-base sm:text-sm ตั้งใจไว้
            เพื่อเป้ากด 44px และกัน iOS/Android ซูมตอนโฟกัส (ดูคอมเมนต์ใน input.tsx) เดิม h-8 text-xs ล้มทั้งสองข้อ */}
        <Input
          type="number" min={1} value={qty} onChange={(e) => setQty(e.target.value)}
          placeholder="จำนวน" className="w-20"
          aria-label={`จำนวนที่รับเข้า ${item.name}`}
        />
        {/* loading = spinner + aria-busy + กันกดซ้ำระหว่างรอ receiveStock (เดิม disabled เฉยๆ ไม่มีสัญญาณ) */}
        <Button
          type="button" variant="outline" size="sm" onClick={receive}
          disabled={!qty} loading={pending}
          aria-label={`รับเข้า ${item.name}`}
          className="shrink-0 border-primary/30 bg-primary/10 text-primary hover:bg-primary/15"
        >
          {!pending && <PackagePlus className="h-3.5 w-3.5" aria-hidden="true" />} รับเข้า
        </Button>
      </div>
    </div>
  );
}
