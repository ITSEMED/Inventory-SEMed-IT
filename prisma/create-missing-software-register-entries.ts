/**
 * เพิ่ม 4 รายการทะเบียนซอฟต์แวร์ที่พบในเอกสารสแกน (แบบฟอร์ม FM-IT-12) แต่ไม่เคยถูกนำเข้าระบบเลย
 * (เจอระหว่างไล่จับคู่หน้าสแกนกับทะเบียนในระบบ 2569-09-01 — ดู attach-software-register-scans.ts)
 * เลขทะเบียนบนกระดาษของทั้ง 4 รายการชนกับเลขที่ระบบใช้ไปแล้ว (INT-APP-2568-0001/0002,
 * EXT-UTL-2568-0002/0003) — ให้ระบบออกเลขทะเบียนใหม่ตามลำดับจริงแทนแทนการใช้เลขบนกระดาษ
 * ทำครั้งเดียว ไม่ idempotent (รันซ้ำจะสร้างซ้ำ)
 *   tsx prisma/create-missing-software-register-entries.ts
 */
import { PrismaClient, Prisma } from "@prisma/client";
import fs from "fs";

function loadEnv(file: string) {
  try {
    for (const line of fs.readFileSync(file, "utf8").split("\n")) {
      const m = line.match(/^\s*([\w.]+)\s*=\s*(.*)\s*$/);
      if (m && !process.env[m[1]]) {
        let v = m[2].trim();
        if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
        process.env[m[1]] = v;
      }
    }
  } catch { /* ไม่มีไฟล์ก็ข้าม */ }
}
loadEnv(".env");
loadEnv(".env.local");

const BUCKET = "asset-media";
const UPLOADER_EMAIL = "itsemed@semed.co.th";
const PAGES_DIR = "C:/Users/IT/AppData/Local/Temp/claude/c--Users-IT-Documents-GitHub-Inventory-SEMed-IT/6ea177f8-0269-4161-b699-d52cb1a28d37/scratchpad/neworphans";

const prisma = new PrismaClient({
  log: ["error"],
  datasources: { db: { url: process.env.DIRECT_URL ?? process.env.DATABASE_URL } },
});

type TypeCode = "internal" | "external";
type CategoryCode = "APP" | "UTL" | "SYS";
const TYPE_PREFIX: Record<TypeCode, string> = { internal: "INT", external: "EXT" };

function nextRegNo(type: TypeCode, category: CategoryCode, buddhistYear: number, lastRunning: number) {
  return `${TYPE_PREFIX[type]}-${category}-${buddhistYear}-${String(lastRunning + 1).padStart(4, "0")}`;
}
function parseRunning(regNo: string, type: TypeCode, category: CategoryCode, buddhistYear: number): number {
  const m = regNo.match(/^([A-Z]+)-([A-Z]+)-(\d{4})-(\d{4})$/);
  if (!m || m[1] !== TYPE_PREFIX[type] || m[2] !== category || Number(m[3]) !== buddhistYear) return 0;
  return Number(m[4]);
}

type NewEntry = {
  page: number;
  type: TypeCode;
  category: CategoryCode;
  name: string;
  description: string;
  licenseType: string;
  installedDate: Date;
  installedDateApprox: boolean;
  expiryDate: Date | null;
  isPerpetual: boolean;
  departmentIds: number[];
  notes: string;
};

const ENTRIES: NewEntry[] = [
  {
    page: 14,
    type: "internal", category: "APP",
    name: "Semedcheckup (Alien)",
    description: "โปรแกรมสำหรับลงทะเบียนตรวจแรงงานต่างด้าว",
    licenseType: "ภายใน",
    installedDate: new Date(Date.UTC(2025, 0, 1)),
    installedDateApprox: true,
    expiryDate: null,
    isPerpetual: true,
    departmentIds: [31, 41, 83, 14, 38, 51, 27],
    notes: "นำเข้าจากเอกสารสแกน FM-IT-12 (แบบฟอร์มลงวันที่ 6 พ.ค. 2568) — เลขทะเบียนบนกระดาษเขียนว่า INT-APP-2568-0001 แต่เลขนี้ถูกใช้กับ \"SEMed Checkup\" ในระบบไปแล้ว จึงออกเลขทะเบียนใหม่ให้แทน ดูไฟล์แนบเอกสารต้นฉบับด้านล่าง",
  },
  {
    page: 16,
    type: "internal", category: "APP",
    name: "Semed Parttime",
    description: "โปรแกรมสำหรับบริหารเจ้าหน้าที่พาร์ทไทม์",
    licenseType: "ภายใน",
    installedDate: new Date(Date.UTC(2025, 0, 1)),
    installedDateApprox: true,
    expiryDate: null,
    isPerpetual: true,
    departmentIds: [14, 2, 52],
    notes: "นำเข้าจากเอกสารสแกน FM-IT-12 (แบบฟอร์มลงวันที่ 6 พ.ค. 2568) — เลขทะเบียนบนกระดาษเขียนว่า INT-APP-2568-0002 แต่เลขนี้ถูกใช้กับ \"SEMed Event Check-in\" ในระบบไปแล้ว จึงออกเลขทะเบียนใหม่ให้แทน ดูไฟล์แนบเอกสารต้นฉบับด้านล่าง",
  },
  {
    page: 18,
    type: "external", category: "UTL",
    name: "Sophos Mobile Management",
    description: "โปรแกรมควบคุมและติดตามอุปกรณ์เคลื่อนที่ Mobile / Tablet",
    licenseType: "ลิขสิทธิ์รายปี",
    installedDate: new Date(Date.UTC(2025, 0, 1)),
    installedDateApprox: true,
    expiryDate: new Date(Date.UTC(2026, 3, 29)),
    isPerpetual: false,
    departmentIds: [14],
    notes: "นำเข้าจากเอกสารสแกน FM-IT-12 (แบบฟอร์มลงวันที่ 24 ต.ค. 2568) — เลขทะเบียนบนกระดาษเขียนว่า EXT-UTL-2568-0003 (เลขไม่ต่อเนื่องกับที่มีในระบบ) จึงออกเลขทะเบียนใหม่ให้แทน ดูไฟล์แนบเอกสารต้นฉบับด้านล่าง",
  },
  {
    page: 148,
    type: "external", category: "UTL",
    name: "Sangfor Endpoint Secure",
    description: "โปรแกรมแอนตี้ไวรัส",
    licenseType: "ลิขสิทธิ์รายปี",
    installedDate: new Date(Date.UTC(2025, 0, 1)),
    installedDateApprox: true,
    expiryDate: new Date(Date.UTC(2026, 3, 4)),
    isPerpetual: false,
    departmentIds: [4, 13, 14, 16, 22, 24, 27, 30, 31, 38, 41, 51, 59, 83],
    notes: "นำเข้าจากเอกสารสแกน FM-IT-12 (แบบฟอร์มลงวันที่ 6 พ.ค. 2568) — เลขทะเบียนบนกระดาษเขียนว่า EXT-UTL-2568-0002 (เลขไม่ต่อเนื่องกับที่มีในระบบ) จึงออกเลขทะเบียนใหม่ให้แทน แผนกที่ใช้อ้างอิงจากรายการแอนตี้ไวรัสตัวก่อน (Xcitium) เพราะกระดาษระบุแค่ \"ทุกแผนก\" ดูไฟล์แนบเอกสารต้นฉบับด้านล่าง",
  },
];

