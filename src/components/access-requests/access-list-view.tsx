"use client";

import { useMemo, useState, type CSSProperties } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus, Search } from "lucide-react";
import { cn, formatDate } from "@/lib/utils";
import {
  ACCESS_KIND_SHORT, ACCESS_STATUS_LABEL, ACCESS_STATUS_TONE, dayKeyDiff, isAccessOpen, isAccessWithIt, type AccessListRow,
} from "@/lib/access-request-view";
import type { AccessRequestStatus } from "@prisma/client";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "./nx-access.css";

const STAGES: readonly { key: string; label: string; match: (r: AccessListRow) => boolean }[] = [
  { key: "all", label: "ทั้งหมด", match: () => true },
  { key: "pending", label: "รออนุมัติ", match: (r) => r.status === "pending" },
  { key: "it", label: "IT กำลังดำเนินการ", match: (r) => isAccessWithIt(r.status) },
  { key: "completed", label: "เสร็จสิ้น", match: (r) => r.status === "completed" },
  { key: "rejected", label: "ไม่อนุมัติ", match: (r) => r.status === "rejected" },
  { key: "cancelled", label: "ยกเลิกแล้ว", match: (r) => r.status === "cancelled" },
];
const PAGE = 20;

export function AccessStatusBadge({ status }: { status: AccessRequestStatus }) {
  return (
    <span className="nxr-st" style={{ "--c": ACCESS_STATUS_TONE[status] } as CSSProperties}>
      <span className="nxr-dot" aria-hidden="true" />{ACCESS_STATUS_LABEL[status]}
    </span>
  );
}

/** สรุปสายอนุมัติของแถว: บรรทัดบน = อยู่ขั้นไหน · บรรทัดล่าง = รอใคร/ผลเป็นอย่างไร */
function chainInfo(r: AccessListRow): { top: string; sub: string; tone?: "warn" | "crit" } {
  const n = r.steps.length;
  if (r.status === "pending" && r.current) {
    return r.current.headMissing
      ? { top: `ขั้นที่ ${r.current.stepNo} จาก ${n}`, sub: "ยังไม่ได้ตั้งหัวหน้าแผนก", tone: "warn" }
      : { top: `ขั้นที่ ${r.current.stepNo} จาก ${n}`, sub: `รอ ${r.current.waitFor}` };
  }
  if (isAccessWithIt(r.status)) return { top: `อนุมัติครบ ${n} ขั้น`, sub: r.tasksTotal > 0 ? `งานของ IT เสร็จ ${r.tasksDone} จาก ${r.tasksTotal}` : "รอ IT แจ้งผลและปิดใบ" };
  if (r.status === "completed") return { top: `อนุมัติครบ ${n} ขั้น`, sub: r.noticeAt ? `แจ้งผลแล้ว ${formatDate(r.noticeAt)}` : "ปิดใบแล้ว" };
  if (r.status === "rejected" && r.rejected) return { top: `ไม่อนุมัติที่ขั้นที่ ${r.rejected.stepNo}`, sub: r.rejected.by ? `โดย ${r.rejected.by}` : "ไม่ได้บันทึกชื่อผู้ตัดสินใจ", tone: "crit" };
  const done = r.steps.filter((s) => s === "approved").length;
  return { top: `อนุมัติแล้ว ${done} จาก ${n} ขั้น`, sub: r.status === "cancelled" ? "ยกเลิกก่อนอนุมัติครบ" : ACCESS_STATUS_LABEL[r.status] };
}

/**
 * หน้ารายการคำขอสิทธิ์ และหน้า "รอฉันอนุมัติ" (queue) — ตารางเขียนเอง ไม่ใช้ <DataTable>:
 * คอลัมน์ "สายอนุมัติ" (ขีดรายขั้น + รอใคร) และการ์ดบนจอแคบเป็นผังเฉพาะของธีม nx ตามแบบที่ผู้ใช้อนุมัติ
 * (docs/mockups/access-requests-nx-minimal.html) แบบเดียวกับตารางของ /design
 */
