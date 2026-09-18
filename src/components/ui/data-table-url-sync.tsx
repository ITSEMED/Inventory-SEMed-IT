"use client";

import { useEffect, useRef } from "react";
import { useUrlState } from "@/lib/use-url-state";
import {
  serializeTableState, parseTableState, tableStateSignature, type TableUrlState,
} from "@/lib/utils/table-url-state";

/**
 * ซิงก์สถานะตารางกับ URL — แยกเป็นคอมโพเนนต์ของตัวเองด้วยเหตุผลเดียว:
 *
 * `useSearchParams()` ทำให้ route ที่ใช้มันหลุดจาก static rendering และ `next build` ล้ม
 * ถ้าไม่มี `<Suspense>` ครอบ — <DataTable> จึงครอบตัวนี้ด้วย Suspense เอง
 * หน้าที่เรียก DataTable จะได้ไม่ต้องรู้เรื่องนี้และไม่ต้องแก้ทีละหน้า
 *
 * ตารางที่ไม่เปิด `urlState` จะไม่ render คอมโพเนนต์นี้เลย → พฤติกรรมเดิมเป๊ะ
 */
export function DataTableUrlSync({
  ns, state, onRestore, defaultStatusFilter,
}: {
  ns?: string;
  state: TableUrlState;
  onRestore: (s: TableUrlState) => void;
  /** ชิปที่ตารางเลือกไว้เองตอนเปิดหน้า — ต้องส่งมาด้วย ไม่งั้นชั้น URL จะถือว่า "all" คือค่าเริ่มต้น
   *  แล้วดึงตารางกลับไป "all" ทันทีที่ effect รอบสองทำงาน (React StrictMode รัน effect ซ้ำใน dev
   *  ซึ่งเข้าเงื่อนไข "URL ไม่ตรงกับ state" พอดี) — บั๊กจริงที่เจอตอนทำ defaultStatusFilter 2569-09-18 */
  defaultStatusFilter?: string;
}) {
  const { params, set } = useUrlState();
  const restored = useRef(false);
  /** ลายเซ็นที่เพิ่งเขียนลง URL — กันอ่านค่าที่ตัวเองเพิ่งเขียนแล้ววนกลับมา setState ไม่จบ */
  const lastPushed = useRef<string | null>(null);

  const urlSig = (() => {
    const parsed = parseTableState(params, ns, defaultStatusFilter);
    return tableStateSignature(parsed, ns, defaultStatusFilter);
  })();
  const stateSig = tableStateSignature(state, ns, defaultStatusFilter);

  // ครั้งแรก + ทุกครั้งที่ URL เปลี่ยนจากภายนอก (กด Back/แปะลิงก์) → เอาค่าจาก URL มาใส่ตาราง
  useEffect(() => {
    if (!restored.current) {
      restored.current = true;
      if (urlSig) onRestore(parseTableState(params, ns, defaultStatusFilter));
      return;
    }
    if (urlSig !== stateSig && urlSig !== lastPushed.current) {
      onRestore(parseTableState(params, ns, defaultStatusFilter));
    }
    // ตั้งใจผูกกับลายเซ็นของ URL อย่างเดียว — ถ้าใส่ onRestore/state เข้าไปจะวนกันเอง
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlSig]);

  // ตารางเปลี่ยน → เขียนลง URL
  // ใช้ replace ไม่ใช่ push: พิมพ์ค้นหา 20 ตัวอักษรแล้วได้ประวัติ 20 อันทำให้ปุ่ม Back พัง
  // (บั๊กนี้เคยเกิดและถูกแก้ไปแล้วครั้งหนึ่งในหน้าคำร้อง — อย่าคิดใหม่)
  useEffect(() => {
    if (!restored.current) return;
    if (stateSig === urlSig) return;
    lastPushed.current = stateSig;
    set(serializeTableState(state, ns, defaultStatusFilter), "replace");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stateSig]);

  return null;
}
