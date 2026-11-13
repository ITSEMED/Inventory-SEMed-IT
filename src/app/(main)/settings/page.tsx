import { PageShell } from "@/components/layout/page-shell";
import { prisma } from "@/lib/prisma";
import { getOperator, operatorCaps } from "@/lib/actions/_session";
import { RequireView } from "@/components/layout/require-view";
import { getSignedUrls } from "@/lib/media";
import { SettingsClient } from "@/components/settings/settings-client";
import { nxFontVars } from "@/styles/nx-fonts";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  // op และ accessRequestRows ไม่ขึ้นกับ query ชุดหลักเลย — เดิม op รอก่อนเดี่ยวๆ แล้ว accessRequestRows
  // รอหลัง Promise.all อีกรอบ รวมเป็นก้อนเดียวทั้งหมด
  // ด่านสิทธิ์ของหน้า — เดิมไม่มีเลย (ไม่อยู่ใน nav-view-caps และไม่มี layout) ทุกคนที่มี session เปิดดูรายชื่อ
  // ผู้ใช้/พนักงานทั้งองค์กรได้ (ข้อมูลไปกับ props ของ client แม้ UI จะซ่อนแท็บไว้) · รายชื่อ AppUser ส่งเฉพาะแอดมิน
  // เพราะแท็บผู้ใช้งานแสดงเฉพาะแอดมิน (settings-client: isAdmin)
  const op = await getOperator();
  const caps = await operatorCaps(op);
  if (!op.isActive || !(op.isSystemAdmin || caps.has("users:manage") || caps.has("masterdata:manage"))) {
    return <RequireView cap="masterdata:manage">{null}</RequireView>;
  }
  const [users, employees, departments, categories, kbCategories, positions, accessRequestRows, protectedUsers, signupKeysWaiting, stockGroups] = await Promise.all([
    op.isSystemAdmin
      ? prisma.appUser.findMany({ orderBy: [{ email: "asc" }], include: { roleAssignments: { select: { roleId: true, role: { select: { name: true, isSystemAdmin: true } } } } } })
      : Promise.resolve([]),
    prisma.employee.findMany({
      where: { deletedAt: null },
      include: {
        department: { select: { name: true } },
        _count: { select: { assignedAssets: true, stockTransactions: { where: { txnType: "issue" } } } },
        assignedAssets: {
          select: { id: true, assetId: true, deviceName: true, brand: true, series: true, serialNo: true, category: { select: { nameTh: true } } },
          orderBy: { assetId: "asc" },
        },
      },
      orderBy: [{ isActive: "desc" }, { fullName: "asc" }],
    }),
    prisma.department.findMany({ where: { deletedAt: null }, include: { _count: { select: { assets: true, employees: { where: { deletedAt: null } } } } }, orderBy: { name: "asc" } }),
    prisma.assetCategory.findMany({ select: { code: true, nameTh: true }, orderBy: { code: "asc" } }),
    prisma.kbCategory.findMany({ include: { _count: { select: { articles: { where: { deletedAt: null } } } } }, orderBy: { name: "asc" } }),
    prisma.position.findMany({ orderBy: { name: "asc" } }),
    // สิทธิ์ระบบที่ใช้อยู่ตอนนี้จริงของแต่ละคน — จากใบขอ/แก้ไขสิทธิ์ที่อนุมัติครบแล้วล่าสุด (modify แทนที่
    // รายการเดิมทั้งชุดเสมอ ไม่ใช่บวกเพิ่ม เหมือนตรรกะเดียวกับ getEmployeeCurrentSystems)
    // เดิมดึงประวัติคำขอสิทธิ์ที่อนุมัติแล้ว "ทั้งหมดตั้งแต่เริ่มระบบ" มา reduce เอาแถวแรกต่อคนใน JS
    // (ไม่มี take เลย โตไปเรื่อย ๆ ตามอายุระบบ) — ใช้ distinct ให้ DB คัดเหลือแค่ 1 แถวล่าสุดต่อพนักงาน
    // แทน จำนวนแถวที่ได้เลยถูกจำกัดด้วยจำนวนพนักงานจริง ไม่ใช่จำนวนคำขอสะสม
    prisma.accessRequest.findMany({
      where: { employeeId: { not: null }, kind: { in: ["grant", "modify"] }, status: "completed", deletedAt: null },
      distinct: ["employeeId"],
      orderBy: [{ employeeId: "asc" }, { completedAt: "desc" }],
      select: { employeeId: true, systems: { select: { labelSnapshot: true, variantLabel: true } } },
    }),
    // บัญชี Super admin (isProtected) — แยกจาก users เพราะคนที่ไม่ใช่แอดมินไม่ได้รายชื่อผู้ใช้ แต่การ์ดพนักงานที่ผูกต้องล็อกด้วย
    prisma.appUser.findMany({ where: { isProtected: true }, select: { id: true, email: true, employeeId: true } }),
    // ตัวเลขบนปุ่ม "Key สมัคร" (เฉพาะแอดมิน) = key ที่ยังรอใช้
    op.isSystemAdmin ? prisma.signupKey.count({ where: { usedAt: null, revokedAt: null, expiresAt: { gt: new Date() } } }) : Promise.resolve(0),
    // กลุ่มคลังสต็อก (แท็บเฉพาะแอดมิน) — ต่อท้ายเสมอ (destructuring ของ Promise.all เป็นตามลำดับ)
    op.isSystemAdmin ? prisma.stockGroup.findMany({ include: { _count: { select: { items: true, countSessions: true } }, items: { select: { id: true, name: true, brand: true, model: true, variantLabel: true, sku: true, unit: true, onHand: true, isActive: true }, orderBy: [{ isActive: "desc" }, { name: "asc" }] } }, orderBy: { name: "asc" } }) : Promise.resolve([]),
  ]);

  // ป้าย/ล็อกของ Super admin (แบบ B, docs/mockups/settings-super-admin-badge.html) — ด่านจริงอยู่ฝั่ง server
  // (assertNotProtectedUser) ตรงนี้แค่บอกหน้าจอว่าซ่อนปุ่มไหน: "self" = เจ้าของดูตัวเอง · "locked" = คนอื่น
  const opEmail = op.email?.trim().toLowerCase() ?? "";
  const protectionOf = (email: string): "self" | "locked" => (email.trim().toLowerCase() === opEmail ? "self" : "locked");
  const protectedById = new Map(protectedUsers.map((u) => [u.id, protectionOf(u.email)]));
  const protectedByEmpId = new Map(protectedUsers.filter((u) => u.employeeId != null).map((u) => [u.employeeId!, protectionOf(u.email)]));

  const currentSystemsByEmployeeId = new Map<number, string[]>();
  for (const r of accessRequestRows) {
    if (r.employeeId == null) continue;
    currentSystemsByEmployeeId.set(r.employeeId, r.systems.map((s) => (s.variantLabel ? `${s.labelSnapshot} (${s.variantLabel})` : s.labelSnapshot)));
  }

  // sign รูป (ผู้ใช้ + พนักงาน) แบบ batch เดียว
  const photoPaths = [
    ...users.map((u) => u.photoPath),
    ...employees.map((e) => e.photoPath),
  ].filter((p): p is string => !!p);
  const signed = await getSignedUrls(photoPaths);

  // ผูก AppUser → Employee ด้วย FK (employeeId) ก่อน แล้ว fallback email — โชว์รหัสพนักงาน/อุปกรณ์ของแอดมิน
  const empById = new Map(employees.map((e) => [e.id, e]));
  const empByEmail = new Map(
    employees.filter((e) => e.email).map((e) => [e.email!.toLowerCase(), e])
  );

  // แผนที่ AppUser ตาม employeeId — ให้การ์ดพนักงาน fallback รูปจากผู้ใช้ที่ผูกกัน
  const userByEmpId = new Map(users.filter((u) => u.employeeId).map((u) => [u.employeeId!, u]));

  const userCards = users.map((u) => {
    const emp = (u.employeeId ? empById.get(u.employeeId) : undefined) ?? empByEmail.get(u.email.toLowerCase());
    const photoPath = u.photoPath ?? emp?.photoPath ?? null; // fallback รูปจากพนักงานที่ผูกกัน
    return {
      id: u.id, email: u.email,
      firstName: u.firstName, lastName: u.lastName, jobTitle: u.jobTitle, phone: u.phone,
      photoUrl: photoPath ? signed[photoPath] ?? null : null,
      isActive: u.isActive,
      roleIds: u.roleAssignments.map((a) => a.roleId),
      roleNames: u.roleAssignments.map((a) => a.role.name),
      isSystemAdmin: u.roleAssignments.some((a) => a.role.isSystemAdmin),
      createdAt: u.createdAt.toISOString(),
      employeeCode: emp?.employeeCode ?? null,
      ownedAssets: emp ? emp._count.assignedAssets : null,
      disbursed: emp ? emp._count.stockTransactions : null,
      team: u.team, level: u.level,
      protection: protectedById.get(u.id) ?? null,
      assets: emp ? emp.assignedAssets.map((a) => ({
        id: a.id,
        tag: a.assetId,
        type: a.category?.nameTh ?? "อุปกรณ์",
        model: [a.brand, a.series].filter(Boolean).join(" ") || a.deviceName || a.assetId,
        serial: a.serialNo ?? "-",
      })) : [],
    };
  });

  const empCards = employees.map((e) => ({
    id: e.id,
    empId: e.employeeCode ?? `EMP-${String(e.id).padStart(5, "0")}`,
    name: e.fullName,
    nickname: e.nickname,
    code: e.employeeCode,
    email: e.email,
    phone: e.phone,
    jobTitle: e.jobTitle,
    m365Plan: e.m365Plan,
    m365PlanManualOverride: e.m365PlanManualOverride,
    m365LastSyncAt: e.m365LastSyncAt ? e.m365LastSyncAt.toISOString() : null,
    currentSystems: currentSystemsByEmployeeId.get(e.id) ?? [],
    departmentId: e.departmentId,
    departmentName: e.department?.name ?? null,
    photoUrl: (() => { const p = e.photoPath ?? userByEmpId.get(e.id)?.photoPath ?? null; return p ? signed[p] ?? null : null; })(),
    isActive: e.isActive,
    hireDate: e.hireDate ? e.hireDate.toISOString().slice(0, 10) : null,
    resignDate: e.resignDate ? e.resignDate.toISOString().slice(0, 10) : null,
    assetCount: e._count.assignedAssets,
    issueCount: e._count.stockTransactions,
    protection: protectedByEmpId.get(e.id) ?? null,
    assets: e.assignedAssets.map((a) => ({
      id: a.id,
      tag: a.assetId,
      type: a.category?.nameTh ?? "อุปกรณ์",
      model: [a.brand, a.series].filter(Boolean).join(" ") || a.deviceName || a.assetId,
      serial: a.serialNo ?? "-",
    })),
  }));

  const roleOptions = await prisma.role.findMany({ orderBy: [{ isSystem: "desc" }, { id: "asc" }], select: { id: true, key: true, name: true, description: true, isSystemAdmin: true } });

  // นับจำนวนคนที่ใช้แต่ละตำแหน่งอยู่ — jobTitle เป็น string อิสระ (ไม่มี FK) จึงนับด้วยชื่อที่ตรงกัน
  const jobTitleCounts = new Map<string, number>();
  for (const e of employees) if (e.jobTitle) jobTitleCounts.set(e.jobTitle, (jobTitleCounts.get(e.jobTitle) ?? 0) + 1);
  for (const u of users) if (u.jobTitle) jobTitleCounts.set(u.jobTitle, (jobTitleCounts.get(u.jobTitle) ?? 0) + 1);

  return (
    <PageShell title="ตั้งค่าระบบ" subtitle="จัดการผู้ใช้งาน พนักงาน สิทธิ์ และข้อมูลหลัก">
      <div className={nxFontVars}>
        <SettingsClient
          isAdmin={op.isSystemAdmin}
          roleOptions={roleOptions}
          users={userCards}
          employees={empCards}
          positions={positions.map((p) => ({ id: p.id, name: p.name, usageCount: jobTitleCounts.get(p.name) ?? 0 }))}
          departments={departments.map((d) => ({ id: d.id, name: d.name, code: d.code, assetCount: d._count.assets, employeeCount: d._count.employees, sub: `${d._count.assets} ชิ้น · ${d._count.employees} คน` }))}
          categories={categories}
          signupKeysWaiting={signupKeysWaiting}
          kbCategories={kbCategories.map((c) => ({ id: c.id, name: c.name, code: c.code, articleCount: c._count.articles }))}
          stockGroups={stockGroups.map((g) => ({ id: g.id, name: g.name, itemCount: g._count.items, sessionCount: g._count.countSessions, items: g.items }))}
        />
      </div>
    </PageShell>
  );
}
