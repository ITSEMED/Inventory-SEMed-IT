// One-off: สร้างสัญญา 2 ฉบับผูกกับ vendor 17 (บริษัท ซีเคียวร์ เซอร์ฟ จำกัด / SecureServe) สำหรับ
// Sangfor Athena EPP (SoftwareLicense id=1) และ Microsoft 365 Basic+Standard (id=2, id=3) แล้วผูก
// SoftwareLicense.contractId กลับไปหาสัญญาที่สร้าง — เลขที่ PO/สัญญาจริงจาก vendor ยังไม่มี ผู้ใช้จะ
// กรอกเพิ่มเองทีหลังผ่านช่อง "หมายเหตุ" ในหน้า /vendors/17?tab=contracts (contractNo ภายในระบบ
// ออกอัตโนมัติเสมอ ไม่มีช่องให้กรอกเลขที่ vendor อยู่แล้ว)
import { PrismaClient } from "@prisma/client";
import { nextContractNo, parseContractRunning } from "../src/lib/utils/contract-no";

const prisma = new PrismaClient();

async function createContract(opts: {
  title: string; vendorId: number; value: number; billingCycle: string;
  startDate: Date; endDate: Date;
}) {
  const buddhistYear = opts.startDate.getFullYear() + 543;
  const latest = await prisma.contract.findFirst({
    where: { contractNo: { startsWith: `CT-${buddhistYear}-` } },
    orderBy: { contractNo: "desc" },
    select: { contractNo: true },
  });
  const lastRunning = latest ? parseContractRunning(latest.contractNo, buddhistYear) : 0;
  const contractNo = nextContractNo(opts.startDate.getFullYear(), lastRunning);
  return prisma.contract.create({
    data: {
      contractNo, title: opts.title, kind: "support",
      vendorId: opts.vendorId, value: opts.value, billingCycle: opts.billingCycle,
      startDate: opts.startDate, endDate: opts.endDate, autoRenew: false,
      createdByEmail: "itsemed@semed.co.th",
    },
  });
}

async function main() {
  const vendor = await prisma.vendor.findUnique({ where: { id: 17 } });
  if (!vendor) throw new Error("ไม่พบ vendor 17");

  const sangfor = await createContract({
    title: "Sangfor Athena EPP — สนับสนุน/ต่ออายุลิขสิทธิ์รายปี",
    vendorId: 17, value: 102000, billingCycle: "รายปี",
    startDate: new Date("2026-04-15"), endDate: new Date("2027-04-04"),
  });
  await prisma.softwareLicense.update({ where: { id: 1 }, data: { contractId: sangfor.id } });
  console.log(`สร้างสัญญา ${sangfor.contractNo} (Sangfor Athena EPP) แล้ว ผูก license id=1`);

  const m365 = await createContract({
    title: "Microsoft 365 (Business Basic + Standard) — สนับสนุน/ต่ออายุลิขสิทธิ์รายปี",
    vendorId: 17, value: 126690 + 58650, billingCycle: "รายปี",
    startDate: new Date("2026-04-03"), endDate: new Date("2027-04-02"),
  });
  await prisma.softwareLicense.update({ where: { id: 2 }, data: { contractId: m365.id } });
  await prisma.softwareLicense.update({ where: { id: 3 }, data: { contractId: m365.id } });
  console.log(`สร้างสัญญา ${m365.contractNo} (Microsoft 365) แล้ว ผูก license id=2,3`);
}

main().finally(() => prisma.$disconnect());