export function AccessListView({ rows, mineIds, todayKey, canCreate, queue = false }: {
  rows: AccessListRow[]; mineIds: number[]; todayKey: string; canCreate: boolean; queue?: boolean;
}) {
  const router = useRouter();
  const [stage, setStage] = useState("all");
  const [q, setQ] = useState("");
  const [shown, setShown] = useState(PAGE);
  const mine = useMemo(() => new Set(mineIds), [mineIds]);

  const pending = rows.filter((r) => r.status === "pending");
  const withIt = rows.filter((r) => isAccessWithIt(r.status));
  const mineCount = pending.filter((r) => mine.has(r.id)).length;
  const oldest = pending.reduce((m, r) => Math.max(m, dayKeyDiff(todayKey, r.createdKey)), 0);

  const visible = useMemo(() => {
    const match = queue ? () => true : STAGES.find((s) => s.key === stage)!.match;
    const needle = q.trim().toLowerCase();
    return rows
      .filter(match)
      .filter((r) => !needle || `${r.requestNo} ${r.fullName} ${r.departmentName ?? ""} ${ACCESS_KIND_SHORT[r.kind]}`.toLowerCase().includes(needle))
      // คิวอนุมัติ: ใบที่ยื่นมานานสุดก่อน · รายการทั้งหมด: ใบที่ยื่นล่าสุดก่อน
      .sort((a, b) => (queue ? a.createdAt.localeCompare(b.createdAt) : b.createdAt.localeCompare(a.createdAt)));
  }, [rows, stage, q, queue]);
  const page = visible.slice(0, shown);
  const reset = () => setShown(PAGE);

  return (
    <div className="nxr nxp">
      <div className="nxr-wrap nx-enter">
        <div className="nxr-sum">
          {queue ? (
            <div className="nxr-hero">
              <b>{rows.length}</b>
              <div>
                <strong>ใบที่รอคุณอนุมัติ</strong>
                <span>{rows.length > 0 ? "ใบที่ยื่นมานานสุดอยู่บนสุด" : "ไม่มีใบที่รอการตัดสินใจของคุณ"}</span>
              </div>
            </div>
          ) : (
            <div className="nxr-hero">
              <b>{pending.length}</b>
              <div>
                <strong>ใบที่รออนุมัติ</strong>
                <span>รอคุณอนุมัติ {mineCount} · IT กำลังดำเนินการ {withIt.length}{oldest > 7 ? ` · ค้างนานสุด ${oldest} วัน` : ""}</span>
              </div>
            </div>
          )}
          <div className="nxp-tools">
            {queue
              ? <Link href="/access-requests" className="nxr-chip nxp-chip">ดูทุกใบ</Link>
              : <Link href="/access-requests/queue" className={cn("nxr-chip nxp-chip", mineCount > 0 && "alert")}>รอฉันอนุมัติ<i>{mineCount}</i></Link>}
            <label className="nxp-search">
              <span className="nx-sr">ค้นหาคำขอสิทธิ์</span>
              <Search aria-hidden="true" />
              <input type="search" value={q} onChange={(e) => { setQ(e.target.value); reset(); }} placeholder="ค้นหา เลขที่ ชื่อผู้ขอ แผนก" />
            </label>
            {canCreate && <Link href="/access-requests/new" className="nxr-btn pri nxp-new"><Plus aria-hidden="true" />สร้างคำขอ</Link>}
          </div>
        </div>

        {!queue && (
          <div className="nxp-stages" role="group" aria-label="สถานะของคำขอ">
            {STAGES.map((s) => (
              <button key={s.key} type="button" className="nxr-chip nxp-chip" aria-pressed={stage === s.key} onClick={() => { setStage(s.key); reset(); }}>
                {s.label}<i>{rows.filter(s.match).length}</i>
              </button>
            ))}
          </div>
        )}

        <div className="nxp-tblw">
          {page.length === 0 ? (
            <div className="nxp-empty">
              {queue && rows.length === 0 ? "ไม่มีใบที่รอการตัดสินใจของคุณ"
                : rows.length === 0 ? "ยังไม่มีคำขอสิทธิ์ใช้งานระบบ" : "ไม่มีคำขอที่ตรงกับตัวกรองนี้"}
            </div>
          ) : (
            <>
              <table className="nxp-tbl">
                <thead>
                  <tr>
                    <th className="w-who">ผู้ขอ</th><th className="w-sys">ระบบที่ขอ</th><th className="w-st">สถานะ</th>
                    <th className="w-ch">สายอนุมัติ</th><th className="w-at">ยื่นเมื่อ</th>
                    <th className="w-act"><span className="nx-sr">พิจารณา</span></th>
                  </tr>
                </thead>
                <tbody>
                  {page.map((r) => {
                    const ci = chainInfo(r);
                    const open = isAccessOpen(r.status);
                    const age = dayKeyDiff(todayKey, r.createdKey);
                    const isMine = r.status === "pending" && mine.has(r.id);
                    return (
                      <tr key={r.id} onClick={() => router.push(`/access-requests/${r.id}`)}>
                        <td className="c-who">
                          <div className="nxp-who">
                            <b><Link href={`/access-requests/${r.id}`} onClick={(e) => e.stopPropagation()}>{r.fullName || "-"}</Link></b>
                            <span><code translate="no">{r.requestNo}</code><span className="nxr-tag">{ACCESS_KIND_SHORT[r.kind]}</span></span>
                          </div>
                        </td>
                        <td className="c-sys">
                          <span className="k">ระบบที่ขอ</span>
                          <div className="nxp-2" title={r.systemLabels.join(", ")}>
                            <span>{r.systemCodes.length} ระบบ</span>
                            {r.systemCodes.length > 0 && <small>{r.systemCodes.join(" · ")}</small>}
                          </div>
                        </td>
                        <td className="c-st"><span className="k">สถานะ</span><AccessStatusBadge status={r.status} /></td>
                        <td className="c-ch">
                          <span className="k">สายอนุมัติ</span>
                          <div className="nxp-ch">
                            <div className="nxp-bars" aria-hidden="true" style={{ "--c": ACCESS_STATUS_TONE[r.status] } as CSSProperties}>
                              {r.steps.map((s, i) => (
                                <i key={i} className={s === "approved" ? "ok" : s === "rejected" ? "rej" : r.current?.stepNo === i + 1 ? "now" : undefined} />
                              ))}
                            </div>
                            <span>{ci.top}</span>
                            <small className={ci.tone}>{ci.sub}</small>
                          </div>
                        </td>
                        <td className="c-at">
                          <span className="k">ยื่นเมื่อ</span>
                          <div className="nxp-2">
                            <span>{formatDate(r.createdAt)}</span>
                            <small className={open && age > 7 ? "warn" : undefined}>{open ? (age <= 0 ? "วันนี้" : `ค้างมา ${age} วัน`) : (r.departmentName ?? "-")}</small>
                          </div>
                        </td>
                        <td className="c-act" onClick={(e) => e.stopPropagation()}>
                          {isMine && r.current && (
                            <Link href={`/access-requests/${r.id}`} className="nxr-btn pri">{r.current.mode === "sign_only" ? "ลงนาม" : "พิจารณา"}</Link>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <div className="nxp-foot">
                <span>แสดง {page.length} จาก {visible.length} ใบ</span>
                {visible.length > page.length
                  ? <button type="button" className="nxr-btn" onClick={() => setShown(shown + PAGE)}>แสดงเพิ่ม</button>
                  : <span>{queue ? "เรียงจากใบที่ยื่นมานานสุด" : "เรียงจากใบที่ยื่นล่าสุด"}</span>}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
