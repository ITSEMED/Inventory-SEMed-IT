"use client";

import { useState } from "react";
import { ChevronRight, Download, ExternalLink } from "lucide-react";
import { downloadCsv } from "@/lib/export/csv";

export type RuleGroupData = {
  id: string;
  title: string;
  description: string;
  severity: "critical" | "warning" | "info";
  ok: boolean;
  error?: string;
  issues: { assetId?: string; label: string; detail: string; href: string }[];
};

const PAGE_SIZE = 50;

/** กฎหนึ่งข้อของหน้าสุขภาพข้อมูล (ธีม nx) — หัวแถวกดกางรายการ · รายการยาวแบ่งหน้า 50 · CSV ได้ครบทุกรายการ */
export function RuleGroup({ data }: { data: RuleGroupData }) {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(0);
  const count = data.issues.length;
  const pages = Math.max(1, Math.ceil(count / PAGE_SIZE));
  const cur = Math.min(page, pages - 1);
  const slice = data.issues.slice(cur * PAGE_SIZE, cur * PAGE_SIZE + PAGE_SIZE);

  function exportCsv() {
    downloadCsv(
      `health-${data.id}`,
      ["asset_id", "รายการ", "รายละเอียด"],
      data.issues.map((i) => [i.assetId ?? "", i.label, i.detail])
    );
  }

  return (
    <div className="nxdm-grp">
      <button type="button" className="nxdm-grph" aria-expanded={open} aria-controls={`rule-${data.id}`} onClick={() => setOpen((v) => !v)}>
        <ChevronRight aria-hidden="true" />
        <b>{data.title}<small>{data.description}</small></b>
        <strong className={!data.ok ? "nxrt-crit" : count === 0 ? "nxrt-ok" : undefined}>{data.ok ? count.toLocaleString() : "!"}</strong>
      </button>

      {open && (
        <div className="nxdm-grpb" id={`rule-${data.id}`}>
          {!data.ok ? (
            <p className="nxrt-err">กฎนี้เช็คไม่สำเร็จ: {data.error}</p>
          ) : count === 0 ? (
            <p className="nxdm-note nxrt-ok">ข้อมูลสะอาด ไม่มีรายการที่ต้องแก้</p>
          ) : (
            <>
              <div className="nxhl-tools">
                <span className="nxdm-note">{count > PAGE_SIZE ? `${cur * PAGE_SIZE + 1}–${Math.min(count, cur * PAGE_SIZE + PAGE_SIZE)} จาก ${count.toLocaleString()}` : `${count.toLocaleString()} รายการ`}</span>
                <button type="button" className="nxr-btn" onClick={exportCsv}><Download aria-hidden="true" />ส่งออก CSV</button>
              </div>
              {slice.map((i, idx) => (
                <div key={`${i.assetId ?? i.label}-${cur}-${idx}`} className="nxhl-line">
                  <span><b>{i.label}</b><small>{i.detail}</small></span>
                  <a className="nxr-btn" href={i.href} aria-label={`เปิด ${i.label}`}>เปิด<ExternalLink aria-hidden="true" /></a>
                </div>
              ))}
              {pages > 1 && (
                <div className="nxhl-tools">
                  <span className="nxdm-note">หน้า {cur + 1} / {pages}</span>
                  <div style={{ display: "flex", gap: 8 }}>
                    <button type="button" className="nxr-btn" disabled={cur === 0} onClick={() => setPage(cur - 1)}>ก่อนหน้า</button>
                    <button type="button" className="nxr-btn" disabled={cur >= pages - 1} onClick={() => setPage(cur + 1)}>ถัดไป</button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
