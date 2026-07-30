"use client";

import { useEffect, useState } from "react";

/** ค่าที่จำไว้ใน localStorage — ใช้ร่วมกันระหว่างหน้าเลือกตัวละครกับบอร์ดคะแนน (เช่น pb-mode: desk/tv) */
export function usePersisted<T extends string>(key: string, fallback: T): [T, (v: T) => void] {
  const [value, setValue] = useState<T>(fallback);
  useEffect(() => {
    const saved = window.localStorage.getItem(key) as T | null;
    if (saved) setValue(saved);
  }, [key]);
  const set = (v: T) => { setValue(v); window.localStorage.setItem(key, v); };
  return [value, set];
}
