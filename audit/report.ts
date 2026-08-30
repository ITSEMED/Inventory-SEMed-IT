import type { DiscoveredRoute } from "./routes";

export type PageResult = {
  urlPath: string;
  filePath: string;
  viewports: {
    viewport: string;
    navError: string | null;
    hOverflow: boolean;
    /** px ที่เนื้อหากว้างเกินกล่อง overflow-x:hidden แล้วถูกตัดหายไป (ผู้ใช้เลื่อนไปดูไม่ได้) */
    clippedPx: number;
    /** กล่องที่ตัดเนื้อหาหาย เรียงจากหนักสุด — ไว้ชี้เป้าว่าต้องไปแก้ที่คอมโพเนนต์ไหน */
    clippedEls: string[];
    overflowingEls: string[];
    touchTargetViolations: string[];
    axeViolations: { id: string; impact: string; help: string; nodes: number }[];
    consoleErrors: string[];
    screenshot: string;
  }[];
};

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function hasIssue(v: PageResult["viewports"][number]): boolean {
  return !!v.navError || v.hOverflow || v.clippedPx > 1 || v.overflowingEls.length > 0 || v.touchTargetViolations.length > 0 ||
    v.consoleErrors.length > 0 || v.axeViolations.some((a) => a.impact === "critical" || a.impact === "serious");
}

/** รายงาน HTML แบบไฟล์เดียวจบ — เปิดในเบราว์เซอร์ได้เลยไม่ต้องรันเซิร์ฟเวอร์ */
export function renderReport(results: PageResult[], dynamicRoutes: DiscoveredRoute[], baseUrl: string): string {
  const rows = results.map((r) => {
    const cells = r.viewports.map((v) => {
      const bad = hasIssue(v);
      const details: string[] = [];
      if (v.navError) details.push(`โหลดไม่สำเร็จ: ${esc(v.navError)}`);
      if (v.hOverflow) details.push("มี horizontal scroll");
      if (v.clippedPx > 1) details.push(`<b>เนื้อหาโดนตัดหาย ${v.clippedPx}px</b> (กว้างเกินกล่องที่ overflow-x:hidden — เลื่อนไปดูไม่ได้)<br>${(v.clippedEls ?? []).map(esc).join("<br>")}`);
      if (v.overflowingEls.length) details.push(`element ล้นจอ ${v.overflowingEls.length} จุด: ${v.overflowingEls.slice(0, 5).map(esc).join(" · ")}`);
      if (v.touchTargetViolations.length) details.push(`ปุ่มเล็กกว่า 44px ${v.touchTargetViolations.length} จุด: ${v.touchTargetViolations.slice(0, 5).map(esc).join(" · ")}`);
      const critAxe = v.axeViolations.filter((a) => a.impact === "critical" || a.impact === "serious");
      if (critAxe.length) details.push(`a11y (${critAxe.map((a) => `${a.id}[${a.impact}]×${a.nodes}`).join(", ")})`);
      if (v.consoleErrors.length) details.push(`console error ${v.consoleErrors.length} ครั้ง: ${v.consoleErrors.slice(0, 2).map(esc).join(" · ")}`);
      return `<td class="${bad ? "bad" : "ok"}">
        <div class="vp-label">${v.viewport}px</div>
        ${bad ? `<ul>${details.map((d) => `<li>${d}</li>`).join("")}</ul>` : "✓"}
        <a href="${esc(v.screenshot)}" target="_blank" class="shot-link">screenshot</a>
      </td>`;
    }).join("");
    const rowBad = r.viewports.some(hasIssue);
    return `<tr class="${rowBad ? "row-bad" : ""}"><td class="route-cell"><code>${esc(r.urlPath)}</code><div class="file">${esc(r.filePath)}</div></td>${cells}</tr>`;
  }).join("\n");

  const dynamicList = dynamicRoutes.map((r) => `<li><code>${esc(r.urlPath)}</code></li>`).join("");

  return `<!doctype html>
<html lang="th"><head><meta charset="utf-8">
<title>UI Audit Report</title>
<style>
  body { font-family: system-ui, sans-serif; margin: 24px; background: #0b0d14; color: #e6e8ef; }
  h1 { font-size: 18px; }
  .meta { color: #9aa0b4; font-size: 13px; margin-bottom: 16px; }
  table { border-collapse: collapse; width: 100%; font-size: 12px; }
  th, td { border: 1px solid #2a2e3d; padding: 6px 8px; vertical-align: top; }
  th { background: #161925; position: sticky; top: 0; }
  .route-cell code { font-size: 12px; }
  .route-cell .file { color: #5c6178; font-size: 10px; margin-top: 2px; }
  td.ok { color: #4ade80; text-align: center; }
  td.bad { background: rgba(239,68,68,0.08); }
  .row-bad .route-cell { border-left: 3px solid #ef4444; }
  ul { margin: 4px 0 0; padding-left: 16px; }
  li { margin-bottom: 2px; }
  .vp-label { font-weight: 600; color: #9aa0b4; font-size: 10px; }
  .shot-link { display: block; margin-top: 4px; font-size: 10px; color: #4f7cff; }
  .dynamic-note { margin-top: 24px; font-size: 12px; color: #9aa0b4; }
</style></head>
<body>
  <h1>UI Audit Report</h1>
  <p class="meta">Base URL: ${esc(baseUrl)} · สร้างเมื่อ ${new Date().toLocaleString("th-TH")} · ${results.length} หน้า</p>
  <table>
    <thead><tr><th>หน้า</th>${(results[0]?.viewports ?? []).map((v) => `<th>${esc(v.viewport)}px</th>`).join("")}</tr></thead>
    <tbody>${rows}</tbody>
  </table>
  <div class="dynamic-note">
    <p><strong>ข้ามไป ${dynamicRoutes.length} หน้า (dynamic route — ต้องมี seed id ถึงจะเข้าได้จริง ไม่นับว่าผ่าน):</strong></p>
    <ul>${dynamicList}</ul>
  </div>
</body></html>`;
}
