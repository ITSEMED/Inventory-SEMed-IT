"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { useSearchParams } from "next/navigation";
import type { LeaveType } from "@prisma/client";
import { PageShell } from "@/components/layout/page-shell";
import { listBoardData } from "@/lib/actions/performance";
import { nxFontVars } from "@/styles/nx-fonts";
import { CharacterSelect } from "./character-select";
import { pbFontVars } from "./game-fonts";
import { PerformanceBoard } from "./performance-board";
import { portraitOf } from "./portrait";
import type { BoardEmployee, BoardSkill } from "./types";
import "./nx-performance.css";

/** จำนวนสีประจำตัวละคร — ต้องตรงกับ [data-accent] ใน nx-performance.css (เรียงตามลำดับในทีม) */
const ACCENT_COUNT = 6;

/**
 * เดิม page.tsx (server component) branch เองว่าจะโชว์ CharacterSelect หรือ PerformanceBoard จาก
 * ?employee= ใน searchParams — แต่ data (employees/skills) โหลดมาครบเหมือนกันทั้งสองแบบอยู่แล้ว
 * ไม่มีอะไรต้องขอใหม่จาก DB ตอนเลือกคน การสลับหน้าจอเลยควรเป็นเรื่องฝั่ง client ล้วน ๆ ไม่ใช่
 * router.push()/navigation จริงที่ทำให้ /performance (force-dynamic) รัน Server Component ใหม่ทั้งหน้า
 * (listBoardData/hasCap/getAppSettings) ทั้งที่ไม่มีอะไรเปลี่ยนเลยนอกจากจะโชว์การ์ดไหน
 *
 * จอเกม (ผู้ใช้เลือกแบบ "เลือกตัวละคร" 2569-11-02) เป็นธีมมืดเฉพาะหน้านี้ ไม่ตามโหมดสว่างของแอป:
 * PageShell ไม่มี padding → .nasx → .nxpb (พื้นเบลอจากภาพและสีประจำตัวของคนที่ชี้อยู่)
 * ข้อมูลอยู่ชั้นนี้ เพื่อให้แก้ทักษะ/เปลี่ยนปีในหน้าสถานะแล้วกลับมาจอเลือกเห็นตัวเลขเดียวกัน
 */
export function PerformancePageClient({
  employees: initialEmployees, skills: initialSkills, year: initialYear, years, canEdit, leaveQuotas,
}: {
  employees: BoardEmployee[];
  skills: BoardSkill[];
  year: number;
  years: number[];
  canEdit: boolean;
  leaveQuotas: Record<LeaveType, number>;
}) {
  const searchParams = useSearchParams();
  const [employees, setEmployees] = useState(initialEmployees);
  const [skills, setSkills] = useState(initialSkills);
  // ปีต้อง deep-link ได้ — ลิงก์ที่แชร์มาอาจระบุปีต่างจากปีที่เซิร์ฟเวอร์ดึงมาให้ ต้อง fetch ซ้ำฝั่ง client
  const [year, setYear] = useState(() => {
    const fromUrl = Number(searchParams.get("year"));
    return years.includes(fromUrl) ? fromUrl : initialYear;
  });
  const [selectedId, setSelectedId] = useState<number | null>(() => {
    const fromUrl = Number(searchParams.get("employee"));
    return initialEmployees.some((e) => e.id === fromUrl) ? fromUrl : null;
  });

  // view แยกจาก selectedId: กลับไปหน้าเลือกแล้ว selectedId ยังจำคนที่เพิ่งดูไว้ให้เคอร์เซอร์เริ่มที่คนนั้น
  const [view, setView] = useState<"select" | "status">(() => (selectedId != null ? "status" : "select"));
  /** คนที่ชี้อยู่บนจอเลือก — กำหนดสีและพื้นหลังของทั้งจอ */
  const [pointedId, setPointedId] = useState<number | null>(selectedId);

  useEffect(() => {
    if (year !== initialYear) {
      listBoardData(year).then((data) => { setEmployees(data.employees); setSkills(data.skills); });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function selectEmployee(id: number) {
    setSelectedId(id);
    setPointedId(id);
    setView("status");
    const params = new URLSearchParams(window.location.search);
    params.set("employee", String(id));
    window.history.replaceState(null, "", `/performance?${params.toString()}`);
  }

  function backToSelect() {
    setView("select");
    window.history.replaceState(null, "", "/performance");
  }

  async function changeYear(y: number) {
    setYear(y);
    const data = await listBoardData(y);
    setEmployees(data.employees);
    setSkills(data.skills);
    const params = new URLSearchParams(window.location.search);
    params.set("year", String(y));
    window.history.replaceState(null, "", `?${params.toString()}`);
  }

  const showSelect = view === "select" || selectedId == null || !employees.some((e) => e.id === selectedId);
  const subtitle = showSelect ? "เลือกดูข้อมูลพนักงาน" : "คะแนนการทำงาน · ทักษะ · วันลา";
  const focusId = showSelect ? pointedId : selectedId;
  const focusIndex = Math.max(0, employees.findIndex((e) => e.id === focusId));
  const focus = employees[focusIndex];
  const art = focus ? portraitOf(focus) : null;

  return (
    <PageShell title="IT Performance Board" subtitle={subtitle} className="p-0 md:p-0">
      <div className={`${nxFontVars} ${pbFontVars}`}>
        <div className="nasx nxpb-host">
          <div className="nxr nxdm nxpb" data-accent={focusIndex % ACCENT_COUNT}>
            {art && <Image key={art} src={art} alt="" fill sizes="64px" className="nxpb-bg" />}
            {showSelect ? (
              <CharacterSelect
                employees={employees}
                skills={skills}
                year={year}
                initialId={selectedId}
                accentCount={ACCENT_COUNT}
                onPoint={setPointedId}
                onSelect={selectEmployee}
              />
            ) : (
              <PerformanceBoard
                employees={employees}
                setEmployees={setEmployees}
                skills={skills}
                setSkills={setSkills}
                year={year}
                years={years}
                onYearChange={changeYear}
                canEdit={canEdit}
                leaveQuotas={leaveQuotas}
                employeeId={selectedId as number}
                accentCount={ACCENT_COUNT}
                onSelect={selectEmployee}
                onBack={backToSelect}
              />
            )}
          </div>
        </div>
      </div>
    </PageShell>
  );
}
