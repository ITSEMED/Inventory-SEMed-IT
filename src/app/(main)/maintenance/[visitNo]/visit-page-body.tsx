"use client";

import { useRouter } from "next/navigation";
import { VisitDetailBody, type VisitDetailFull } from "@/components/maintenance/visit-detail-body";

/** wrapper client บาง ๆ — ลบใบงานจากหน้าเต็มแล้วต้องพากลับ /maintenance (คนละพฤติกรรมจาก dialog ที่แค่ปิดตัวเอง) */
export function VisitPageBody({ visit, vendorNames = [] }: { visit: VisitDetailFull; vendorNames?: string[] }) {
  const router = useRouter();
  return <VisitDetailBody visit={visit} vendorNames={vendorNames} onDeleted={() => router.push("/maintenance")} />;
}
