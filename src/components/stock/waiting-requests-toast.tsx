"use client";

import { toast } from "sonner";
import type { WaitingRequest } from "@/lib/actions/stock";

/**
 * หลังรับของเข้าคลัง — ถ้ามีคำขอเบิกรอของชิ้นนี้อยู่ ("รอของเข้า") เตือนทันทีพร้อมปุ่มไปจ่ายต่อ
 * ไม่จ่ายให้อัตโนมัติ: IT ต้องเป็นคนตัดสิน (ของอาจจองไว้ให้งานอื่น/คนละล็อต)
 * ใบเดียว → เปิดใบนั้นพร้อมกล่องจ่ายของรายการนั้น (?issue=) · หลายใบ → ไปหน้ารวมคำขอเบิก
 * แจ้งซ้ำในกระดิ่งผ่านหมวด procurementStockArrived อยู่แล้ว ปิด toast นี้ไปก็ไม่หายจากระบบ
 */
export function notifyWaitingRequests(waiting: WaitingRequest[] | undefined, go: (href: string) => void) {
  if (!waiting || waiting.length === 0) return;
  const requests = new Set(waiting.map((w) => w.requestNo));
  const first = waiting[0];
  const href = requests.size === 1
    ? `/procurement/${first.requestNo}?issue=${first.itemId}`
    : "/procurement";
  toast.info(
    requests.size === 1
      ? `${first.reporterName} รอของชิ้นนี้อยู่ ${waiting.reduce((n, w) => n + w.qty, 0)} ชิ้น (${first.requestNo})`
      : `มี ${requests.size} คำขอรอของชิ้นนี้อยู่`,
    {
      description: "รับเข้าคลังแล้ว — จ่ายต่อให้ผู้ขอได้เลย",
      duration: 15_000,
      action: { label: requests.size === 1 ? "ไปจ่าย" : "ดูคำขอ", onClick: () => go(href) },
    },
  );
}
