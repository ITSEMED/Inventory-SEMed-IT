"use client";

import { Select } from "@/components/ui/select";
import { useMemo, useState } from "react";
import { Download } from "lucide-react";
import { toast } from "sonner";
import { downloadXlsxSingle } from "@/lib/export/xlsx";

/**
 * เครื่องมือของตารางในรายงานคลัง (ธีม nx): ค้นหา · เรียงจากหัวคอลัมน์ · ส่งออก Excel
 * ของเดิมหน้ารายงานใช้ <DataTable> ซึ่งมีสามอย่างนี้ — ตารางของธีม nx ต้องมีครบเหมือนกัน
 * จอแคบหัวตารางถูกซ่อน (แถวเป็นบัตร) จึงมีตัวเลือก "เรียงตาม" ให้แทน
 */
export type SortCol<T> = { key: string; label: string; value: (row: T) => string | number; numeric?: boolean };

export function useTableTools<T>(rows: T[], cols: SortCol<T>[], opts: { defaultKey: string; defaultDir?: 1 | -1; searchText: (row: T) => string }) {
  const [sortKey, setSortKey] = useState(opts.defaultKey);
  const [dir, setDir] = useState<1 | -1>(opts.defaultDir ?? -1);
  const [query, setQuery] = useState("");
  const { searchText } = opts;

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q ? rows.filter((r) => searchText(r).toLowerCase().includes(q)) : rows.slice();
    const col = cols.find((c) => c.key === sortKey);
    if (!col) return list;
    // เรียงแบบคงลำดับเดิมเมื่อค่าเท่ากัน (ลำดับเดิมมาจาก server)
    return list.map((r, i) => ({ r, i })).sort((a, b) => {
      const x = col.value(a.r), y = col.value(b.r);
      const c = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "th");
      return c * dir || a.i - b.i;
    }).map((x) => x.r);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- cols/searchText เป็นค่าคงที่ของแต่ละตาราง
  }, [rows, query, sortKey, dir]);

  /** กดหัวคอลัมน์เดิมซ้ำ = กลับทิศ · คอลัมน์ใหม่เริ่มที่ มาก→น้อย สำหรับตัวเลข และ ก→ฮ สำหรับข้อความ */
  function toggle(key: string) {
    if (key === sortKey) { setDir((d) => (d === 1 ? -1 : 1)); return; }
    setSortKey(key);
    setDir(cols.find((c) => c.key === key)?.numeric ? -1 : 1);
  }
  return { shown, query, setQuery, sortKey, dir, toggle, setSort: (key: string, d: 1 | -1) => { setSortKey(key); setDir(d); } };
}

type Tools<T> = ReturnType<typeof useTableTools<T>>;

/** หัวคอลัมน์ที่กดเรียงได้ */
export function Th<T>({ tools, k, label, className }: { tools: Tools<T>; k: string; label: string; className?: string }) {
  const active = tools.sortKey === k;
  return (
    <th className={className} aria-sort={active ? (tools.dir === 1 ? "ascending" : "descending") : undefined}>
      <button type="button" onClick={() => tools.toggle(k)} title={`เรียงตาม${label}`}>{label}</button>
    </th>
  );
}

/** ช่องค้นหา + ตัวเลือกเรียง (เฉพาะจอแคบ) + ส่งออก Excel */
export function TableTools<T>({ tools, cols, placeholder, exportName, exportRows }: {
  tools: Tools<T>; cols: SortCol<T>[]; placeholder: string;
  exportName: string;
  /** แถวที่ส่งออก = แถวที่เห็นอยู่ (หลังค้นหาและเรียง) */
  exportRows: (rows: T[]) => Record<string, string | number>[];
}) {
  const [busy, setBusy] = useState(false);
  async function run() {
    setBusy(true);
    try { await downloadXlsxSingle(exportName, "export", exportRows(tools.shown)); }
    catch (e) { toast.error(`ส่งออก Excel ไม่สำเร็จ: ${(e as Error).message}`); }
    finally { setBusy(false); }
  }
  return (
    <div className="nxsr-tools">
      <input type="search" className="nxsr-find" placeholder={placeholder} aria-label={placeholder} value={tools.query} onChange={(e) => tools.setQuery(e.target.value)} />
      <Select className="nxrp-sel nxsr-sortsel" aria-label="เรียงตาม" value={`${tools.sortKey}:${tools.dir}`}
        onChange={(e) => { const [k, d] = e.target.value.split(":"); tools.setSort(k, d === "1" ? 1 : -1); }}>
        {cols.flatMap((c) => [
          <option key={`${c.key}:-1`} value={`${c.key}:-1`}>{`${c.label} ${c.numeric ? "มาก→น้อย" : "ฮ→ก"}`}</option>,
          <option key={`${c.key}:1`} value={`${c.key}:1`}>{`${c.label} ${c.numeric ? "น้อย→มาก" : "ก→ฮ"}`}</option>,
        ])}
      </Select>
      <button type="button" className="nxr-btn" disabled={busy || tools.shown.length === 0} onClick={run}><Download aria-hidden="true" />{busy ? "กำลังสร้าง…" : "Excel"}</button>
    </div>
  );
}
