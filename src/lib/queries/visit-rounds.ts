import type { VisitRound } from "@/components/maintenance/visit-rounds";

/**
 * select ของรอบเข้างานที่หน้าไหน ๆ ต้องใช้ + ตัวแปลงเป็นรูปฝั่ง client
 *
 * มี 3 หน้าที่โหลดใบงาน (/maintenance, /maintenance/[visitNo], /assets/item/[assetId])
 * ถ้าปล่อยให้แต่ละหน้าเขียน select เอง จะมีหน้าที่ลืมฟิลด์ใหม่แล้วแสดงข้อมูลไม่ครบเงียบ ๆ
 */
export const VISIT_ROUND_SELECT = {
  id: true, roundNo: true, visitDate: true,
  scheduledTime: true, startTime: true, endTime: true,
  technicianName: true, outcome: true, holdReason: true, holdNote: true, note: true,
  signaturePath: true, signedAt: true,
} as const;

/** เรียงตาม roundNo เสมอ — เลขรอบถูก renumber ตามวันจริงตอนบันทึกอยู่แล้ว */
export const VISIT_ROUND_ORDER = { roundNo: "asc" } as const;

type RawRound = {
  id: number; roundNo: number; visitDate: Date;
  scheduledTime: string | null; startTime: string | null; endTime: string | null;
  technicianName: string | null;
  outcome: "done" | "hold";
  holdReason: "parts" | "owner" | "scope" | "other" | null;
  holdNote: string | null; note: string | null;
  signaturePath: string | null; signedAt: Date | null;
};

/** `signed` = map จาก path → signed URL ที่หน้าแม่เตรียมไว้ (ไฟล์ใน Storage เข้าถึงตรงไม่ได้) */
export function toVisitRounds(rounds: RawRound[], signed: Record<string, string | null>): VisitRound[] {
  return rounds.map((r) => ({
    id: r.id,
    roundNo: r.roundNo,
    visitDate: r.visitDate.toISOString(),
    scheduledTime: r.scheduledTime,
    startTime: r.startTime,
    endTime: r.endTime,
    technicianName: r.technicianName,
    outcome: r.outcome,
    holdReason: r.holdReason,
    holdNote: r.holdNote,
    note: r.note,
    signatureUrl: r.signaturePath ? signed[r.signaturePath] ?? null : null,
    signedAt: r.signedAt ? r.signedAt.toISOString() : null,
  }));
}

/** path ลายเซ็นทุกรอบ — ส่งเข้า getSignedUrls รอบเดียวพร้อมไฟล์แนบ */
export const roundSignaturePaths = (rounds: { signaturePath: string | null }[]): string[] =>
  rounds.map((r) => r.signaturePath).filter((p): p is string => !!p);
