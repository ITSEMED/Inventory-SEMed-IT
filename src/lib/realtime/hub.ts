import type { RealtimeChannel } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import { channelName, REFRESH_EVENT, type RefreshTopic } from "./topics";

/**
 * ตัวกลางรับสัญญาณเรียลไทม์ฝั่งเบราว์เซอร์ — ช่องละ 1 subscription ใช้ร่วมกันทุกคนที่ฟังหัวข้อเดียวกัน
 *
 * ทำไมต้องมี: `createBrowserClient` คืน client ตัวเดียวทั้งแท็บ และ `supabase.channel(ชื่อเดิม)` คืน
 * **ช่องเดิม** ที่มีอยู่แล้ว (realtime-js 2.x) — ถ้า 2 จุดฟังหัวข้อเดียวกันเอง (กระดิ่งใน layout +
 * `<RealtimeRefresh>` ของกระดาน) จุดที่สองจะ `subscribe()` ซ้ำแล้วโยน error และพอจุดหนึ่ง unmount
 * แล้ว `removeChannel` ก็ตัดช่องของอีกจุดทิ้งไปด้วย — ทุกจุดจึงต้องฟังผ่านที่นี่ที่เดียว
 *
 * ไม่ได้ตั้ง NEXT_PUBLIC_SUPABASE_* = ไม่เปิดช่อง แจ้งสถานะ "DISABLED" ให้ผู้ฟังถอยไปใช้ polling เอง
 */
export type RefreshListener = {
  onSignal: () => void;
  /** สถานะช่องจาก Supabase: SUBSCRIBED · CHANNEL_ERROR · TIMED_OUT · CLOSED · หรือ DISABLED (ไม่ได้ตั้งค่า) */
  onStatus?: (status: string) => void;
};

type Entry = { channel: RealtimeChannel; listeners: Set<RefreshListener>; status: string | null };
const entries = new Map<RefreshTopic, Entry>();

export function subscribeRefresh(topic: RefreshTopic, listener: RefreshListener): () => void {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    listener.onStatus?.("DISABLED");
    return () => {};
  }
  let entry = entries.get(topic);
  if (!entry) {
    const listeners = new Set<RefreshListener>();
    const created: Entry = { channel: null as unknown as RealtimeChannel, listeners, status: null };
    created.channel = createClient()
      .channel(channelName(topic))
      .on("broadcast", { event: REFRESH_EVENT }, () => { for (const l of [...listeners]) l.onSignal(); })
      .subscribe((status) => {
        created.status = status;
        for (const l of [...listeners]) l.onStatus?.(status);
      });
    entries.set(topic, created);
    entry = created;
  }
  const e = entry;
  e.listeners.add(listener);
  // คนที่มาฟังทีหลังได้สถานะปัจจุบันทันที (ช่องเปิดอยู่แล้ว ไม่มี callback ของ subscribe เรียกซ้ำให้)
  if (e.status) listener.onStatus?.(e.status);
  return () => {
    e.listeners.delete(listener);
    if (e.listeners.size === 0 && entries.get(topic) === e) {
      entries.delete(topic);
      void createClient().removeChannel(e.channel);
    }
  };
}
