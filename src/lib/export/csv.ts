/**
 * Export helper กลาง — CSV (UTF-8 BOM ให้ Excel เปิดภาษาไทยไม่เพี้ยน)
 * แทนโค้ด CSV/anchor-download ที่เคยเขียนซ้ำในหลายไฟล์ ให้ทุกหน้าออกไฟล์รูปแบบเดียวกัน
 */

export type Cell = string | number | null | undefined;

/** trigger ดาวน์โหลด Blob เป็นไฟล์ (ใช้ร่วมกับ CSV/PDF) */
export function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/** กันงานค้าง: ถ้า promise ไม่เสร็จภายใน ms → reject (ไม่ให้ปุ่มหมุนค้างตลอดไป) */
export function withTimeout<T>(p: Promise<T>, ms = 30000, label = "สร้าง PDF"): Promise<T> {
  return Promise.race([
    p,
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(new Error(`${label} นานเกินไป (เกิน ${Math.round(ms / 1000)} วินาที) — ลองลดจำนวนรายการหรือรีเฟรชหน้า`)), ms)
    ),
  ]);
}

/** เปิดกล่องพิมพ์ของไฟล์ PDF (blob) โดยตรง — ให้ "พิมพ์" ได้เอกสารหน้าตาเดียวกับที่ดาวน์โหลด
 *  ใช้ iframe ซ่อน + print() (Chromium/Edge) และ fallback เปิดแท็บใหม่ถ้าพิมพ์ไม่ได้ */
export function printPdfBlob(blob: Blob) {
  const url = URL.createObjectURL(blob);
  const prev = document.getElementById("__pdf_print_frame__");
  if (prev) prev.remove();
  const iframe = document.createElement("iframe");
  iframe.id = "__pdf_print_frame__";
  iframe.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden;";
  let printed = false;
  const doPrint = () => {
    if (printed) return;
    printed = true;
    try {
      const win = iframe.contentWindow;
      if (!win) throw new Error("no frame window");
      win.focus();
      win.print();
    } catch {
      window.open(url, "_blank"); // fallback: เปิดแท็บ PDF ให้กด Ctrl+P
    }
  };
  iframe.onload = () => setTimeout(doPrint, 400);
  document.body.appendChild(iframe);
  iframe.src = url;
  // เผื่อ onload ไม่ยิง (บางเบราว์เซอร์กับ blob PDF) → บังคับพิมพ์หลัง 1.5 วิ
  setTimeout(doPrint, 1500);
  // เก็บ url ไว้จนพ้นการพิมพ์ (revoke เร็วไปทำให้บางเบราว์เซอร์พิมพ์ไม่ออก)
  setTimeout(() => URL.revokeObjectURL(url), 120000);
}

/** กัน CSV/formula injection — ข้อความที่ขึ้นต้นด้วย = + - @ tab หรือ CR จะถูก Excel ตีเป็นสูตร (เช่น =HYPERLINK
 *  ที่ส่งข้อมูลออก) ข้อมูลบางคอลัมน์มาจากฟอร์มสาธารณะได้ จึงเติม ' นำหน้าให้เป็นข้อความเสมอ · ตัวเลขจริงไม่แตะ */
export function csvSafe(v: Cell): string {
  if (typeof v === "number") return String(v);
  const s = String(v ?? "");
  return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
}

const esc = (v: Cell) => `"${csvSafe(v).replace(/"/g, '""')}"`;

/** ดาวน์โหลดตารางเป็น CSV */
export function downloadCsv(filename: string, headers: string[], rows: Cell[][]) {
  const csv = [headers, ...rows].map((r) => r.map(esc).join(",")).join("\r\n");
  const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8;" });
  triggerDownload(blob, filename.endsWith(".csv") ? filename : `${filename}.csv`);
}
