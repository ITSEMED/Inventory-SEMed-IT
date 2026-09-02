"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { channelName, REFRESH_EVENT, type RefreshTopic } from "@/lib/realtime/topics";

/** หน่วงก่อนรีเฟรช — กันพายุ refresh ตอนมีหลาย event ไล่กันมาติด ๆ (เช่นแปลงคำร้องเป็นใบซ่อมทีเดียว 5 ใบ) */
const DEBOUNCE_MS = 400;

/**
 * ตัวรับสัญญาณเรียลไทม์ — วางในหน้า server component ได้เลย ไม่ต้องแก้ client component เดิม
 *
 * ```tsx
 * <RealtimeRefresh topics={["repair-requests"]} />
 * ```
 *
 * ได้รับสัญญาณแล้วเรียก `router.refresh()` ซึ่งดึงเฉพาะ RSC payload ของ route ปัจจุบันมาใหม่ —
 * **ไม่ใช่การรีโหลดทั้งหน้า** state ฝั่ง client (ตัวกรอง, แท็บ, dialog ที่เปิดอยู่, ตำแหน่ง scroll)
 * คงอยู่ครบ ผู้ใช้จะเห็นแค่แถวใหม่โผล่เพิ่มมาเฉย ๆ
 *
 * ## ทำไมต้องมี component นี้แทนที่จะแก้ client component ของแต่ละหน้า
 * หน้า `/repairs` `/today` `/repairs/requests` โครงสร้างไม่เหมือนกันเลย (คนละ client component คนละชั้น)
 * ทำเป็นชิ้นเดียววางแทรกในหน้า server ได้ทุกหน้าจึงคุมพฤติกรรมไว้ที่เดียว ไม่ต้องไปยุ่งกับ component
 * ที่ session อื่นกำลังแก้อยู่ (`sla-bar.tsx`/`list-logic.ts`/`row-mapper.ts`)
 *
 * ## ข้อจำกัดที่ตั้งใจ
 * - ถ้า WebSocket ต่อไม่ได้ (เน็ตองค์กรบล็อก wss, Realtime ล่ม) **ไม่มี fallback เป็น polling** —
 *   พฤติกรรมจะถอยกลับไปเท่าเดิมก่อนมีฟีเจอร์นี้พอดี (ต้องกด F5 เอง) ไม่พังและไม่มี error เด้งใส่หน้า
 * - ไม่ได้ทำ optimistic insert แถวใหม่ — รอ round-trip จาก server เสมอ เพราะสัญญาณไม่มีข้อมูลแถวติดมา
 *   (ดูเหตุผลเรื่องความปลอดภัยใน `lib/realtime/topics.ts`)
 */
export function RealtimeRefresh({ topics }: { topics: RefreshTopic[] }) {
  const router = useRouter();
  // เก็บไว้ใน ref เพื่อไม่ให้ array literal ที่สร้างใหม่ทุก render ไปรีเซ็ต subscription ทิ้งทุกครั้ง
  const key = topics.join("|");

  useEffect(() => {
    if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) return;

    const supabase = createClient();
    const list = key.split("|").filter(Boolean) as RefreshTopic[];
    let timer: ReturnType<typeof setTimeout> | null = null;

    const kick = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        // แท็บที่ซ่อนอยู่ไม่ต้องรีเฟรชทันที — เดี๋ยว visibilitychange ด้านล่างจัดการตอนกลับมาเอง
        // (กันเปลืองทั้งแบตมือถือและ query ฝั่ง server สำหรับแท็บที่เปิดค้างทิ้งไว้ทั้งวัน)
        if (!document.hidden) router.refresh();
        else pending.current = true;
      }, DEBOUNCE_MS);
    };

    const channels = list.map((t) =>
      supabase
        .channel(channelName(t))
        .on("broadcast", { event: REFRESH_EVENT }, kick)
        .subscribe()
    );

    // กลับมาที่แท็บ → เก็บตกสัญญาณที่พลาดตอนซ่อน และเก็บตกช่วงที่ socket หลุดแล้วต่อใหม่
    // (Realtime ไม่ replay ข้อความย้อนหลังให้ ช่วงที่หลุดจึงเป็นช่องโหว่ที่ต้องปิดด้วยวิธีนี้)
    const onVis = () => {
      if (document.hidden) return;
      if (pending.current) { pending.current = false; router.refresh(); return; }
      router.refresh();
    };
    document.addEventListener("visibilitychange", onVis);

    return () => {
      if (timer) clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVis);
      for (const c of channels) supabase.removeChannel(c);
    };
  }, [key, router]);

  const pending = useRef(false);
  return null;
}
