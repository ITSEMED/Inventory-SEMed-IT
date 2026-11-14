"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import Link from "@/components/ui/link";
import { receiveStock } from "@/lib/actions/stock";
import { sessionErrorToast } from "@/lib/session-error";
import { notifyWaitingRequests } from "@/components/stock/waiting-requests-toast";
import type { StockAlertItem } from "@/lib/alerts";

/** หน่วงให้ภาพแถวจางหายเล่นจบก่อนโหลดข้อมูลใหม่ (ดู .nxt-rows li.leaving ใน nx-today.css) */
const LEAVE_MS = 1200;

/** แถวรับเข้าสต๊อกด่วนจากหน้า /today — กรอกจำนวนที่รับเข้าแล้วกดปุ่มเดียว ไม่ต้องไปหน้าคลัง (ธีม nx — ต้องอยู่ใน <ul class="nxt-rows">) */
export function QuickReceiveStockRow({ item }: { item: StockAlertItem }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [qty, setQty] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<number | null>(null);

  function receive() {
    const quantity = Number(qty);
    // ปุ่มเปิดไว้เสมอ (DESIGN.md §7) — บอกเหตุใต้แถวแทนการปิดปุ่ม
    if (!qty || !Number.isInteger(quantity) || quantity <= 0) { setError("ใส่จำนวนที่รับเข้าเป็นจำนวนเต็มมากกว่า 0"); return; }
    setError(null);
    startTransition(async () => {
      try {
        const res = await receiveStock({ stockItemId: item.id, quantity });
        if (res.ok) {
          setDone(quantity);
          notifyWaitingRequests(res.waitingRequests, (href) => router.push(href));
          setTimeout(() => router.refresh(), LEAVE_MS);
        }
        else toast.error(res.error ?? "รับเข้าไม่สำเร็จ");
      } catch {
        sessionErrorToast();
      }
    });
  }

  return (
    <li className={done !== null ? "leaving" : "has-act"}>
      <span className="nxt-m">
        <Link href={item.href}><span>{item.name}</span><small>{item.sub}</small></Link>
      </span>
      {done !== null ? (
        <span className="nxt-done" role="status">รับเข้า {done} {item.unit} แล้ว</span>
      ) : (
        <span className="nxt-act qty">
          {/* หน่วยแสดงค้างในช่องเสมอ — placeholder อย่างเดียวหายตอนพิมพ์ แล้วไม่รู้ว่ากรอกเป็นชิ้นหรือกล่อง */}
          <label className="nxt-qty">
            <input
              type="number" min={1} inputMode="numeric" placeholder="0" value={qty}
              onChange={(e) => { setQty(e.target.value); setError(null); }}
              onKeyDown={(e) => { if (e.key === "Enter") receive(); }}
              aria-label={`จำนวนที่รับเข้า ${item.name} (${item.unit})`}
            />
            {item.unit}
          </label>
          <button type="button" className="nx-chip" onClick={receive} disabled={pending} aria-busy={pending} aria-label={`รับเข้า ${item.name}`}>
            {pending ? "กำลังบันทึก…" : "รับเข้า"}
          </button>
        </span>
      )}
      {error && <span className="nxt-err" role="alert">{error}</span>}
    </li>
  );
}
