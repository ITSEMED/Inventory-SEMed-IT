/**
 * นำเข้าผล KPI ปี 2569 ที่กรอกไว้ในไฟล์ Excel เดิม (FM-MR-16-1) เข้าระบบ — **ใช้ครั้งเดียว**
 *
 *   npx tsx scripts/import-kpi-2569.ts <path ไฟล์ .xls>            ตรวจอย่างเดียว
 *   npx tsx scripts/import-kpi-2569.ts <path ไฟล์ .xls> --apply    เขียนจริง
 *
 * ทำไมต้องนำเข้า: ผู้ใช้ต้องกรอก KPI ย้อนหลังทั้งปี 2569 อยู่แล้ว การดึงเดือนที่กรอกไว้แล้ว
 * (ม.ค.-มี.ค.) เข้ามาก่อน ทำให้ (1) ไม่ต้องพิมพ์ซ้ำ (2) มีตัวเลขจริงไว้กระทบยอดว่าสูตรที่เขียนถูก
 *
 * เข้าเฉพาะ KPI **ชุดเก่า** เท่านั้น (key ขึ้นต้น legacy_) เพราะ ม.ค.-ส.ค. ยังใช้เกณฑ์เดิม
 * ชุดใหม่เริ่ม ก.ย. 2569 — ห้ามเอาตัวเลขเกณฑ์เก่าไปใส่ช่องของเกณฑ์ใหม่
 *
 * sheet "การจัดทำองค์ความรู้" ถูกข้ามโดยตั้งใจ — ว่างเปล่าทั้งใบและผู้ใช้ยืนยันว่าไม่ใช่ KPI ของแผนก
 */
import * as XLSX from "xlsx";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const [, , filePath, ...flags] = process.argv;
const APPLY = flags.includes("--apply");
/**
 * เดือนสุดท้ายที่ "กรอกจริง" ในไฟล์ — ค่าเริ่มต้น 3 (ม.ค.-มี.ค. 2569 คือทั้งหมดที่รายงานไปแล้ว)
 * จำเป็นเพราะบาง sheet มีเซลล์สูตรที่ให้ผลเป็น 0 ในเดือนที่ยังไม่ได้กรอก ถ้าดึงเข้ามาด้วยจะกลาย
 * เป็น "รายงานว่าทำได้ 0" ทั้งที่ความจริงคือ "ยังไม่ได้กรอก" ซึ่งเป็นคนละเรื่องกันโดยสิ้นเชิง
 */
const THROUGH_MONTH = Number(flags.find((f) => f.startsWith("--through-month="))?.split("=")[1] ?? 3);

if (!filePath) {
  console.error("ระบุ path ของไฟล์ .xls ด้วย เช่น: npx tsx scripts/import-kpi-2569.ts \"D:/Download2/FM-MR-16-1 ....xls\"");
  process.exit(1);
}

const YEAR = 2026; // ปี ค.ศ. ที่ตรงกับ พ.ศ. 2569 (ฟอร์มใช้ปีปฏิทิน ม.ค.-ธ.ค.)

/** sheet ในไฟล์ → key ของ KpiMetric · ลำดับ inputKeys ต้องตรงกับลำดับคอลัมน์บนกระดาษ */
const SHEET_MAP: { sheet: string; metricKey: string; inputKeys: string[] }[] = [
  { sheet: "แนะนำการใช้ระบบ", metricKey: "legacy_onboarding", inputKeys: ["guided", "total"] },
  { sheet: "การแก้ปัญหาเบื้องต้น", metricKey: "legacy_first_fix", inputKeys: ["done", "total"] },
  { sheet: "การเกิดปัญหาของระบบ", metricKey: "legacy_system_incidents", inputKeys: ["network", "server", "cloud"] },
  { sheet: "การรายงานปัญหา", metricKey: "legacy_problem_report", inputKeys: ["reported", "unreported"] },
  { sheet: "โครงการปรับปรุงพัฒนางาน", metricKey: "legacy_improvement_project", inputKeys: ["proposed", "approved"] },
  { sheet: "การสำรองข้อมูล", metricKey: "legacy_backup", inputKeys: ["total", "success"] },
  { sheet: "การป้องกันความเสี่ยงภายใน", metricKey: "legacy_internal_risk", inputKeys: ["ups", "computers"] },
  {
    sheet: "การป้องกันความเสี่ยงจากภายนอก",
    metricKey: "legacy_external_risk",
    inputKeys: ["pc_required", "pc_installed", "nb_required", "nb_installed", "installed_total"],
  },
  { sheet: "การตรวจจับและป้องกัน", metricKey: "legacy_threat_defense", inputKeys: ["detected", "blocked"] },
];

const TH_MONTHS = [
  "มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน",
  "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม",
];

const norm = (v: unknown) => String(v ?? "").replace(/\s+/g, " ").trim();
const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(String(v).replace(/,/g, "").trim());
  return Number.isFinite(n) ? n : null;
};

