"use client";

import { useEffect, useRef, useState } from "react";

/**
 * เก็บร่างฟอร์มไว้ใน localStorage — กันพิมพ์ใหม่ทั้งใบเมื่อปิดกล่อง/รีเฟรชพลาด
 *
 * ทำไมต้องมี: ฟอร์มอุปกรณ์แสดงได้ถึง 30–40 ช่อง ส่วน idle-logout เตะเมื่อไม่มีการใช้งาน (ดู
 * IDLE_TIMEOUT_MS ใน session-config.ts) สองอย่างนี้รวมกันแปลว่ากรอกยังไม่เสร็จก็หายทั้งใบได้ง่ายมาก
 *
 * ร่างถูกล้างเมื่อบันทึกสำเร็จ (เรียก `clear()`) และหมดอายุเองใน 24 ชั่วโมง —
 * ร่างค้างข้ามวันมักเป็นของที่ผู้ใช้ลืมไปแล้ว การเอากลับมาเติมให้จะสร้างความสับสนมากกว่าช่วย
 */
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

type Stored<T> = { at: number; data: T };

export function useFormDraft<T extends object>(key: string | null, value: T, restore: (v: T) => void) {
  /** ร่างที่เจอตอนเปิด — ยังไม่เอามาใส่จนกว่าผู้ใช้จะกดกู้คืน (การเติมให้เองทำให้คนงงว่าเลขมาจากไหน) */
  const [found, setFound] = useState<T | null>(null);
  const loaded = useRef<string | null>(null);

  useEffect(() => {
    if (!key || typeof window === "undefined") return;
    if (loaded.current === key) return;
    loaded.current = key;
    try {
      const raw = localStorage.getItem(key);
      if (!raw) { setFound(null); return; }
      const parsed = JSON.parse(raw) as Stored<T>;
      if (!parsed?.at || Date.now() - parsed.at > MAX_AGE_MS) { localStorage.removeItem(key); setFound(null); return; }
      setFound(parsed.data);
    } catch {
      setFound(null);
    }
  }, [key]);

  // เขียนร่างแบบหน่วง — ไม่ต้องเขียนทุกตัวอักษรที่พิมพ์
  useEffect(() => {
    if (!key || typeof window === "undefined") return;
    const t = setTimeout(() => {
      try { localStorage.setItem(key, JSON.stringify({ at: Date.now(), data: value } satisfies Stored<T>)); } catch {}
    }, 600);
    return () => clearTimeout(t);
  }, [key, value]);

  function clear() {
    setFound(null);
    if (key && typeof window !== "undefined") {
      try { localStorage.removeItem(key); } catch {}
    }
  }

  function apply() {
    if (found) restore(found);
    setFound(null);
  }

  return { draft: found, applyDraft: apply, clearDraft: clear };
}
