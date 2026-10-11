"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Upload, Sheet as SheetIcon, Download } from "lucide-react";
import "@/styles/nx-theme.css";
import "@/components/budget/nx-budget.css";
import "@/components/budget/nx-budget-money.css";
import "@/components/budget/nx-budget-projects.css";
import "@/components/budget/nx-budget-admin.extra.css";
import { NxFx } from "@/components/nx/nx-fx";
import { downloadXlsxSingle } from "@/lib/export/xlsx";
import { parseImportRows, importSummary, type ParsedRow, type RawRow } from "@/lib/budget-project-import";
import { importProjectActivities } from "@/lib/actions/budget-projects";
import type { BudgetDocStatus } from "@prisma/client";

/**
 * นำเข้ากิจกรรมจาก Excel — ธีม nx แบบ A (docs/mockups/budget-admin-nx-minimal.html ฟังก์ชัน imp())
 *
 * บังคับให้ผ่าน "พรีวิว" ก่อนเสมอ ไม่มีทางลัดนำเข้าทันที
 * เพราะไฟล์ที่คนกรอกเองมักมีแถวเพี้ยนปนเสมอ และการนำเข้าเงียบ ๆ แล้วมารู้ทีหลังว่าข้อมูลผิด
 * แก้ยากกว่าการให้ดูก่อนกดมาก
 *
 * การตรวจที่นี่เป็นแค่ความสะดวก — ฝั่ง server ตรวจซ้ำทั้งหมดอีกรอบเสมอ (importProjectActivities)
 */

type ProjectLite = { id: number; name: string; docStatus: BudgetDocStatus };
type RowFilter = "all" | "ok" | "bad";

const ACCEPT = [".xlsx", ".xls", ".csv"];
const STEPS = ["เลือกไฟล์", "ตรวจพรีวิว", "นำเข้า"];

