import { PDPA_REQUEST_TYPES, breachMinutesLeft, daysLeft, fmtHoursMinutes, labelOf } from "@/lib/pdpa";
import type { AlertItem } from "@/lib/alerts";

/**
 * หมวดแจ้งเตือน PDPA 2 หมวด (pure — ใช้ใน lib/alerts.ts และเทสต์)
 *
 * pdpaBreachUnreported: เหตุละเมิดที่ยังไม่ได้แจ้ง สคส. และยังไม่ได้บันทึกเหตุผลที่ไม่ต้องแจ้ง (ม.37(4) ภายใน 72 ชม.)
 * pdpaRequestDue:       คำขอเจ้าของข้อมูลที่ยังเปิดอยู่ และเหลือ ≤ PDPA_REQUEST_ALERT_DAYS วันก่อนครบ 30 วัน (หรือเลยแล้ว)
 *
 * ข้อมูลอ่อนไหว: ชื่อรายการใช้เลขที่ + ชื่อเหตุ/ประเภทคำขอเท่านั้น ไม่มีชื่อเจ้าของข้อมูล (กระดาน/Discord เห็นได้กว้างกว่า /pdpa)
 * conditionParts เปลี่ยนเมื่อสถานะเลื่อนขั้น (ยังทัน → เลยกำหนด) — รับทราบไว้ตอนยังทัน แล้วเลยกำหนด = กลับมาเตือนเอง
 */
export const PDPA_REQUEST_ALERT_DAYS = 7;

export type PdpaBreachAlertRow = { id: number; breachNo: string; title: string; discoveredAt: Date };
export type PdpaRequestAlertRow = { id: number; requestNo: string; requestType: string; dueDate: string };

export function buildPdpaBreachAlerts(rows: readonly PdpaBreachAlertRow[], nowMs: number): AlertItem[] {
  return rows
    .map((b) => ({ b, left: breachMinutesLeft(b.discoveredAt.getTime(), nowMs) }))
    .sort((x, y) => x.left - y.left)
    .map(({ b, left }) => ({
      entityId: b.id,
      conditionParts: left < 0 ? "late" : "open",
      name: `${b.breachNo} · ${b.title}`,
      sub: left < 0
        ? `เลยกำหนดแจ้ง สคส. 72 ชม. มาแล้ว ${fmtHoursMinutes(-left)} ชม. — ถ้าไม่ต้องแจ้งให้บันทึกเหตุผลไว้`
        : `ต้องแจ้ง สคส. ภายใน ${fmtHoursMinutes(left)} ชม. หรือบันทึกเหตุผลที่ไม่ต้องแจ้ง`,
      href: "/pdpa?tab=breach",
      days: null,
    }));
}

export function buildPdpaRequestAlerts(rows: readonly PdpaRequestAlertRow[], todayISO: string): AlertItem[] {
  return rows
    .map((r) => ({ r, left: daysLeft(r.dueDate, todayISO) }))
    .filter((x) => x.left <= PDPA_REQUEST_ALERT_DAYS)
    .sort((x, y) => x.left - y.left)
    .map(({ r, left }) => ({
      entityId: r.id,
      conditionParts: `${r.dueDate}:${left < 0 ? "late" : left === 0 ? "today" : "soon"}`,
      name: `${r.requestNo} · ${labelOf(PDPA_REQUEST_TYPES, r.requestType)}`,
      sub: left < 0 ? `เลยกำหนดตอบมาแล้ว ${-left} วัน (ครบ ${r.dueDate})` : left === 0 ? "ครบกำหนดตอบวันนี้" : `ต้องตอบภายใน ${left} วัน (ครบ ${r.dueDate})`,
      href: "/pdpa?tab=dsr",
      days: left,
    }));
}
