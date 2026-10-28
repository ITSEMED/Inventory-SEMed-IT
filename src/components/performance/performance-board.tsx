"use client";

import { useConfirm } from "@/components/ui/use-confirm";

import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, ChevronLeft, ChevronRight } from "lucide-react";
import type { LeaveType } from "@prisma/client";
import { toast } from "sonner";
import {
  addLeaveEntry, addSkill, deleteLeaveEntry, deleteSkill, listBoardData, renameSkill, setSkillLevel,
} from "@/lib/actions/performance";
import { computeScore, gradeOf, isAwayToday, usedDays } from "@/lib/performance/scoring";
import { pointsToNextRank, rankLadder } from "@/lib/performance/rank";
import { isRated } from "@/lib/performance/summary";
import { LEAVE_LABELS, LEAVE_QUOTAS as DEFAULT_LEAVE_QUOTAS, LEAVE_TYPES } from "@/lib/performance/constants";
import { Tag } from "@/components/settings/nx-data-parts";
import { usePersisted } from "./use-persisted";
import { ModeToggle, type Mode } from "./mode-toggle";
import { FullscreenButton } from "./fullscreen-button";
import { SkillRadar } from "./lazy-charts";
import { SkillEditor } from "./skill-editor";
import { LeaveLog, LEAVE_TYPE_COLOR } from "./leave-log";
import { ProfileClip } from "./profile-clip";
import { AddLeaveDialog } from "./add-leave-dialog";
import { SatisfactionCard } from "./satisfaction-card";
import { SkillDialog } from "./skill-dialog";
import type { BoardEmployee, BoardSkill } from "./types";
import { TH_TIME_ZONE } from "@/lib/utils";

/** นาฬิกามุมหัวบอร์ด — คอมโพเนนต์ใบของตัวเอง ให้ re-render แค่ตรงนี้ทุกวินาที (เดิม state อยู่ใน PerformanceBoard ทั้งบอร์ด render ใหม่ทุก 1 วินาที) */
function BoardClock() {
  const [clock, setClock] = useState("");
  useEffect(() => {
    const fmt = () => new Date().toLocaleString("th-TH", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: TH_TIME_ZONE });
    setClock(fmt());
    const t = setInterval(() => setClock(fmt()), 1000);
    return () => clearInterval(t);
  }, []);
  return <span>{clock}</span>;
}

/**
 * หน้าสถานะของพนักงานหนึ่งคน (แบบ B "แถวยืนเรียง") — หัวเป็นตัวสลับคนซ้าย/ขวา · คลิป + คะแนน + บันไดอันดับ ·
 * ทักษะ (ปุ่ม − +) + เรดาร์ · โควตาวันลา 4 แถบ (กดกรอง) · เส้นเวลาและประวัติการลา
 * คนที่ดูอยู่ (employeeId) มาจาก performance-page-client.tsx — สลับคนไม่ใช่ navigation จริง (ดูคอมเมนต์ที่นั่น)
 */
