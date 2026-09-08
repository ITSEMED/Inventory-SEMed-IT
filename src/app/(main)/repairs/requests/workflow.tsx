"use client";

import { createContext, useContext } from "react";
import type { RequestStatus } from "@prisma/client";
import type { KanbanColumn } from "@/components/kanban/kanban-board";
import { COLUMNS, EDITABLE_STATUSES, columnOf, isOpenish, type Row } from "./shared";
import {
  PROGRAMMER_COLUMNS,
  PROGRAMMER_EDITABLE_STATUSES,
  isProgrammerOpenish,
  programmerColumnOf,
} from "@/lib/programmer-workflow";

/**
 * ชุด "ขั้นตอนงาน" ของกระดานคำร้องหนึ่งกระดาน — ทำให้ /repairs/requests (IT), /his และ /crm ใช้
 * **หน้าจอชุดเดียวกันทั้งดุ้น** (toolbar, ScopeFilters, BoardFilters, บอร์ดคัมบัง, โหมดรายการ+ตาราง,
 * สั่งงานหลายใบ, แบ่งหน้า, ลบ) ต่างกันแค่คอลัมน์/สถานะที่แก้ได้ ตามที่ผู้ใช้สั่ง 2569-09-05:
 * "หน้าของ HIS กับ CRM ทำให้เหมือนกับหน้า ticket ของไอทีเป๊ะๆ"
 *
 * เดิม /his, /crm มีคอมโพเนนต์ของตัวเองอีกชุด (src/components/programmer/*) ที่ตัดสโคปเหลือแค่บอร์ด+
 * ค้นหา — ทุกครั้งที่แก้บอร์ด IT ต้องไล่แก้อีกฝั่งเองซึ่งไม่เคยเกิดขึ้นจริง ตอนนี้เหลือแหล่งเดียว
 *
 * ⚠️ เพิ่มบอร์ดใหม่ให้ประกาศ workflow ที่นี่ที่เดียว **ห้าม** import COLUMNS/EDITABLE_STATUSES จาก
 * shared.ts ตรง ๆ ในคอมโพเนนต์ที่ใช้ร่วมกันอีก (จะกลายเป็นบอร์ด IT เสมอโดยไม่รู้ตัว)
 */
export type RequestWorkflow = {
  key: "it" | "programmer";
  columns: readonly KanbanColumn<string>[];
  /** สถานะดิบ → คอลัมน์บนกระดาน */
  columnOf: (r: Pick<Row, "status" | "convertedTicket">) => string;
  /** ยังต้องมีคนลงมือทำอยู่ (ใช้จัดลำดับ triage + เดินนาฬิกา SLA) */
  isOpenish: (status: string) => boolean;
  /** สถานะที่ตั้งเองได้จากกระดาน/ตาราง */
  editableStatuses: readonly RequestStatus[];
  /**
   * สถานะที่ "เกิดเองจากเหตุการณ์อื่น ตั้งเองไม่ได้" — IT คือ `converted` (ต้องเปิดใบซ่อมก่อน)
   * บอร์ดโปรแกรมเมอร์ไม่มีขั้นแบบนี้เลย (null)
   */
  lockedStatus: RequestStatus | null;
  /** กระดานนี้มี stream เดียวตายตัว → ไม่ต้องติดป้ายประเภทคำร้องซ้ำบนทุกใบ */
  singleStream: boolean;
  /** ลิงก์ "ประวัติคำร้องปิดแล้วทั้งหมด" — null = ยังไม่มีหน้าประวัติของกระดานนี้ */
  historyHref: string | null;
  /** การ์ดสถิติหัวโหมดรายการ: คีย์แท็บ + สีตัวเลข (ต้องตรงกับ accent ของคอลัมน์เดียวกันบนกระดาน) */
  cardTabs: readonly { key: string; accent: string }[];
  /**
   * คอลัมน์ที่ **โหมดรายการ** ยกออกมาเป็นตารางแยกบนสุด ("คำร้องใหม่ ยังไม่มีใครรับ")
   * — งานที่ยังไม่มีใครแตะเลยเคยเป็นแค่แท็บหนึ่งที่ต้องกดก่อนถึงจะเห็น พอเปิดมาที่แท็บ "ทั้งหมด"
   * มันปนอยู่ในกองเดียวกับงานที่รับไปแล้ว แยกไม่ออกว่ามีอะไรเข้ามาใหม่ (ผู้ใช้แจ้ง 2569-09-08)
   *
   * ⚠️ คอลัมน์นี้จะถูก **ตัดออกจากตารางล่าง แท็บ และการ์ดสถิติ** ของโหมดรายการทั้งหมด (กันโชว์ซ้ำสองที่)
   * แต่ **ไม่มีผลกับโหมดบอร์ด** เลย — บอร์ดยังมีคอลัมน์ครบเหมือนเดิมทุกประการ (ผู้ใช้ยืนยันว่าบอร์ด
   * อ่านง่ายอยู่แล้ว ไม่ต้องแตะ) · null = กระดานนี้ไม่แยกตาราง
   */
  spotlightColumn: string | null;
  /** คอลัมน์ที่ตัดจำนวนแสดง + มีปุ่ม "ดูเพิ่ม" */
  collapseColumns: readonly string[];
  /**
   * ชิปตัวกรอง "เกิน SLA เดือนนี้" ที่ให้ผลตรงกับ KPI ของทีมนั้นจริง ๆ — **คนละตัวชี้วัดกัน**
   * IT = M2 (แก้ไขเสร็จภายใน SLA) · โปรแกรมเมอร์ = P1 (ตอบรับคำขอ/บั๊กภายใน SLA ตอบรับ)
   * ใช้ค่าที่ row-mapper คำนวณมาแล้ว (dueDate / responseDueDate) ไม่ยิง query ซ้ำ
   * ⚠️ ตัวเลขที่รายงานจริงยังคำนวณที่ src/lib/kpi/compute.ts เท่านั้น อันนี้แค่ให้กรองดูตรงกันคร่าว ๆ
   */
  kpiFilter: { label: string; breached: (r: Row, nowMs: number) => boolean };
};

