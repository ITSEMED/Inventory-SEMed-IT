"use server";

import { prisma } from "@/lib/prisma";

/** Search employees by name/code for issue pickers. */
export async function searchEmployees(query: string): Promise<
  { id: number; fullName: string; department: string | null }[]
> {
  const rows = await prisma.employee.findMany({
    where: query
      ? {
          OR: [
            { fullName: { contains: query, mode: "insensitive" } },
            { employeeCode: { contains: query, mode: "insensitive" } },
          ],
        }
      : undefined,
    include: { department: true },
    orderBy: { fullName: "asc" },
    take: 25,
  });
  return rows.map((e) => ({
    id: e.id,
    fullName: e.fullName,
    department: e.department?.name ?? null,
  }));
}