export function PerformanceBoard({
  initialEmployees,
  initialSkills,
  initialYear,
  years,
  canEdit,
  leaveQuotas = DEFAULT_LEAVE_QUOTAS,
  employeeId,
  onSelect,
  onBack,
}: {
  initialEmployees: BoardEmployee[];
  initialSkills: BoardSkill[];
  initialYear: number;
  years: number[];
  canEdit: boolean;
  /** โควตาวันลาต่อปี ต่อประเภท — มาจาก Settings > ระบบ > โควตาวันลา (fallback เป็นค่า default ถ้าไม่ได้ส่งมา) */
  leaveQuotas?: Record<LeaveType, number>;
  /** คนที่กำลังดูอยู่ */
  employeeId: number;
  /** สลับไปดูคนอื่น (ปุ่มซ้าย/ขวา กับลูกศรคีย์บอร์ด) */
  onSelect: (id: number) => void;
  /** กลับไปหน้าเลือกตัวละคร — สลับ state ฝั่ง client เฉยๆ ไม่ใช่ navigation จริง (ดู performance-page-client.tsx) */
  onBack: () => void;
}) {
  const { confirm, dialog } = useConfirm();
  const searchParams = useSearchParams();

  const [employees, setEmployees] = useState(initialEmployees);
  const [skills, setSkills] = useState(initialSkills);
  const [mode, setMode] = usePersisted<Mode>("pb-mode", "desk");
  // ปี / ตัวกรองการลา — ต้อง deep-link ได้ (แชร์ลิงก์, back/forward คืนสถานะ) จึงอ่าน/เขียนผ่าน URL query
  const [year, setYear] = useState(() => {
    const fromUrl = Number(searchParams.get("year"));
    return years.includes(fromUrl) ? fromUrl : initialYear;
  });
  const [filter, setFilter] = useState<LeaveType | null>(() => {
    const fromUrl = searchParams.get("filter");
    return (LEAVE_TYPES as readonly string[]).includes(fromUrl ?? "") ? (fromUrl as LeaveType) : null;
  });
  const [replaySignal, setReplaySignal] = useState(0);
  const [scoreShown, setScoreShown] = useState(0);
  const [leaveDialogOpen, setLeaveDialogOpen] = useState(false);
  const [skillDialog, setSkillDialog] = useState<{ open: boolean; skill: BoardSkill | null }>({ open: false, skill: null });


  // ลิงก์ที่แชร์มาอาจระบุปีต่างจากปีปัจจุบันที่เซิร์ฟเวอร์ดึงมาให้ตอนแรก — ถ้า URL ขอปีอื่น ต้อง fetch ข้อมูลปีนั้นซ้ำฝั่ง client
  useEffect(() => {
    if (year !== initialYear) {
      listBoardData(year).then((data) => { setEmployees(data.employees); setSkills(data.skills); });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const me = useMemo(() => employees.find((e) => e.id === employeeId) ?? employees[0], [employees, employeeId]);

  const targetScore = me ? computeScore(skills.map((s) => me.skillLevels[s.id] ?? 0), me.leaveEntries, year).total : 0;
  const reducedMotion = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // count-up animation ตอนเปลี่ยนคนที่เลือก (ข้ามถ้า reduced-motion)
  useEffect(() => {
    if (reducedMotion) { setScoreShown(targetScore); return; }
    const t0 = Date.now();
    setScoreShown(0);
    const iv = setInterval(() => {
      const k = Math.min(1, (Date.now() - t0) / 1000);
      setScoreShown(Math.round(targetScore * (1 - Math.pow(1 - k, 3))));
      if (k >= 1) clearInterval(iv);
    }, 32);
    return () => clearInterval(iv);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [employeeId, targetScore, replaySignal]);

  // ลูกศรซ้าย/ขวาสลับคน (นอกช่องกรอก/ตัวเลือก/หน้าต่างที่เปิดอยู่) — แย่งลูกศรของกลุ่มปุ่มวิทยุ (โหมด Desk/TV) ไม่ได้
  useEffect(() => {
    if (!me || employees.length < 2) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      const el = e.target as HTMLElement | null;
      if (el?.closest("input, select, textarea, [role='radiogroup'], [role='dialog'], [role='slider']")) return;
      const i = employees.findIndex((x) => x.id === me.id);
      const n = employees.length;
      const next = employees[(i + (e.key === "ArrowLeft" ? -1 : 1) + n) % n];
      e.preventDefault();
      switchTo(next.id);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [employees, me?.id]);

  // ทั้ง year และ filter อัปเดต URL แค่ให้แชร์ลิงก์/deep-link ได้ — /performance เป็น force-dynamic เดิม
  // router.replace() ทุกครั้งสั่ง re-fetch ทั้งหน้าจากเซิร์ฟเวอร์ใหม่ (page.tsx ไม่ได้อ่าน filter จาก
  // searchParams เลยด้วยซ้ำ ส่วน year ก็ดึงข้อมูลใหม่ฝั่ง client ผ่าน listBoardData() อยู่แล้วใน
  // changeYear ด้านล่าง ไม่ต้องพึ่ง server round-trip เพิ่ม) ใช้ history.replaceState แทน
  const updateUrl = (patch: Record<string, string | null>) => {
    const params = new URLSearchParams(searchParams.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v === null) params.delete(k);
      else params.set(k, v);
    }
    window.history.replaceState(null, "", `?${params.toString()}`);
  };

  // สลับไปดูคนอื่น — ตัวกรองประเภทการลาเป็นของคนเดิม ล้างทิ้งเพื่อไม่ให้เห็นรายการว่างเพราะกรองค้าง
  const switchTo = (id: number) => {
    if (id === employeeId) return;
    setFilter(null);
    onSelect(id);
  };

  const changeYear = async (y: number) => {
    setYear(y);
    const data = await listBoardData(y);
    setEmployees(data.employees);
    setSkills(data.skills);
    updateUrl({ year: String(y) });
  };

  const away = employees.filter((e) => isAwayToday(e.leaveEntries));

  if (!me) {
    return <div className="nx-card nx-still nxdm-empty">ยังไม่มีพนักงานในแผนกไอที</div>;
  }

  const scoreBreak = computeScore(skills.map((s) => me.skillLevels[s.id] ?? 0), me.leaveEntries, year);
  const rated = isRated(me.skillLevels, skills);
  const grade = gradeOf(scoreBreak.total);
  const next = pointsToNextRank(scoreBreak.total);
  const idx = employees.findIndex((e) => e.id === me.id);
  const prev = employees[(idx - 1 + employees.length) % employees.length];
  const following = employees[(idx + 1) % employees.length];
  const meAway = isAwayToday(me.leaveEntries);

  return (
    <>
    <div className="nxpb-st" data-mode={mode}>

        {/* ── แถบเครื่องมือ ── */}
        <div className="nxpb-bar">
          <button type="button" className="nxr-btn" onClick={onBack}>
            <ArrowLeft aria-hidden /> กลับไปเลือกตัวละคร
          </button>
          <span className="nxpb-clock"><i aria-hidden="true" /><BoardClock /></span>
          <span className="nxpb-sp" />
          <ModeToggle mode={mode} setMode={setMode} />
          <FullscreenButton />
          <div className="nxr-selw nxpb-year">
            <select aria-label="ปี" value={String(year)} onChange={(e) => changeYear(Number(e.target.value))}>
              {years.map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
          </div>
        </div>

        {/* ── ตัวสลับคน + ชื่อ ── */}
        <div className="nxpb-pager">
          <button type="button" className="nxr-btn" onClick={() => switchTo(prev.id)} disabled={employees.length < 2} aria-label={`ก่อนหน้า: ${prev.fullName}`}>
            <ChevronLeft aria-hidden />
          </button>
          <div className="mid" aria-live="polite">
            <h2>{me.fullName}</h2>
            <span className="cnt">{String(idx + 1).padStart(2, "0")} / {String(employees.length).padStart(2, "0")}</span>
            <Tag tone={meAway ? "warn" : "ok"}>{meAway ? "ลาอยู่วันนี้" : "ว่าง พร้อมทำงาน"}</Tag>
            <p>{me.jobTitle ?? me.departmentName ?? ""}{me.jobTitle && me.departmentName ? ` · ${me.departmentName}` : ""}</p>
          </div>
          <button type="button" className="nxr-btn" onClick={() => switchTo(following.id)} disabled={employees.length < 2} aria-label={`ถัดไป: ${following.fullName}`}>
            <ChevronRight aria-hidden />
          </button>
        </div>

        {/* ── Today strip ── */}
        <div className="nxpb-today">
          <Tag tone={away.length ? "warn" : "ok"}>ลาวันนี้</Tag>
          <span>{away.length ? away.map((x) => x.fullName).join(" · ") : "ไม่มีใครลา — ทีมครบ"}</span>
        </div>

        {/* ── คลิป + คะแนน/อันดับ ── */}
        <div className="nxpb-top">
          <ProfileClip
            employee={me}
            canEdit={canEdit}
            replaySignal={replaySignal}
            onUploaded={(previewUrl) => {
              setEmployees((cur) => cur.map((e) => (e.id === me.id ? { ...e, clipUrl: previewUrl } : e)));
              setReplaySignal((n) => n + 1);
            }}
            onRemoved={() => {
              setEmployees((cur) => cur.map((e) => (e.id === me.id ? { ...e, clipUrl: null } : e)));
            }}
          />

          <section className="nx-card nx-still nxpb-rank">
            <div className="nxpb-score">
              <div className="big">
                <b>{reducedMotion ? scoreBreak.total : scoreShown}</b>
                <span>/ 100</span>
              </div>
              <div className="gr">
                {rated ? grade : "ยังไม่จัดอันดับ"}
                <small>
                  {!rated ? "ยังไม่ได้ประเมินทักษะ — ให้ระดับทักษะเพื่อเริ่มจัดอันดับ" : next ? `อีก ${next.points} คะแนนถึง ${next.grade}` : "อยู่ขั้นสูงสุดแล้ว"}
                </small>
              </div>
            </div>

            <div className="nxpb-ladder" role="img" aria-label={`บันไดอันดับ คะแนน ${scoreBreak.total} จาก 100${rated ? ` ขั้น ${grade}` : " ยังไม่จัดอันดับ"}`}>
              {rankLadder(scoreBreak.total).map((s) => (
                <div key={s.grade} className={rated && s.active ? "on" : undefined}>
                  <i style={{ "--p": s.fill } as React.CSSProperties} />
                  <span><b>{s.grade}</b><small>{s.range}</small></span>
                </div>
              ))}
            </div>

            <div className="nxpb-parts">
              <div><span>ทักษะ (70)</span><b>{scoreBreak.skillPart} / 70</b><i style={{ "--p": scoreBreak.skillPart / 70 } as React.CSSProperties} /></div>
              <div><span>วินัยการลา (30)</span><b>{scoreBreak.attendancePart} / 30</b><i style={{ "--p": scoreBreak.attendancePart / 30 } as React.CSSProperties} /></div>
            </div>
            <p className="note">
              {scoreBreak.unplannedDays ? `ลาไม่ล่วงหน้า ${scoreBreak.unplannedDays} วันในปีนี้` : "ไม่มีการลาแบบไม่แจ้งล่วงหน้า"}
            </p>
          </section>
        </div>

        {/* ── คะแนนจากผู้แจ้ง (แสดงอย่างเดียว ไม่นับในคะแนนรวมด้านบน) ── */}
        <SatisfactionCard key={me.id} ratings={me.ratings} closedCount={me.ratableClosedCount} year={year} />

        {/* ── ทักษะ + เรดาร์ ── */}
        <div className="nxpb-mid">
          <section className="nx-card nx-still nxpb-card">
            <SkillEditor
              unrated={!rated}
              skills={skills}
              employee={me}
              canEdit={canEdit}
              onAdd={() => setSkillDialog({ open: true, skill: null })}
              onRename={(s) => setSkillDialog({ open: true, skill: s })}
              onDelete={async (skillId) => {
                if (!(await confirm({ title: "ลบทักษะนี้?", description: "ข้อมูลระดับทักษะของทุกคนในรายการนี้จะหายไปด้วย" }))) return;
                const res = await deleteSkill(skillId);
                if (!res.ok) { toast.error(res.error ?? "ลบไม่สำเร็จ"); return; }
                setSkills((cur) => cur.filter((s) => s.id !== skillId));
              }}
              onLevelChange={async (skillId, level) => {
                const prevLevel = me.skillLevels[skillId];
                setEmployees((cur) => cur.map((e) => (e.id === me.id ? { ...e, skillLevels: { ...e.skillLevels, [skillId]: level } } : e)));
                const res = await setSkillLevel({ employeeId: me.id, skillId, level });
                if (!res.ok) {
                  toast.error(res.error ?? "บันทึกไม่สำเร็จ");
                  // เดิมค้างค่าที่บันทึกไม่สำเร็จไว้บนจอ — ต้อง revert กลับค่าจริงไม่งั้นคะแนนที่โชว์ไม่ตรงกับ DB
                  setEmployees((cur) => cur.map((e) => (e.id === me.id ? { ...e, skillLevels: { ...e.skillLevels, [skillId]: prevLevel } } : e)));
                }
              }}
            />
          </section>
          <section className="nx-card nx-still nxpb-card">
            <h2>รูปทรงทักษะ</h2>
            <SkillRadar data={skills.map((s) => ({ key: s.key, label: s.label, level: me.skillLevels[s.id] ?? 0 }))} />
          </section>
        </div>

        {/* ── โควตาวันลา: 4 แถบ กดเพื่อกรองเส้นเวลาและประวัติ ── */}
        <section className="nx-card nx-still nxpb-card">
          <h2><span>โควตาวันลา {year} <small>กดแถวเพื่อกรองเส้นเวลาและประวัติ</small></span></h2>
          <div className="nxpb-quota" role="group" aria-label="โควตาวันลา">
            {LEAVE_TYPES.map((type) => {
              const quota = leaveQuotas[type];
              const used = usedDays(me.leaveEntries, type, year);
              const count = me.leaveEntries.filter((e) => e.type === type && e.date.startsWith(String(year))).length;
              const left = quota - used;
              const on = filter === type;
              return (
                <button
                  key={type}
                  type="button"
                  className="nxpb-q"
                  aria-pressed={on}
                  style={{ "--p": quota > 0 ? Math.min(1, used / quota) : 0, "--c": LEAVE_TYPE_COLOR[type] } as React.CSSProperties}
                  onClick={() => {
                    const nextFilter = on ? null : type;
                    setFilter(nextFilter);
                    updateUrl({ filter: nextFilter });
                  }}
                >
                  <span className="k">{LEAVE_LABELS[type]}</span>
                  <span className="bar" aria-hidden="true" />
                  <span className="n">
                    <b>{left >= 0 ? left : `เกิน ${-left}`}</b> {left >= 0 ? "วันคงเหลือ" : "วัน"} · ใช้ {used}/{quota} · {count} ครั้ง
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* ── เส้นเวลา + ประวัติการลา ── */}
        <section className="nx-card nx-still nxpb-card">
          <LeaveLog
            entries={me.leaveEntries}
            year={year}
            filter={filter}
            canEdit={canEdit}
            onAdd={() => setLeaveDialogOpen(true)}
            onDelete={async (id) => {
              if (!(await confirm({ title: "ลบบันทึกการลานี้?", description: "โควตาวันลาคงเหลือจะถูกคำนวณใหม่" }))) return;
              const res = await deleteLeaveEntry(id);
              if (!res.ok) { toast.error(res.error ?? "ลบไม่สำเร็จ"); return; }
              setEmployees((cur) => cur.map((e) => (e.id === me.id ? { ...e, leaveEntries: e.leaveEntries.filter((x) => x.id !== id) } : e)));
            }}
          />
        </section>

      <AddLeaveDialog
        open={leaveDialogOpen}
        onOpenChange={setLeaveDialogOpen}
        defaultType={filter ?? "annual"}
        onSubmit={async (input) => {
          const res = await addLeaveEntry({ employeeId: me.id, ...input });
          if (!res.ok || !res.entry) { toast.error(res.error ?? "บันทึกไม่สำเร็จ"); return false; }
          setEmployees((cur) => cur.map((e) => (e.id === me.id ? { ...e, leaveEntries: [res.entry!, ...e.leaveEntries] } : e)));
          toast.success("บันทึกการลาแล้ว");
          return true;
        }}
      />
      <SkillDialog
        open={skillDialog.open}
        onOpenChange={(open) => setSkillDialog((s) => ({ ...s, open }))}
        skill={skillDialog.skill}
        onSubmit={async ({ skillId, label }) => {
          if (skillId) {
            const res = await renameSkill({ skillId, label });
            if (!res.ok) { toast.error(res.error ?? "บันทึกไม่สำเร็จ"); return false; }
            setSkills((cur) => cur.map((s) => (s.id === skillId ? { ...s, label: label.trim() } : s)));
          } else {
            const res = await addSkill(label);
            if (!res.ok || !res.skill) { toast.error(res.error ?? "บันทึกไม่สำเร็จ"); return false; }
            setSkills((cur) => [...cur, res.skill!]);
          }
          return true;
        }}
      />
    </div>
    {dialog}
    </>
  );
}
