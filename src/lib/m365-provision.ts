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
  // ประกาศไว้นอก try ชั้นในให้ catch ชั้นนอกมองเห็นได้ — ถ้า throw เกิดขึ้นหลังสร้างบัญชีใน Graph
  // สำเร็จแล้วจริง (เช่น transaction ข้างล่างล้มเพราะ DB connection/pool timeout) catch ชั้นนอก
  // ต้องรู้ว่า "บัญชีมีอยู่จริงแล้ว" เพื่อไม่เขียนข้อความหลอกว่าสร้างไม่สำเร็จ (ดูจุดใช้งานท้ายไฟล์)
  let created: { id: string; userPrincipalName: string } | null = null;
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
      console.error(`[m365-provision] requestId=${requestId} ไม่มีชื่อผู้ใช้ที่ต้องการ (phase=requested)`);
      await noteOnEmailTask(requestId, "ระบบสร้างบัญชีอัตโนมัติไม่ได้: ใบนี้ไม่ได้ระบุชื่อผู้ใช้ที่ต้องการ");
      return;
    }

    const displayName = `${req.firstName} ${req.lastName}`.trim();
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
      const message = `ระบบสร้างบัญชี M365 อัตโนมัติไม่สำเร็จ: ${lastError} — กรุณาสร้างเองแล้วติ๊กรายการนี้`;
      console.error(`[m365-provision] requestId=${requestId} สร้างบัญชีไม่สำเร็จ: ${lastError}`);
      await noteOnEmailTask(requestId, message);
      return;
    }

    // ขั้นตอนนี้ตัวบัญชี M365 มีอยู่จริงใน Graph แล้ว — แถว accessRequestAccount ที่พิสูจน์ว่ามันมีอยู่
    // ต้อง commit เดี่ยว ๆ ห้ามอยู่ทรานแซกชันเดียวกับงานเก็บกวาดอื่นที่ล้มได้ (เช่น employee.email ชน
    // unique constraint) เพราะถ้าล้มแล้วทั้งก้อน rollback บัญชีจริงจะกลายเป็น "มีอยู่ใน Graph แต่ระบบ
    // ไม่รู้จัก" — ไม่มีทาง assign license/ออกรหัสผ่านจากในแอปได้อีกเลย แถมเรียกซ้ำจะไปสร้างบัญชีที่ 2 จริง
    const createdRow = await prisma.$transaction(async (tx) => {
      // เช็คซ้ำอีกครั้งในทรานแซกชันนี้เอง — เผื่อมีการเรียกฟังก์ชันนี้ซ้อนกันพร้อมกัน (เช่น
      // applyStepDecision ถูกเรียกซ้ำ) แล้วทั้งสองรอบผ่านเช็คแรกไปแล้วก่อนจะมาถึงจุดนี้ ระหว่างนั้น
      // อาจมีบัญชี M365 ถูกสร้างซ้ำที่ Graph ไปแล้วจริง (แก้ตรงนั้นไม่ได้แล้ว ต้องมี distributed lock
      // ก่อนเรียก Graph ถึงจะปิดช่องได้เต็มที่ ซึ่งเกินสโคปตอนนี้) แต่อย่างน้อยกันไม่ให้ DB มี 2 แถวซ้ำ
      const already = await tx.accessRequestAccount.findFirst({
        where: { requestId, phase: "issued" },
        select: { id: true },
      });
      if (already) return false;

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
      return true;
    });

    // เราแพ้ให้อีก invocation หนึ่งที่สร้างแถว "issued" ไปก่อนแล้ว — บัญชี created ของเราคือบัญชีที่ 2
    // ที่มีอยู่จริงใน Graph แต่ไม่มีใครในแอปเห็น (M365AccountCard โชว์แค่แถว issued ของผู้ชนะเท่านั้น)
    // ต้องหยุดแค่นี้ ห้าม logAudit/เขียนอีเมลพนักงาน/ติ๊กงานด้วยค่าของบัญชีที่ถูกทิ้งนี้ ไม่งั้นทะเบียน
    // พนักงานจะชี้ไปที่บัญชีที่ไม่มีใครรู้จัก — ปล่อยให้ผู้ชนะเป็นคนจบงานที่เหลือแทน
    // log ไว้ที่นี่เท่านั้น (ไม่เขียน note ผ่าน noteOnEmailTask — จะไปแข่งกับงานที่ผู้ชนะเพิ่งติ๊กเสร็จ)
    // ไม่งั้นบัญชีนี้จะหาไม่เจอที่ไหนเลยแม้แต่ในล็อก กลายเป็นบัญชีส่วนเกินที่ไม่มีทางสืบไปเจอ
    if (!createdRow) {
      console.error(`[m365-provision] requestId=${requestId} แพ้ race — บัญชี ${created.userPrincipalName} ที่สร้างไว้กลายเป็นบัญชีส่วนเกินใน Graph ไม่มีแถวในระบบ ต้องตามลบ/จับคู่เอง`);
      return;
    }

    await logAudit({
      entity: "access_request", entityId: requestId, action: "update",
      summary: `สร้างบัญชี Microsoft 365 อัตโนมัติ: ${created.userPrincipalName}`,
    });

    // ติ๊กงาน "อีเมล" ให้เอง — เขียนตรงผ่าน Prisma ไม่ผ่าน toggleProvisionTask() เพราะฟังก์ชันนั้นต้องมี
    // session ที่มี cap access:provision ซึ่งเส้นทางอัตโนมัตินี้ไม่มี (อนุมัติผ่านลิงก์ LINE)
    //
    // แยกเป็นขั้นตอน best-effort หลัง transaction สร้างบัญชีข้างบนเสร็จแล้วเท่านั้น — Employee.email
    // เป็น @unique ระดับ DB และมีเคสจริงที่ค่าซ้ำได้ (แถวพนักงานที่ soft-delete ไปแล้วยังจองอีเมลเดิม
    // ค้างไว้) ถ้าเขียนล้มตรงนี้ บัญชี M365 ที่สร้างไปแล้วด้านบนต้องยังอยู่ครบ ไม่ rollback ตามไปด้วย —
    // แค่ปล่อยให้งานในเช็คลิสต์ค้างเป็น manual (ไม่ติ๊กว่าเสร็จ) พร้อม note อธิบายให้ IT ตั้งอีเมลเอง
    // ถ้าไม่มี employeeId เลย (ใบนี้ไม่ได้ผูกกับพนักงาน) ไม่มีอะไรให้เขียน ถือว่างานนี้จบแค่สร้างบัญชี
    if (!req.employeeId) {
      await prisma.accessProvisionTask.updateMany({
        where: { requestId, writesBackTo: "employee.email", doneAt: null },
        data: { doneAt: new Date(), doneByEmail: null, note: "ระบบสร้างบัญชีให้อัตโนมัติ (ใบนี้ไม่ได้ผูกกับพนักงานในทะเบียน จึงไม่มีอีเมลให้เขียน)" },
      });
    } else {
      try {
        await prisma.employee.update({ where: { id: req.employeeId }, data: { email: created.userPrincipalName } });
        await prisma.accessProvisionTask.updateMany({
          where: { requestId, writesBackTo: "employee.email", doneAt: null },
          data: { doneAt: new Date(), doneByEmail: null, note: "ระบบสร้างบัญชีให้อัตโนมัติ" },
        });
      } catch (e) {
        const message = (e as Error).message;
        console.error(`[m365-provision] requestId=${requestId} สร้างบัญชี M365 สำเร็จ (${created.userPrincipalName}) แต่อัปเดตอีเมลพนักงานไม่สำเร็จ: ${message}`);
        // ไม่ติ๊กงานว่าเสร็จ (doneAt ยังคง null) — ปล่อยให้ IT เห็นในเช็คลิสต์แล้วไปตั้งอีเมลเอง/ติ๊กเอง
        await noteOnEmailTask(
          requestId,
          `ระบบสร้างบัญชี M365 สำเร็จแล้ว (${created.userPrincipalName}) แต่อัปเดตอีเมลในทะเบียนพนักงานอัตโนมัติไม่สำเร็จ: ${message} — กรุณาตั้งอีเมลพนักงานเอง`,
        ).catch(() => {});
      }
    }
  } catch (e) {
    // ห้ามให้หลุดออกไปทำให้ applyStepDecision ล้ม — การอนุมัติ commit ไปแล้ว
    const message = (e as Error).message;
    if (created) {
      // สร้างบัญชีใน Graph สำเร็จแล้วจริง (created ไม่เป็น null) แต่ throw เกิดขึ้นหลังจากนั้น
      // (เช่น transaction บันทึกแถว accessRequestAccount ล้มเพราะ DB connection/pool timeout หรือ
      // ชน @@unique([requestId, phase, lineNo]) จากการเรียกซ้อนกันจริง) — ข้อความ "สร้างไม่สำเร็จ"
      // แบบเดิมจะเป็นเท็จ ต้องบอก IT ว่าบัญชีมีอยู่จริงแล้วพร้อม UPN เพื่อให้ตามไป reconcile ได้
      // และห้ามสั่งสร้างซ้ำ ไม่งั้น nextUsernameCandidate จะไปสร้างบัญชีที่ 2 ซ้อนอีกบัญชี
      console.error(`[m365-provision] requestId=${requestId} สร้างบัญชี M365 สำเร็จแล้ว (${created.userPrincipalName}) แต่บันทึกลงระบบล้มเหลว: ${message}`);
      await noteOnEmailTask(
        requestId,
        `ระบบสร้างบัญชี M365 สำเร็จแล้ว (${created.userPrincipalName}) แต่บันทึกผลลงระบบไม่สำเร็จ: ${message} — ห้ามสั่งสร้างบัญชีซ้ำ กรุณาตรวจสอบและจับคู่บัญชีที่มีอยู่แล้วด้วยตนเอง`,
      ).catch(() => {});
    } else {
      console.error(`[m365-provision] requestId=${requestId} ล้มเหลวนอกเหนือจุดที่คาดไว้: ${message}`);
      await noteOnEmailTask(requestId, `ระบบสร้างบัญชี M365 อัตโนมัติไม่สำเร็จ: ${message}`).catch(() => {});
    }
  }
}
