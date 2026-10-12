"use client";

import { useConfirm } from "@/components/ui/use-confirm";

import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import type { LeaveType } from "@prisma/client";
import { toast } from "sonner";
import {
  addLeaveEntry, addSkill, deleteLeaveEntry, deleteSkill, listBoardData, renameSkill, setSkillLevel,
} from "@/lib/actions/performance";
import { computeScore, gradeOf, isAwayToday, usedDays } from "@/lib/performance/scoring";
import { LEAVE_LABELS, LEAVE_QUOTAS as DEFAULT_LEAVE_QUOTAS, LEAVE_TYPES, MAX_SKILL_LEVEL } from "@/lib/performance/constants";
import { Tag } from "@/components/settings/nx-data-parts";
import { usePersisted } from "./use-persisted";
import { ModeToggle, type Mode } from "./mode-toggle";
import { FullscreenButton } from "./fullscreen-button";
import { SkillRadar } from "./lazy-charts";
import { CircularGauge } from "./circular-gauge";
import { SkillEditor } from "./skill-editor";
import { LeaveLog, LEAVE_TYPE_COLOR } from "./leave-log";
import { ProfileClip } from "./profile-clip";
import { AddLeaveDialog } from "./add-leave-dialog";
import { SkillDialog } from "./skill-dialog";
import type { BoardEmployee, BoardSkill } from "./types";
import { TH_TIME_ZONE } from "@/lib/utils";

