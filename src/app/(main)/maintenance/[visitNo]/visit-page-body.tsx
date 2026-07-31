"use client";

import { useRouter } from "next/navigation";
import { VisitDetailBody, type VisitDetailFull } from "@/components/maintenance/visit-detail-body";

/** wrapper client บาง ๆ — ลบใบงานจากหน้าเต็มแล้วต้องพากลับ /maintenance (คนละพฤติกรรมจาก dialog ที่แค่ปิดตัวเอง) */
export function VisitPageBody({ visit }: { visit: VisitDetailFull }) {
  const router = useRouter();
  return <VisitDetailBody visit={visit} onDeleted={() => router.push("/maintenance")} />;
}