async function uploadPng(path: string, buffer: Buffer): Promise<string | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
  const res = await fetch(`${url}/storage/v1/object/${BUCKET}/${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "image/png", "x-upsert": "true" },
    body: new Uint8Array(buffer),
  });
  return res.ok ? null : `${res.status} ${await res.text()}`;
}

async function main() {
  for (const e of ENTRIES) {
    const buddhistYear = new Date().getFullYear() + 543;
    let created: { id: number; registrationNo: string } | undefined;
    for (let attempt = 0; ; attempt++) {
      try {
        const latest = await prisma.softwareRegisterEntry.findFirst({
          where: { type: e.type, category: e.category, registrationNo: { startsWith: `${TYPE_PREFIX[e.type]}-${e.category}-${buddhistYear}-` } },
          orderBy: { registrationNo: "desc" },
          select: { registrationNo: true },
        });
        const lastRunning = latest ? parseRunning(latest.registrationNo, e.type, e.category, buddhistYear) : 0;
        const registrationNo = nextRegNo(e.type, e.category, buddhistYear, lastRunning);

        created = await prisma.$transaction(async (tx) => {
          const c = await tx.softwareRegisterEntry.create({
            data: {
              registrationNo, type: e.type, category: e.category, name: e.name,
              description: e.description, licenseType: e.licenseType,
              installedDate: e.installedDate, installedDateApprox: e.installedDateApprox,
              expiryDate: e.expiryDate, isPerpetual: e.isPerpetual,
              notes: e.notes,
            },
            select: { id: true, registrationNo: true },
          });
          if (e.departmentIds.length) {
            await tx.softwareRegisterDepartment.createMany({
              data: Array.from(new Set(e.departmentIds)).map((departmentId) => ({ entryId: c.id, departmentId })),
            });
          }
          return c;
        });
        break;
      } catch (err) {
        const target = err instanceof Prisma.PrismaClientKnownRequestError ? err.meta?.target : undefined;
        const targetsRegNo = Array.isArray(target) ? target.includes("registration_no") : typeof target === "string" && target.includes("registration_no");
        const dup = err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002" && targetsRegNo;
        if (dup && attempt < 4) continue;
        throw err;
      }
    }

    await prisma.auditLog.create({
      data: {
        entity: "software_register_entry", entityId: created!.id, entityRef: created!.registrationNo,
        action: "create",
        summary: `เพิ่มทะเบียนซอฟต์แวร์ ${created!.registrationNo} — ${e.name} (นำเข้าจากเอกสารสแกนที่เพิ่งพบ ไม่เคยอยู่ในระบบมาก่อน)`,
        byEmail: UPLOADER_EMAIL,
      },
    });

    const localPath = `${PAGES_DIR}/full_${String(e.page).padStart(3, "0")}.png`;
    const buffer = fs.readFileSync(localPath);
    const storagePath = `software-register/${created!.id}/attachments/${Date.now()}-page${e.page}.png`;
    const err = await uploadPng(storagePath, buffer);
    if (err) {
      console.error(`  ${created!.registrationNo} upload failed:`, err);
    } else {
      await prisma.softwareRegisterAttachment.create({
        data: { entryId: created!.id, filePath: storagePath, fileName: `${created!.registrationNo}-scan.png`, contentType: "image/png", uploadedByEmail: UPLOADER_EMAIL },
      });
    }
    console.log(`สร้างแล้ว: ${created!.registrationNo} — ${e.name}`);
  }
}

main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