async function main() {
  const wb = XLSX.readFile(filePath);
  let entryCount = 0;
  let noteCount = 0;
  const warnings: string[] = [];

  for (const map of SHEET_MAP) {
    const ws = wb.Sheets[map.sheet];
    if (!ws) {
      warnings.push(`ไม่พบ sheet "${map.sheet}" ในไฟล์`);
      continue;
    }
    const metric = await prisma.kpiMetric.findUnique({
      where: { key: map.metricKey },
      include: { inputs: true },
    });
    if (!metric) {
      warnings.push(`ยังไม่มี KPI "${map.metricKey}" ในระบบ — รัน prisma/seed-kpi.ts --apply ก่อน`);
      continue;
    }

    const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, blankrows: true, defval: null });
    const subHeader = (rows[7] ?? []) as unknown[];
    const header = (rows[6] ?? []) as unknown[];

    // คอลัมน์บันทึกฝั่งขวา — หาโดยชื่อหัวตาราง ไม่ล็อกตำแหน่งตายตัว เพราะแต่ละ sheet เยื้องไม่เท่ากัน
    const findCol = (labels: string[], from: unknown[]) =>
      from.findIndex((c) => labels.some((l) => norm(c) === l));
    const causeCol = findCol(["สาเหตุ KPI ไม่ถึงเป้าหมาย"], header);
    const ownerCol = findCol(["ผู้รับผิดชอบ"], subHeader);
    const actionCol = findCol(["การปรับปรุงแก้ไข"], subHeader);
    const statusCol = findCol(["สถานะการแก้ไข", "สถานะการปรับปรุงแก้ไข"], subHeader);

    console.log(`\n=== ${map.sheet} → ${map.metricKey} ===`);

    // เตือนถ้าชื่อคอลัมน์บนกระดาษไม่ตรงกับ label ที่ seed ไว้ (สะกดต่าง = อาจแม็ปผิดช่อง)
    map.inputKeys.forEach((key, i) => {
      const paper = norm(subHeader[i + 1]);
      const seeded = norm(metric.inputs.find((x) => x.key === key)?.label);
      const loose = (s: string) => s.replace(/\s/g, "");
      if (paper && seeded && loose(paper) !== loose(seeded)) {
        warnings.push(`${map.sheet}: คอลัมน์ ${i + 1} บนกระดาษคือ "${paper}" แต่ในระบบคือ "${seeded}" (ตรวจว่าแม็ปถูกช่อง)`);
      }
    });

    for (let m = 1; m <= 12; m++) {
      const row = (rows[7 + m] ?? []) as unknown[];
      if (m > THROUGH_MONTH) continue; // เดือนที่ยังไม่ได้กรอกจริง — ดู THROUGH_MONTH ว่าทำไม
      if (norm(row[0]) !== TH_MONTHS[m - 1]) continue; // แถวไม่ตรงเดือน = ข้าม ไม่เดา

      const values = map.inputKeys.map((key, i) => ({ key, value: num(row[i + 1]) }));
      const filled = values.filter((v) => v.value !== null);

      const rootCause = causeCol >= 0 ? norm(row[causeCol]) : "";
      const owner = ownerCol >= 0 ? norm(row[ownerCol]) : "";
      const action = actionCol >= 0 ? norm(row[actionCol]) : "";
      const fixStatus = statusCol >= 0 ? norm(row[statusCol]) : "";
      const hasNote = Boolean(rootCause || owner || action || fixStatus);

      if (filled.length === 0 && !hasNote) continue;

      console.log(
        `  ${TH_MONTHS[m - 1]}: ` +
          filled.map((v) => `${v.key}=${v.value}`).join(" ") +
          (rootCause ? ` · สาเหตุ: ${rootCause.slice(0, 40)}${rootCause.length > 40 ? "…" : ""}` : "") +
          (owner ? ` · ผู้รับผิดชอบ: ${owner}` : "")
      );

      if (!APPLY) {
        entryCount += filled.length;
        if (hasNote) noteCount++;
        continue;
      }

      for (const v of filled) {
        await prisma.kpiEntry.upsert({
          where: {
            metricId_periodYear_periodMonth_inputKey: {
              metricId: metric.id,
              periodYear: YEAR,
              periodMonth: m,
              inputKey: v.key,
            },
          },
          create: {
            metricId: metric.id,
            periodYear: YEAR,
            periodMonth: m,
            inputKey: v.key,
            valueNum: v.value!,
            updatedByEmail: "import:FM-MR-16-1",
          },
          update: { valueNum: v.value!, updatedByEmail: "import:FM-MR-16-1" },
        });
        entryCount++;
      }

      if (hasNote) {
        await prisma.kpiPeriodNote.upsert({
          where: {
            metricId_periodYear_periodMonth: { metricId: metric.id, periodYear: YEAR, periodMonth: m },
          },
          create: {
            metricId: metric.id,
            periodYear: YEAR,
            periodMonth: m,
            rootCause: rootCause || null,
            correctiveAction: action || null,
            owner: owner || null,
            fixStatus: fixStatus || null,
            updatedByEmail: "import:FM-MR-16-1",
          },
          update: {
            rootCause: rootCause || null,
            correctiveAction: action || null,
            owner: owner || null,
            fixStatus: fixStatus || null,
          },
        });
        noteCount++;
      }
    }
  }

  console.log("");
  if (warnings.length) {
    console.log("⚠ ข้อควรตรวจ:");
    for (const w of warnings) console.log("  - " + w);
    console.log("");
  }
  console.log(`สรุป: ค่าดิบ ${entryCount} ช่อง · บันทึกวิเคราะห์ ${noteCount} งวด`);
  if (!APPLY) console.log("(โหมดตรวจอย่างเดียว — ใส่ --apply เพื่อเขียนจริง)");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