export function PerformanceBoard({
  initialEmployees,
  initialSkills,
  initialYear,
  years,
  canEdit,
  leaveQuotas = DEFAULT_LEAVE_QUOTAS,
  onBack,
}: {
  initialEmployees: BoardEmployee[];
  initialSkills: BoardSkill[];
  initialYear: number;
  years: number[];
  canEdit: boolean;
  /** กลับไปหน้าเลือกตัวละคร — สลับ state ฝั่ง client เฉยๆ ไม่ใช่ navigation จริง (ดู performance-page-client.tsx) */
  onBack: () => void;
  /** โควตาวันลาต่อปี ต่อประเภท — มาจาก Settings > ระบบ > โควตาวันลา (fallback เป็นค่า default ถ้าไม่ได้ส่งมา) */
  leaveQuotas?: Record<LeaveType, number>;
}) {
  const { confirm, dialog } = useConfirm();
  const searchParams = useSearchParams();

  const [employees, setEmployees] = useState(initialEmployees);
  const [skills, setSkills] = useState(initialSkills);
  const [mode, setMode] = usePersisted<Mode>("pb-mode", "desk");
  // ปี / พนักงานที่เลือก / ตัวกรองการลา — ต้อง deep-link ได้ (แชร์ลิงก์, back/forward คืนสถานะ) จึงอ่าน/เขียนผ่าน URL query
  const [year, setYear] = useState(() => {
    const fromUrl = Number(searchParams.get("year"));
    return years.includes(fromUrl) ? fromUrl : initialYear;
  });
  const [selectedId, setSelectedId] = useState(() => {
    const fromUrl = Number(searchParams.get("employee"));
    return initialEmployees.some((e) => e.id === fromUrl) ? fromUrl : (initialEmployees[0]?.id ?? 0);
  });
  const [filter, setFilter] = useState<LeaveType | null>(() => {
    const fromUrl = searchParams.get("filter");
    return (LEAVE_TYPES as readonly string[]).includes(fromUrl ?? "") ? (fromUrl as LeaveType) : null;
  });
  const [clock, setClock] = useState("");
  const [replaySignal, setReplaySignal] = useState(0);
  const [scoreShown, setScoreShown] = useState(0);
  const [leaveDialogOpen, setLeaveDialogOpen] = useState(false);
  const [skillDialog, setSkillDialog] = useState<{ open: boolean; skill: BoardSkill | null }>({ open: false, skill: null });

  useEffect(() => {
    const fmt = () => new Date().toLocaleString("th-TH", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: TH_TIME_ZONE });
    setClock(fmt());
    const t = setInterval(() => setClock(fmt()), 1000);
    return () => clearInterval(t);
  }, []);

  // ลิงก์ที่แชร์มาอาจระบุปีต่างจากปีปัจจุบันที่เซิร์ฟเวอร์ดึงมาให้ตอนแรก — ถ้า URL ขอปีอื่น ต้อง fetch ข้อมูลปีนั้นซ้ำฝั่ง client
  useEffect(() => {
    if (year !== initialYear) {
      listBoardData(year).then((data) => { setEmployees(data.employees); setSkills(data.skills); });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const me = useMemo(() => employees.find((e) => e.id === selectedId) ?? employees[0], [employees, selectedId]);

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
  }, [selectedId, targetScore, replaySignal]);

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
  const grade = gradeOf(scoreBreak.total);

  return (
    <>
    <div className="nxpb-board" data-mode={mode}>

        {/* ── แถบเครื่องมือ ── */}
        <div className="nxpb-bar">
          <button type="button" className="nxr-btn" onClick={onBack}>
            <ArrowLeft aria-hidden /> กลับไปเลือกตัวละคร
          </button>
          <span className="nxpb-clock"><i aria-hidden="true" /><span>{clock}</span></span>
          <span className="nxpb-sp" />
          <ModeToggle mode={mode} setMode={setMode} />
          <FullscreenButton />
          <div className="nxr-selw nxpb-year">
            <select aria-label="ปี" value={String(year)} onChange={(e) => changeYear(Number(e.target.value))}>
              {years.map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
          </div>
        </div>

        {/* ── Today strip ── */}
        <div className="nxpb-today">
          <Tag tone={away.length ? "warn" : "ok"}>ลาวันนี้</Tag>
          <span>{away.length ? away.map((x) => x.fullName).join(" · ") : "ไม่มีใครลา — ทีมครบ"}</span>
        </div>

        {/* ── Hero ── */}
        <div className="nxpb-hero">
          <section className="nx-card nx-still nxpb-a-radar">
            <h2 className="nxpb-h">Skill radar <small>ระดับ 1–5</small></h2>
            <SkillRadar data={skills.map((s) => ({ key: s.key, label: s.label, level: me.skillLevels[s.id] ?? 0 }))} />
            <div className="nxpb-lv">
              {skills.map((s) => {
                const lv = me.skillLevels[s.id] ?? 0;
                return (
                  <div key={s.id}>
                    <span>{s.label}</span>
                    <b>{lv}/{MAX_SKILL_LEVEL}</b>
                    <i aria-hidden="true" style={{ "--p": lv / MAX_SKILL_LEVEL } as React.CSSProperties} />
                  </div>
                );
              })}
            </div>
          </section>

          <div className="nxpb-a-figure">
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
          </div>

          <div className="nxpb-a-info">
            <div>
              <div className="nxpb-eyebrow">Inspector · IT Department</div>
              <div className="nxpb-name">{me.fullName}</div>
              <div className="nxpb-role">{me.jobTitle ?? me.departmentName ?? ""}</div>
            </div>

            <div className="nx-card nx-still nxpb-score">
              <div className="nxpb-run" aria-hidden="true" />
              <CircularGauge value={reducedMotion ? scoreBreak.total : scoreShown} max={100} size={126}>
                <div className="nxpb-num">{reducedMotion ? scoreBreak.total : scoreShown}</div>
                <div className="nxpb-num-k">score</div>
              </CircularGauge>
              <div className="nxpb-score-txt">
                <div key={`${me.id}-${grade}`} className="nxpb-stamp">
                  <b>{grade}</b>
                  <small>Verified</small>
                </div>
                <p>
                  {scoreBreak.unplannedDays ? `ลาไม่ล่วงหน้า ${scoreBreak.unplannedDays} วันในปีนี้` : "ไม่มีการลาแบบไม่แจ้งล่วงหน้า"}
                </p>
                <div className="nxpb-split">
                  <div><span>ทักษะ (70)</span><b>{scoreBreak.skillPart} / 70</b></div>
                  <div><span>วินัยการลา (30)</span><b>{scoreBreak.attendancePart} / 30</b></div>
                </div>
              </div>
            </div>
          </div>

          <div className="nxpb-a-rings nxpb-rings">
            {LEAVE_TYPES.map((type) => {
              const quota = leaveQuotas[type];
              const used = usedDays(me.leaveEntries, type, year);
              const count = me.leaveEntries.filter((e) => e.type === type && e.date.startsWith(String(year))).length;
              const on = filter === type;
              return (
                <button
                  key={type}
                  type="button"
                  onClick={() => {
                    const next = filter === type ? null : type;
                    setFilter(next);
                    updateUrl({ filter: next });
                  }}
                  aria-pressed={on}
                  className="nxpb-ring"
                >
                  <CircularGauge value={used} max={quota} size={132} strokeWidth={4} color={LEAVE_TYPE_COLOR[type]}>
                    <span className="nxpb-ring-n">{used}</span>
                    <span className="nxpb-ring-q">/{quota}&nbsp;วัน</span>
                  </CircularGauge>
                  <span className="nxpb-ring-l">
                    <b>{LEAVE_LABELS[type]}</b>
                    <small>{count}&nbsp;ครั้ง</small>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* ── Desk-mode panels ── */}
        {mode === "desk" && (
          <div className="nxpb-desk">
            <section className="nx-card nx-still">
            <SkillEditor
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
            <section className="nx-card nx-still">
            <LeaveLog
              entries={me.leaveEntries}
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
          </div>
        )}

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