export function ImportClient({ year, projects, existingActivities }: {
  year: number; projects: ProjectLite[]; existingActivities: { projectId: number; name: string }[];
}) {
  const router = useRouter();
  const [fileName, setFileName] = useState<string | null>(null);
  const [raw, setRaw] = useState<RawRow[]>([]);
  const [parsed, setParsed] = useState<ParsedRow[] | null>(null);
  const [rowFilter, setRowFilter] = useState<RowFilter>("all");
  const [dragOver, setDragOver] = useState(false);
  const [pending, startTransition] = useTransition();

  async function readFile(file: File) {
    try {
      const XLSX = await import("xlsx");
      const buf = await file.arrayBuffer();
      // cellDates: ให้ xlsx คืนคอลัมน์วันที่เป็น Date แทน serial ตรง ๆ (ตัว parser รองรับทั้งสองแบบอยู่แล้ว)
      const wb = XLSX.read(buf, { cellDates: true });
      const sheet = wb.Sheets[wb.SheetNames[0]];
      if (!sheet) { toast.error("ไม่พบชีตในไฟล์"); return; }
      const json = XLSX.utils.sheet_to_json<RawRow>(sheet, { defval: "" });
      setFileName(file.name);
      setRaw(json);
      setParsed(parseImportRows(json, projects.map((p) => ({ id: p.id, name: p.name })), existingActivities));
      setRowFilter("all");
    } catch (err) {
      toast.error(`อ่านไฟล์ไม่สำเร็จ: ${(err as Error).message}`);
    }
  }

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      await readFile(file);
    } finally {
      e.target.value = ""; // ให้เลือกไฟล์เดิมซ้ำได้
    }
  }

  function onDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragOver(false);
    if (pending) return;
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    // ช่องเลือกไฟล์กรองชนิดด้วย accept อยู่แล้ว — การลากวางไม่ผ่านตัวกรองนั้น จึงตรวจนามสกุลเอง
    if (!ACCEPT.some((ext) => file.name.toLowerCase().endsWith(ext))) {
      toast.error(`อ่านไฟล์ไม่สำเร็จ: รองรับเฉพาะไฟล์ ${ACCEPT.join(" ")}`);
      return;
    }
    void readFile(file);
  }

  function downloadTemplate() {
    downloadXlsxSingle(`template-กิจกรรมโครงการ-${year}`, "กิจกรรม", [
      { "โครงการ": projects[0]?.name ?? "ชื่อโครงการที่มีอยู่แล้ว", "กิจกรรม": "ตัวอย่าง: สำรวจหน้างาน", "รายละเอียด": "", "ผู้รับผิดชอบ": "name@semed.co.th", "วันเริ่ม": "2026-01-05", "วันเป้าหมาย": "2026-02-27" },
    ]);
  }

  function reset() {
    setParsed(null); setRaw([]); setFileName(null); setRowFilter("all");
  }

  function doImport() {
    startTransition(async () => {
      const res = await importProjectActivities(year, raw);
      if (!res.ok) { toast.error(res.error ?? "นำเข้าไม่สำเร็จ"); return; }
      toast.success(`นำเข้าแล้ว ${res.created} กิจกรรม${res.skipped?.length ? ` · ข้าม ${res.skipped.length} แถว` : ""}`);
      reset();
      router.refresh();
    });
  }

  // โครงการที่อนุมัติ (ล็อก) แล้ว server ข้ามแถวให้เสมอ — ขึ้นเป็นแถวมีปัญหาตั้งแต่พรีวิวด้วยข้อความเดียวกับที่ server ตอบ
  // (parser ไม่รู้สถานะเอกสาร จึงเติมที่นี่ ไม่แก้ budget-project-import.ts) ตัวเลข "พร้อมนำเข้า" จึงตรงกับที่เข้าจริง
  const rows = useMemo(() => {
    if (!parsed) return null;
    const lockedIds = new Set(projects.filter((p) => p.docStatus === "approved").map((p) => p.id));
    return parsed.map((r): ParsedRow => (
      !r.error && r.projectId != null && lockedIds.has(r.projectId)
        ? { ...r, error: `โครงการ “${r.projectName}” อนุมัติแล้ว (ล็อก) — ปลดล็อกก่อนจึงนำเข้าได้` }
        : r
    ));
  }, [parsed, projects]);

  const summary = rows ? importSummary(rows) : null;
  const step = rows ? 2 : 1;
  const shown = rows ? rows.filter((r) => rowFilter === "all" || (rowFilter === "ok") === !r.error) : [];

  const chip = (key: RowFilter, label: string, n: number) => (
    <button type="button" className="nxbg-chip" aria-pressed={rowFilter === key} onClick={() => setRowFilter(key)}>
      {label} <b>{n}</b>
    </button>
  );

  return (
    <div className="nasx">
      <NxFx />
      <div className="nxbg">
        <div className="nxbg-wrap nx-enter">
          <ol className="nxim-steps" aria-label="ขั้นของการนำเข้า">
            {STEPS.map((label, i) => {
              const done = i + 1 < step, cur = i + 1 === step;
              return (
                <li key={label} className={`${done ? "done" : ""}${cur ? " cur" : ""}` || undefined} aria-current={cur ? "step" : undefined}>
                  <i>{done ? "✓" : i + 1}</i>{label}
                </li>
              );
            })}
          </ol>

          {projects.length === 0 && (
            <div className="nxbg-banner">
              <span className="nxbg-tone warn">ปีงบ {year} ยังไม่มีโครงการเลย</span>
              <span>สร้างโครงการก่อนจึงจะนำเข้ากิจกรรมได้</span>
            </div>
          )}

          <div className="nxim-two">
            <section className="nx-card">
              <div className="nxbg-head"><h2>1 · เลือกไฟล์ Excel</h2></div>
              <div
                className={`nxim-drop${dragOver ? " over" : ""}`}
                onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; setDragOver(true); }}
                onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragOver(false); }}
                onDrop={onDrop}
              >
                <SheetIcon width={30} height={30} aria-hidden />
                {fileName ? (
                  <><b>เลือกไฟล์แล้ว</b><span className="f">{fileName}</span></>
                ) : (
                  <><b>ลากไฟล์มาวางที่นี่ หรือกดเลือกไฟล์</b><span>.xlsx · .xls · .csv · อ่านเฉพาะชีตแรก · ไม่เกิน 2,000 แถวต่อครั้ง</span></>
                )}
                <span className="nxim-acts">
                  <label className={`nxbg-btn${fileName ? "" : " solid"}`}>
                    <Upload aria-hidden />
                    {fileName ? "เลือกไฟล์อื่น" : "เลือกไฟล์ .xlsx"}
                    <input type="file" accept={ACCEPT.join(",")} onChange={onFile} className="sr-only" disabled={pending} />
                  </label>
                  <button type="button" className="nxbg-btn" onClick={downloadTemplate}>
                    <Download aria-hidden /> ดาวน์โหลดไฟล์ตัวอย่าง
                  </button>
                </span>
              </div>
            </section>

            <section className="nx-card">
              <div className="nxbg-head"><h2>หน้าตาไฟล์ที่ระบบอ่านได้</h2></div>
              <div className="nxim-cols" tabIndex={0} role="group" aria-label="ตัวอย่างคอลัมน์ของไฟล์ เลื่อนได้">
                <table>
                  <thead>
                    <tr>
                      <th scope="col">โครงการ<small>ต้องมี</small></th>
                      <th scope="col">กิจกรรม<small>ต้องมี</small></th>
                      <th scope="col">รายละเอียด<small>ไม่บังคับ</small></th>
                      <th scope="col">ผู้รับผิดชอบ<small>ไม่บังคับ</small></th>
                      <th scope="col">วันเริ่ม<small>ต้องมี</small></th>
                      <th scope="col">วันเป้าหมาย<small>ต้องมี</small></th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>{projects[0]?.name ?? "ชื่อโครงการที่มีอยู่แล้ว"}</td>
                      <td>ตัวอย่าง: สำรวจหน้างาน</td>
                      <td></td>
                      <td>name@semed.co.th</td>
                      <td>2026-01-05</td>
                      <td>2026-02-27</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <ul className="nxim-rules">
                <li>ชื่อโครงการต้อง<b style={{ fontWeight: 500, color: "var(--nx-text)" }}>ตรงกับโครงการที่มีอยู่แล้ว</b>ในปีงบ {year} — ระบบจะไม่สร้างโครงการใหม่ให้เอง</li>
                <li>วันที่กรอกเป็น พ.ศ. หรือ ค.ศ. ก็ได้ (2026-01-05 หรือ 5/1/2569)</li>
                <li>โครงการที่อนุมัติ (ล็อก) แล้วนำเข้าไม่ได้ ต้องปลดล็อกก่อน</li>
              </ul>
            </section>
          </div>

          {rows && summary && (
            <section className="nx-card nxim-pre nx-still">
              <div className="nxbg-head nxim-ph">
                <h2>2 · พรีวิวก่อนนำเข้า <small>ยังไม่มีอะไรถูกบันทึก</small></h2>
                <div className="nxbg-chips" role="group" aria-label="กรองแถวพรีวิว">
                  {chip("all", "ทุกแถว", summary.total)}
                  {chip("ok", "พร้อมนำเข้า", summary.ok)}
                  {summary.failed > 0 && chip("bad", "มีปัญหา", summary.failed)}
                </div>
              </div>
              <div className="nxim-scroll" tabIndex={0} role="group" aria-label="ตารางพรีวิว เลื่อนได้">
                <table className="nxim-t">
                  <thead>
                    <tr>
                      <th scope="col">แถว</th>
                      <th scope="col">โครงการ</th>
                      <th scope="col">กิจกรรม</th>
                      <th scope="col">ผู้รับผิดชอบ</th>
                      <th scope="col">วันเริ่ม</th>
                      <th scope="col">วันเป้าหมาย</th>
                      <th scope="col">สถานะ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map((r) => (
                      <tr key={r.rowNo} className={r.error ? "bad" : undefined}>
                        <td className="r">{r.rowNo}</td>
                        <td>{r.projectName || "—"}</td>
                        <td>{r.name || "—"}</td>
                        <td>{r.picEmail || "—"}</td>
                        <td style={{ whiteSpace: "nowrap" }}>{r.startDate || "—"}</td>
                        <td style={{ whiteSpace: "nowrap" }}>{r.targetDate || "—"}</td>
                        <td className="st">
                          <span className={`nxbg-tone ${r.error ? "crit" : "ok"}`}>{r.error ?? "พร้อมนำเข้า"}</span>
                        </td>
                      </tr>
                    ))}
                    {shown.length === 0 && (
                      <tr><td colSpan={7}><p className="nxbg-empty">{summary.total === 0 ? "ไฟล์นี้ไม่มีแถวข้อมูล" : "ไม่มีแถวในกลุ่มนี้"}</p></td></tr>
                    )}
                  </tbody>
                </table>
              </div>
              <div className="nxim-dock">
                <span>เฉพาะแถวที่ “พร้อมนำเข้า” เท่านั้นที่จะถูกบันทึก · แถวที่มีปัญหาจะถูกข้ามไป แก้ไฟล์แล้วนำเข้าใหม่ได้</span>
                <span>
                  <button type="button" className="nxbg-btn" onClick={reset} disabled={pending}>ยกเลิก</button>
                  <button type="button" className="nxbg-btn solid" onClick={doImport} disabled={pending || summary.ok === 0} aria-busy={pending}>
                    {pending ? "กำลังนำเข้า…" : `นำเข้า ${summary.ok} กิจกรรม`}
                  </button>
                </span>
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
