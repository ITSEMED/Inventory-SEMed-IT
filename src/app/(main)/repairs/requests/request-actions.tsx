"use client";

import { createContext, useContext } from "react";
import Link from "@/components/ui/link";
import { Wrench } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Row } from "./shared";
import { useRequestWorkflow } from "./workflow";
import { ConvertButton } from "./convert-context";
import { DeclineButton } from "./decline-button";
import { quickActionsFor } from "./quick-actions";

/**
 * ปุ่ม "ทำอะไรต่อ" บนการ์ดและแถว — RequestsInbox เป็นเจ้าของ handler ส่งลงมาทาง context
 * (ไม่ต้องส่ง prop ผ่าน board/list/section 3 ชั้น) · ไม่มี provider = ไม่แสดงปุ่ม
 */
type Ctx = { onTake: (r: Row) => void; onStatus: (r: Row, status: string) => void };
const ActionsCtx = createContext<Ctx | null>(null);
export const RequestActionsProvider = ActionsCtx.Provider;

export function RequestQuickActions({ row, max = 2, busy }: { row: Row; max?: number; busy?: boolean }) {
  const ctx = useContext(ActionsCtx);
  const wf = useRequestWorkflow();
  if (!ctx) return null;

  // ส่งซ่อมอยู่: จัดการต่อที่ใบซ่อมเท่านั้น
  if (row.convertedTicket && row.status === wf.lockedStatus) {
    return (
      <Link href={`/repairs/${row.convertedTicket.ticketNo}`} onClick={(e) => e.stopPropagation()} className="nxr-btn pri">
        <Wrench aria-hidden="true" /> ดูใบซ่อม
      </Link>
    );
  }

  const acts = quickActionsFor(wf.key, row.status).slice(0, max);
  return (
    <>
      {acts.map((a, i) => {
        const cls = cn("nxr-btn", i === 0 && "pri");
        if (a.kind === "ticket") return <ConvertButton key={a.key} row={row} className={cls} label={a.short} />;
        if (a.kind === "decline") return <DeclineButton key={a.key} row={row} className={cls} />;
        return (
          <button key={a.key} type="button" disabled={busy} className={cls} title={a.desc}
            aria-label={`${a.full} ${row.requestNo}`}
            onClick={(e) => { e.stopPropagation(); if (a.kind === "take") ctx.onTake(row); else ctx.onStatus(row, a.status!); }}>
            {a.short}
          </button>
        );
      })}
    </>
  );
}
