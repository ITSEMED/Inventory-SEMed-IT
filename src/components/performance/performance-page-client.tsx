"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import type { LeaveType } from "@prisma/client";
import { PageShell } from "@/components/layout/page-shell";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { DataPage } from "@/components/settings/nx-data-parts";
import { CharacterSelect } from "./character-select";
import { PerformanceBoard } from "./performance-board";
import type { BoardEmployee, BoardSkill } from "./types";
import "./nx-performance.css";

/**
 * เดิม page.tsx (server component) branch เองว่าจะโชว์ CharacterSelect หรือ PerformanceBoard จาก
 * ?employee= ใน searchParams — แต่ data (employees/skills) โหลดมาครบเหมือนกันทั้งสองแบบอยู่แล้ว
 * ไม่มีอะไรต้องขอใหม่จาก DB ตอนเลือกคน การสลับหน้าจอเลยควรเป็นเรื่องฝั่ง client ล้วน ๆ ไม่ใช่
 * router.push()/navigation จริงที่ทำให้ /performance (force-dynamic) รัน Server Component ใหม่ทั้งหน้า
 * (listBoardData/hasCap/getAppSettings) ทั้งที่ไม่มีอะไรเปลี่ยนเลยนอกจากจะโชว์การ์ดไหน
 *
 * โครงหน้าธีม nx: PageShell → nxFontVars → .nasx → DataPage (className="nxpb") — ไม่มีปุ่มกลับ (หน้าบนสุดของเมนู)
 */
export function PerformancePageClient({
  employees, skills, year, years, canEdit, leaveQuotas,
}: {
  employees: BoardEmployee[];
  skills: BoardSkill[];
  year: number;
  years: number[];
  canEdit: boolean;
  leaveQuotas: Record<LeaveType, number>;
}) {
  const searchParams = useSearchParams();
  const [selectedId, setSelectedId] = useState<number | null>(() => {
    const fromUrl = Number(searchParams.get("employee"));
    return employees.some((e) => e.id === fromUrl) ? fromUrl : null;
  });

  function selectEmployee(id: number) {
    setSelectedId(id);
    const params = new URLSearchParams(searchParams.toString());
    params.set("employee", String(id));
    window.history.replaceState(null, "", `/performance?${params.toString()}`);
  }

  function backToSelect() {
    setSelectedId(null);
    window.history.replaceState(null, "", "/performance");
  }

  const showSelect = !selectedId || !employees.some((e) => e.id === selectedId);
  const subtitle = showSelect ? "เลือกดูข้อมูลพนักงาน" : "คะแนนการทำงาน · ทักษะ · วันลา";

  return (
    <PageShell title="IT Performance Board" subtitle={subtitle}>
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <DataPage className="nxpb" title="IT Performance Board" sub={subtitle} back={null}>
            {showSelect ? (
              <CharacterSelect employees={employees} onSelect={selectEmployee} />
            ) : (
              <PerformanceBoard
                initialEmployees={employees}
                initialSkills={skills}
                initialYear={year}
                years={years}
                canEdit={canEdit}
                leaveQuotas={leaveQuotas}
                onBack={backToSelect}
              />
            )}
          </DataPage>
        </div>
      </div>
    </PageShell>
  );
}