/** อยู่ในเดือนเดียวกับตอนนี้ไหม (ฐานของ KPI รายเดือนคือ "ใบที่แจ้งเข้ามาในเดือนนั้น") */
function createdThisMonth(r: Row, nowMs: number): boolean {
  const c = new Date(r.createdAt);
  const now = new Date(nowMs);
  return c.getUTCFullYear() === now.getUTCFullYear() && c.getUTCMonth() === now.getUTCMonth();
}

/** M2 — ปิดงานเกินเส้นตาย หรือยังไม่ปิดแล้วเลยเส้นตายไปแล้ว */
function breachedResolveSla(r: Row, nowMs: number): boolean {
  if (!createdThisMonth(r, nowMs)) return false;
  const due = new Date(r.dueDate).getTime();
  if (r.closedAt) return new Date(r.closedAt).getTime() > due;
  return nowMs > due;
}

/** P1 — ตอบรับช้ากว่าเส้นตาย หรือยังไม่ตอบรับเลยแล้วเลยเส้นตายไปแล้ว */
function breachedRespondSla(r: Row, nowMs: number): boolean {
  if (!createdThisMonth(r, nowMs)) return false;
  const due = new Date(r.responseDueDate).getTime();
  if (r.respondedAt) return new Date(r.respondedAt).getTime() > due;
  return nowMs > due;
}

export const IT_REQUEST_WORKFLOW: RequestWorkflow = {
  key: "it",
  columns: COLUMNS as readonly KanbanColumn<string>[],
  columnOf,
  isOpenish,
  editableStatuses: EDITABLE_STATUSES as readonly RequestStatus[],
  lockedStatus: "converted",
  singleStream: false,
  historyHref: "/repairs/requests/history",
  cardTabs: [
    { key: "all", accent: "text-foreground" },
    { key: "reviewing", accent: "text-warm" },
    { key: "waiting_parts", accent: "text-violet" },
    { key: "converted", accent: "text-violet" },
    { key: "closed", accent: "text-primary" },
    { key: "overdue", accent: "text-destructive" },
  ],
  collapseColumns: ["closed"],
  kpiFilter: { label: "เกิน SLA เดือนนี้ (KPI)", breached: breachedResolveSla },
  spotlightColumn: "new",
};

export const PROGRAMMER_REQUEST_WORKFLOW: RequestWorkflow = {
  key: "programmer",
  columns: PROGRAMMER_COLUMNS as readonly KanbanColumn<string>[],
  columnOf: (r) => programmerColumnOf(r.status),
  isOpenish: isProgrammerOpenish,
  editableStatuses: PROGRAMMER_EDITABLE_STATUSES as readonly RequestStatus[],
  lockedStatus: null,
  singleStream: true,
  historyHref: null,
  cardTabs: [
    { key: "all", accent: "text-foreground" },
    { key: "reviewing", accent: "text-warm" },
    { key: "testing", accent: "text-sky" },
    { key: "closed", accent: "text-primary" },
    { key: "overdue", accent: "text-destructive" },
  ],
  collapseColumns: ["closed"],
  // KPI ของโปรแกรมเมอร์คือ P1 (ตอบรับภายใน SLA) ไม่ใช่ M2 ของ IT — ชิปนี้จึงต้องวัดคนละเส้นตาย
  kpiFilter: { label: "เกิน SLA ตอบรับเดือนนี้ (KPI)", breached: breachedRespondSla },
  spotlightColumn: "new",
};

const Ctx = createContext<RequestWorkflow>(IT_REQUEST_WORKFLOW);
export const RequestWorkflowProvider = Ctx.Provider;

export function useRequestWorkflow(): RequestWorkflow {
  return useContext(Ctx);
}

/** คอลัมน์ตามคีย์ (หา accent/ป้ายเริ่มต้น) */
export function columnByKey(wf: RequestWorkflow, key: string): KanbanColumn<string> | undefined {
  return wf.columns.find((c) => c.key === key);
}
