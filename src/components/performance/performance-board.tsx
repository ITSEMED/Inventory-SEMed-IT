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
import { Select } from "@/components/ui/select";
import { usePersisted } from "./use-persisted";
import { ModeToggle, type Mode } from "./mode-toggle";
import { FullscreenButton } from "./fullscreen-button";
import { SkillRadar } from "./lazy-charts";
import { CircularGauge } from "./circular-gauge";
import { SkillEditor } from "./skill-editor";
import { LeaveLog } from "./leave-log";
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
    return <div className="p-8 text-center text-sm" style={{ color: "var(--pb-dim)" }}>ยังไม่มีพนักงานในแผนกไอที</div>;
  }

  const scoreBreak = computeScore(skills.map((s) => me.skillLevels[s.id] ?? 0), me.leaveEntries, year);
  const grade = gradeOf(scoreBreak.total);

  return (
    <>
    <div className="pb-root" data-pb-mode={mode} style={{ position: "relative", minHeight: "100%", padding: "20px 26px 46px", overflow: "hidden" }}>
      <div style={{ position: "relative", maxWidth: 1560, margin: "0 auto" }}>

        {/* ── Header ── */}
        <div style={{ display: "flex", alignItems: "center", gap: 18, flexWrap: "wrap", paddingBottom: 14 }}>
          <button
            type="button"
            onClick={onBack}
            style={{ display: "inline-flex", alignItems: "center", gap: 7, fontSize: 12.5, color: "var(--pb-acc)", border: "1px solid var(--pb-line)", padding: "7px 14px", borderRadius: 999, whiteSpace: "nowrap", background: "transparent", cursor: "pointer" }}
          >
            <ArrowLeft size={14} aria-hidden /> กลับไปเลือกตัวละคร
          </button>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <span style={{ width: 38, height: 38, border: "1.5px solid var(--pb-acc)", borderRadius: "50%", display: "grid", placeItems: "center", fontFamily: "var(--pb-fdisp)", fontSize: 12, fontWeight: 700, letterSpacing: ".06em", color: "var(--pb-acc)", boxShadow: "var(--pb-glow)" }}>IT</span>
            <div>
              <div style={{ fontFamily: "var(--pb-fdisp)", fontSize: 17, fontWeight: 600, letterSpacing: ".24em", textTransform: "uppercase" }}>Performance Board</div>
              <div style={{ fontSize: 11, letterSpacing: ".2em", textTransform: "uppercase", color: "var(--pb-ghost)" }}>คะแนนการทำงาน · ทักษะ · วันลา</div>
            </div>
          </div>
          <span style={{ flex: 1 }} />
          <div style={{ display: "flex", alignItems: "center", gap: 8, fontFamily: "var(--font-plex-mono),monospace", fontSize: 12, color: "var(--pb-dim)" }}>
            <span className="pb-anim-blink" style={{ width: 6, height: 6, borderRadius: "50%", background: "var(--pb-acc)" }} />
            <span>{clock}</span>
          </div>
          <ModeToggle mode={mode} setMode={setMode} />
          <FullscreenButton />
          <div style={{ width: 92 }}>
            <Select aria-label="ปี" value={String(year)} onChange={(e) => changeYear(Number(e.target.value))}>
              {years.map((y) => <option key={y} value={y}>{y}</option>)}
            </Select>
          </div>
        </div>

        <div className="pb-tear" style={{ margin: "0 22px" }} />

        {/* ── Today strip ── */}
        <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "9px 0", fontFamily: "var(--font-plex-mono),monospace", fontSize: "11.5px", letterSpacing: ".08em", color: "var(--pb-dim)", borderBottom: "1px solid var(--pb-line)", overflow: "hidden" }}>
          <span style={{ color: "var(--pb-acc2)", textTransform: "uppercase" }}>ลาวันนี้</span>
          <span>{away.length ? away.map((x) => x.fullName).join(" · ") : "ไม่มีใครลา — ทีมครบ"}</span>
        </div>

        {/* ── Hero ── */}
        <div className="pb-hero">
          <div className="pb-area-radar pb-panel" style={{ padding: "20px 18px 16px", overflow: "hidden" }}>
            <div style={{ display: "flex", alignItems: "baseline", gap: 10, marginBottom: 2 }}>
              <span style={{ fontFamily: "var(--pb-fdisp)", fontSize: 11, letterSpacing: ".26em", textTransform: "uppercase", color: "var(--pb-acc)" }}>Skill radar</span>
              <span style={{ fontSize: 11, color: "var(--pb-ghost)" }}>ระดับ 1–5</span>
            </div>
            <SkillRadar data={skills.map((s) => ({ key: s.key, label: s.label, level: me.skillLevels[s.id] ?? 0 }))} />
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(118px,1fr))", gap: "8px 14px", marginTop: 6, paddingTop: 14, borderTop: "1px solid var(--pb-line)" }}>
              {skills.map((s) => {
                const lv = me.skillLevels[s.id] ?? 0;
                return (
                  <div key={s.id} style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: 6, alignItems: "center" }}>
                    <span style={{ fontSize: "12.5px", color: "var(--pb-dim)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{s.label}</span>
                    <span style={{ fontFamily: "var(--font-plex-mono),monospace", fontSize: "12.5px", color: "var(--pb-acc)" }}>{lv}/{MAX_SKILL_LEVEL}</span>
                    {/* scaleX แทน width — animate layout property (width) ทำให้เบราว์เซอร์ต้อง reflow ทุกเฟรม
                        transform ใช้ compositor เฉยๆ ลื่นกว่าโดยผลลัพธ์ภาพเหมือนเดิมทุกอย่าง */}
                    <div style={{ gridColumn: "1/-1", height: 3, borderRadius: 3, background: "var(--pb-line)", overflow: "hidden" }}>
                      <div style={{ height: "100%", width: "100%", borderRadius: 3, background: "var(--pb-acc)", transformOrigin: "left", transform: `scaleX(${lv / MAX_SKILL_LEVEL})`, transition: "transform .5s ease" }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="pb-area-figure">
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

          <div className="pb-area-info" style={{ display: "flex", flexDirection: "column", gap: 18, minWidth: 0 }}>
            <div className="pb-anim-up">
              <div style={{ fontFamily: "var(--pb-fdisp)", fontSize: 11, letterSpacing: ".3em", textTransform: "uppercase", color: "var(--pb-acc)" }}>Inspector · IT Department</div>
              <div className="pb-anim-in" style={{ fontFamily: "var(--pb-fdisp)", fontSize: "calc(38px * var(--pb-fs))", fontWeight: 600, lineHeight: 1.08, margin: "8px 0 10px" }}>{me.fullName}</div>
              <div className="pb-anim-in" style={{ display: "flex", alignItems: "center", gap: 11, flexWrap: "wrap" }}>
                <span style={{ fontSize: 14, color: "var(--pb-dim)" }}>{me.jobTitle ?? me.departmentName ?? ""}</span>
              </div>
            </div>

            <div className="pb-panel" style={{ position: "relative", padding: 18, display: "flex", alignItems: "center", gap: 20, overflow: "hidden", boxShadow: "var(--pb-glow)" }}>
              <div className="pb-anim-run" style={{ position: "absolute", left: 0, top: 0, height: 1, width: "30%", background: "linear-gradient(90deg,transparent,var(--pb-acc),transparent)" }} />
              <CircularGauge value={reducedMotion ? scoreBreak.total : scoreShown} max={100} size={126}>
                <div style={{ fontFamily: "var(--font-plex-mono),monospace", fontSize: "calc(34px * var(--pb-fs))", fontWeight: 600, color: "var(--pb-text)", lineHeight: 1 }}>{reducedMotion ? scoreBreak.total : scoreShown}</div>
                <div style={{ fontSize: 10, letterSpacing: ".24em", textTransform: "uppercase", color: "var(--pb-ghost)", marginTop: 4 }}>score</div>
              </CircularGauge>
              <div style={{ flex: 1, minWidth: 140 }}>
                <div key={`${me.id}-${grade}`} className="pb-stamp pb-anim-stamp" style={{ fontFamily: "var(--pb-fdisp)" }}>
                  <span style={{ fontSize: "calc(22px * var(--pb-fs))", fontWeight: 700, lineHeight: 1 }}>{grade}</span>
                  <span style={{ fontSize: 8.5, letterSpacing: ".2em", textTransform: "uppercase", opacity: 0.85 }}>Verified</span>
                </div>
                <div style={{ fontSize: 12, color: "var(--pb-dim)", margin: "10px 0 10px" }}>
                  {scoreBreak.unplannedDays ? `ลาไม่ล่วงหน้า ${scoreBreak.unplannedDays} วันในปีนี้` : "ไม่มีการลาแบบไม่แจ้งล่วงหน้า"}
                </div>
                <div style={{ display: "grid", gap: 7 }}>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: 8, alignItems: "center", fontSize: "11.5px", color: "var(--pb-dim)" }}>
                    <span>ทักษะ (70)</span><span style={{ fontFamily: "var(--font-plex-mono),monospace", color: "var(--pb-text)" }}>{scoreBreak.skillPart} / 70</span>
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: 8, alignItems: "center", fontSize: "11.5px", color: "var(--pb-dim)" }}>
                    <span>วินัยการลา (30)</span><span style={{ fontFamily: "var(--font-plex-mono),monospace", color: "var(--pb-text)" }}>{scoreBreak.attendancePart} / 30</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="pb-area-rings" style={{ display: "grid", gridTemplateColumns: "repeat(4,minmax(0,1fr))", gap: "22px 20px", paddingTop: 20, borderTop: "1px solid var(--pb-line)" }}>
            {LEAVE_TYPES.map((type) => {
              const quota = leaveQuotas[type];
              const used = usedDays(me.leaveEntries, type, year);
              const count = me.leaveEntries.filter((e) => e.type === type && e.date.startsWith(String(year))).length;
              const on = filter === type;
              return (
                <button
                  key={type}
                  onClick={() => {
                    const next = filter === type ? null : type;
                    setFilter(next);
                    updateUrl({ filter: next });
                  }}
                  aria-pressed={on}
                  className="pb-anim-up"
                  style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12, padding: 4, opacity: on ? 1 : 0.75, transition: "transform .2s,opacity .2s" }}
                >
                  <CircularGauge value={used} max={quota} size={132} strokeWidth={4}
                    color={type === "sick" ? "var(--pb-warn)" : type === "personal" ? "var(--pb-acc2)" : type === "other" ? "hsl(var(--violet))" : "var(--pb-acc)"}>
                    <span style={{ fontFamily: "var(--font-plex-mono),monospace", fontSize: "calc(26px * var(--pb-fs))", color: "var(--pb-text)", lineHeight: 1 }}>{used}</span>
                    <span style={{ fontFamily: "var(--font-plex-mono),monospace", fontSize: "calc(12px * var(--pb-fs))", color: "var(--pb-ghost)", marginTop: 3 }}>/{quota}&nbsp;วัน</span>
                  </CircularGauge>
                  <div style={{ textAlign: "center", minWidth: 0 }}>
                    <div style={{ fontSize: "calc(14px * var(--pb-fs))", color: "var(--pb-text)", lineHeight: 1.3 }}>{LEAVE_LABELS[type]}</div>
                    <div style={{ fontSize: "10.5px", color: "var(--pb-ghost)", marginTop: 4, letterSpacing: ".14em", textTransform: "uppercase" }}>{count}&nbsp;ครั้ง</div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* ── Desk-mode panels ── */}
        {mode === "desk" && (
          <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(0,1.3fr)", gap: 30, marginTop: 30 }}>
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
          </div>
        )}
      </div>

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
