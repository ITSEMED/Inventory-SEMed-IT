import "server-only";
import { prisma } from "@/lib/prisma";
import { nextUsernameCandidate, generateTempPassword } from "@/lib/m365-plan";
import { isGraphConfigured, createGraphUser, findGraphUserByUpn } from "@/lib/microsoft-graph";
import { logAudit } from "@/lib/actions/audit";

/** ลองชื่อผู้ใช้ได้กี่ครั้งก่อนยอมแพ้ — เกินนี้ให้ IT ตั้งชื่อเองแทนการวนไม่รู้จบ */
const MAX_USERNAME_ATTEMPTS = 5;
/** รหัสระบบของ Microsoft 365 ใน AccessSystemOption — ตรงกับ WRITEBACK_SYSTEM_CODE ใน provisioning-panel.tsx */
const M365_SYSTEM_CODE = "m365";

/** บันทึกข้อความปัญหาไว้ที่งานในเช็คลิสต์ ให้ IT เห็นบนหน้าใบว่าทำไมระบบทำให้ไม่สำเร็จ */
async function noteOnEmailTask(requestId: number, message: string): Promise<void> {
  await prisma.accessProvisionTask.updateMany({
    where: { requestId, writesBackTo: "employee.email", doneAt: null },
    data: { note: message },
  });
}

/**
 * สร้างบัญชี M365 ให้อัตโนมัติเมื่อใบขอสิทธิ์อนุมัติครบ — เรียกจาก applyStepDecision()
 * **หลัง transaction commit แล้วเท่านั้น** (เรียก HTTP ภายนอกใน transaction = ถือ transaction ค้าง)
 *
 * ทำแค่ "สร้างบัญชี" ไม่ผูก license เพราะฟอร์มสาธารณะไม่มีช่องให้เลือก Basic/Standard —
 * IT มาเลือกทีหลังในหน้าใบคำขอ (ดู assignM365License ใน actions/m365.ts)
 *
 * **ห้าม throw ทุกกรณี** — ล้มเหลวต้องไม่ทำให้การอนุมัติที่ commit ไปแล้วดูเหมือนพัง
 * ปล่อยให้งานในเช็คลิสต์ค้างเป็น manual ตามเดิม พร้อมข้อความบอกเหตุผล
 */
