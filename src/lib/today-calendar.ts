import type { CalendarEvent } from "@/components/shared/event-calendar";

export type VisitSource = { id: number; visitNo: string; visitDate: string; assetLabel: string; technicianName: string | null; vendorName: string | null };
export type PmSource = { id: number; pmNo: string; dueDate: string; deviceName: string };
export type RepairSource = { id: number; ticketNo: string; expectedReturn: string; assetLabel: string };
export type LoanSource = { id: number; loanNo: string; startDate: string; endDate: string; borrowerLabel: string };
export type ContractSource = { id: number; contractNo: string; title: string; endDate: string; vendorId: number | null };

export type TodayCalendarSources = {
  visits: VisitSource[];
  pm: PmSource[];
  repairs: RepairSource[];
  loans: LoanSource[];
  contracts: ContractSource[];
};

/**
 * map 5 แหล่งข้อมูลของ /today/calendar เป็น CalendarEvent[] เดียว — แยกเป็น pure function
 * เพื่อเขียนเทสได้โดยไม่ต้องมี DB (การ map 5 แหล่งพร้อมกันเป็นจุดที่พลาดง่ายที่สุดของหน้านี้)
 */
export function buildTodayCalendarEvents(sources: TodayCalendarSources): CalendarEvent[] {
  return [
    ...sources.visits.map((v): CalendarEvent => ({
      key: `visit${v.id}`, date: v.visitDate, kind: "visit",
      label: `${v.assetLabel} · ${v.technicianName ?? v.vendorName ?? "ไม่ระบุช่าง"}`,
      href: `/maintenance/${v.visitNo}`,
    })),
    ...sources.pm.map((p): CalendarEvent => ({
      key: `pm${p.id}`, date: p.dueDate, kind: "pm", label: p.deviceName, href: `/pm`,
    })),
    ...sources.repairs.map((r): CalendarEvent => ({
      key: `repair${r.id}`, date: r.expectedReturn, kind: "repair", label: `${r.ticketNo} · ${r.assetLabel}`, href: `/repairs/${r.ticketNo}`,
    })),
    ...sources.loans.map((l): CalendarEvent => ({
      key: `loan${l.id}`, date: l.startDate, endDate: l.endDate, kind: "loan", label: `${l.loanNo} · ${l.borrowerLabel}`, href: `/loans`,
    })),
    ...sources.contracts.map((c): CalendarEvent => ({
      key: `contract${c.id}`, date: c.endDate, kind: "contract", label: `${c.contractNo} · ${c.title}`,
      href: c.vendorId ? `/contracts/${c.vendorId}` : `/contracts`,
    })),
  ];
}