export async function autoProvisionM365Account(requestId: number): Promise<void> {
  try {
    if (!isGraphConfigured()) return;

    const req = await prisma.accessRequest.findUnique({
      where: { id: requestId },
      select: {
        id: true, kind: true, firstName: true, lastName: true, employeeId: true,
        systems: { select: { option: { select: { code: true } } } },
        accounts: { select: { phase: true, username: true } },
      },
    });
    if (!req || req.kind !== "grant") return;
    if (!req.systems.some((s) => s.option.code === M365_SYSTEM_CODE)) return;

    // สร้างไปแล้ว (เช่น applyStepDecision ถูกเรียกซ้ำ) → ไม่ทำอะไรอีก
    if (req.accounts.some((a) => a.phase === "issued")) return;

    const requested = req.accounts.find((a) => a.phase === "requested")?.username?.trim();
    if (!requested) {
      await noteOnEmailTask(requestId, "ระบบสร้างบัญชีอัตโนมัติไม่ได้: ใบนี้ไม่ได้ระบุชื่อผู้ใช้ที่ต้องการ");
      return;
    }

    const displayName = `${req.firstName} ${req.lastName}`.trim();
    let created: { id: string; userPrincipalName: string } | null = null;
    let lastError = "";

    for (let attempt = 0; attempt < MAX_USERNAME_ATTEMPTS; attempt++) {
      const upn = nextUsernameCandidate(requested, attempt);
      // เช็คก่อนสร้างทุกครั้ง — ประหยัดการยิงที่รู้ผลอยู่แล้ว และกันสร้างทับบัญชีที่มีอยู่จริง
      if (await findGraphUserByUpn(upn)) { lastError = `ชื่อผู้ใช้ ${upn} ถูกใช้ไปแล้ว`; continue; }

      // รหัสผ่านตอนสร้าง = สุ่มแล้วทิ้งทันที ไม่แสดง ไม่เก็บ ไม่ส่งกลับไปไหน — ไม่มีใครรู้จึงใช้ล็อกอิน
      // ไม่ได้ IT จะกด "ออกรหัสผ่านใหม่" ในหน้าใบคำขอตอนพร้อมส่งมอบจริง
      const r = await createGraphUser({ displayName, userPrincipalName: upn, password: generateTempPassword() });
      if (r.ok) { created = { id: r.id, userPrincipalName: r.userPrincipalName }; break; }
      lastError = r.error;
      if (!r.usernameTaken) break; // error อื่นลองชื่อใหม่ก็ไม่ช่วย
    }

    if (!created) {
      await noteOnEmailTask(requestId, `ระบบสร้างบัญชี M365 อัตโนมัติไม่สำเร็จ: ${lastError} — กรุณาสร้างเองแล้วติ๊กรายการนี้`);
      return;
    }

    await prisma.$transaction(async (tx) => {
      // เช็คซ้ำอีกครั้งในทรานแซกชันนี้เอง — เผื่อมีการเรียกฟังก์ชันนี้ซ้อนกันพร้อมกัน (เช่น
      // applyStepDecision ถูกเรียกซ้ำ) แล้วทั้งสองรอบผ่านเช็คแรกไปแล้วก่อนจะมาถึงจุดนี้ ระหว่างนั้น
      // อาจมีบัญชี M365 ถูกสร้างซ้ำที่ Graph ไปแล้วจริง (แก้ตรงนั้นไม่ได้แล้ว ต้องมี distributed lock
      // ก่อนเรียก Graph ถึงจะปิดช่องได้เต็มที่ ซึ่งเกินสโคปตอนนี้) แต่อย่างน้อยกันไม่ให้ DB มี 2 แถวซ้ำ
      const already = await tx.accessRequestAccount.findFirst({
        where: { requestId, phase: "issued" },
        select: { id: true },
      });
      if (already) return;

      await tx.accessRequestAccount.create({
        data: {
          requestId,
          phase: "issued",
          lineNo: 1,
          systemLabel: "Microsoft 365",
          username: created!.userPrincipalName,
          // passwordEnc ต้องเป็น null เสมอ — ระบบไม่เก็บรหัสผ่าน (ตกลงไว้ 2569-08-23)
          mustChangeOnFirstLogin: true,
        },
      });
      if (req.employeeId) {
        await tx.employee.update({ where: { id: req.employeeId }, data: { email: created!.userPrincipalName } });
      }
      // ติ๊กงาน "อีเมล" ให้เอง — เขียนตรงผ่าน Prisma ไม่ผ่าน toggleProvisionTask() เพราะฟังก์ชันนั้น
      // ต้องมี session ที่มี cap access:provision ซึ่งเส้นทางอัตโนมัตินี้ไม่มี (อนุมัติผ่านลิงก์ LINE)
      await tx.accessProvisionTask.updateMany({
        where: { requestId, writesBackTo: "employee.email", doneAt: null },
        data: { doneAt: new Date(), doneByEmail: null, note: "ระบบสร้างบัญชีให้อัตโนมัติ" },
      });
    });

    await logAudit({
      entity: "access_request", entityId: requestId, action: "update",
      summary: `สร้างบัญชี Microsoft 365 อัตโนมัติ: ${created.userPrincipalName}`,
    });
  } catch (e) {
    // ห้ามให้หลุดออกไปทำให้ applyStepDecision ล้ม — การอนุมัติ commit ไปแล้ว
    await noteOnEmailTask(requestId, `ระบบสร้างบัญชี M365 อัตโนมัติไม่สำเร็จ: ${(e as Error).message}`).catch(() => {});
  }
}
